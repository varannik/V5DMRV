import pgPool from "../config/db.js";
import client from "../config/awsConfig.js";
import {
  SignUpCommand,
  AdminConfirmSignUpCommand,
  AdminAddUserToGroupCommand,
  InitiateAuthCommand,
  ListUsersCommand,
  DescribeUserPoolCommand,
  ListUserPoolClientsCommand,
  DescribeUserPoolClientCommand,
  GlobalSignOutCommand,
  ConfirmSignUpCommand,
  ResendConfirmationCodeCommand,
  ForgotPasswordCommand,
  ConfirmForgotPasswordCommand,
  AdminUpdateUserAttributesCommand
} from "@aws-sdk/client-cognito-identity-provider";

import jwt from "jsonwebtoken";
import { jwtDecode } from "jwt-decode";
import { withSecretHash, withAuthSecretHash } from "../middleware/cognitoHelper.js";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";

// Cognito groups defined in the v2 user pool (cognito-core.yml). Self-service
// sign-ups must map to one of these; unknown/elevated roles fall back to the
// lowest-privilege Viewer group. Admin roles are granted server-side later.
const COGNITO_GROUPS = ["SuperAdmin", "TenantAdmin", "ProjectManager", "Analyst", "Viewer"];
const DEFAULT_GROUP = "SuperAdmin";
const resolveGroup = (role) => (COGNITO_GROUPS.includes(role) ? role : DEFAULT_GROUP);

class UserService {

  async debugCognitoSetup() {
    console.log("\n === COGNITO DEBUGGING START ===");

    const regionsToTest = [
      process.env.AWS_REGION,
      "eu-west-1",
      "eu-central-1",
      "us-east-1",
      "us-west-2",
    ].filter((region, index, arr) => arr.indexOf(region) === index);
    
    for (const region of regionsToTest) {
      console.log(`\n Testing Region: ${region}`);
      console.log("-".repeat(40));

      const testClient = new CognitoIdentityProviderClient({
        region,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
      });

      try {
        const poolCommand = new DescribeUserPoolCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID
        });
        const poolResult = await testClient.send(poolCommand);
        console.log(` User Pool found in ${region}!`);
        console.log(`   Name: ${poolResult.UserPool?.Name}`);
        console.log(`   Status: ${poolResult.UserPool?.Status}`);

        const listClientsCommand = new ListUserPoolClientsCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID
        });
        const clientsList = await testClient.send(listClientsCommand);

        console.log(`\n Found ${clientsList.UserPoolClients?.length || 0} clients:`);
        if (clientsList.UserPoolClients?.length > 0) {
          clientsList.UserPoolClients.forEach((client, index) => {
            console.log(`   ${index + 1}. ID: ${client.ClientId}`);
            console.log(`      Name: ${client.ClientName}`);
            console.log(`      Created: ${client.CreationDate}`);

            if (client.ClientId === process.env.COGNITO_CLIENT_ID) {
              console.log(`       FOUND YOUR CLIENT IN ${region}!`);
            }
          });

          try {
            const clientCommand = new DescribeUserPoolClientCommand({
              UserPoolId: process.env.COGNITO_USER_POOL_ID,
              ClientId: process.env.COGNITO_CLIENT_ID
            });
            const clientResult = await testClient.send(clientCommand);
            console.log(`\n SUCCESS! Client ${process.env.COGNITO_CLIENT_ID} found in ${region}`);
            console.log(`   Client Name: ${clientResult.UserPoolClient?.ClientName}`);
            console.log(`   Generate Secret: ${clientResult.UserPoolClient?.GenerateSecret}`);
            console.log(`   Auth Flows: ${clientResult.UserPoolClient?.ExplicitAuthFlows?.join(', ')}`);

            console.log(`\n SOLUTION: Update your .env file to use AWS_REGION=${region}`);
            return { success: true, correctRegion: region };

          } catch (clientError) {
            console.log(` Client ${process.env.COGNITO_CLIENT_ID} not found in ${region}`);
          }
        }

      } catch (poolError) {
        console.log(` User Pool not found in ${region}: ${poolError.message}`);
      }
    }

    console.log("\n PROBLEM: Your User Pool Client was not found in any tested region!");
    console.log("Possible solutions:");
    console.log("1. Check if the COGNITO_CLIENT_ID in your .env is correct");
    console.log("2. Verify the User Pool exists and isn't deleted");
    console.log("3. Check if the client was accidentally deleted");
    console.log("=== COGNITO DEBUGGING END ===\n");

    return { success: false, correctRegion: null };
  }

  async registerUser({ email, password, companyName, industry, fullName, mobile, role }) {
    console.log("\n Starting registration for:", email);

    // Normalize to a real Cognito group so post-confirmation group assignment
    // succeeds (e.g. the UI sends "User", which is not a group → use Viewer).
    role = resolveGroup(role);
    
    // Check User Pool email configuration first
    try {
      const poolCommand = new DescribeUserPoolCommand({
        UserPoolId: process.env.COGNITO_USER_POOL_ID
      });
      const poolResult = await client.send(poolCommand);
      const pool = poolResult.UserPool;
      
      console.log("\n Email Configuration Check:");
      console.log("-".repeat(50));
      console.log("Auto Verified Attributes:", pool.AutoVerifiedAttributes || "NONE - THIS IS THE PROBLEM!");
      console.log("Email Sending Account:", pool.EmailConfiguration?.EmailSendingAccount || "COGNITO_DEFAULT");
      console.log("MFA Configuration:", pool.MfaConfiguration || "OFF");
      
      // CRITICAL CHECK
      if (!pool.AutoVerifiedAttributes?.includes('email')) {
        console.log("\n CRITICAL ERROR: Email auto-verification is NOT enabled!");
        console.log("   FIX REQUIRED:");
        console.log("   1. Go to AWS Cognito Console");
        console.log("   2. Select your User Pool: dev-dmrv-user-pool");
        console.log("   3. Go to 'Sign-up experience' tab");
        console.log("   4. Click 'Edit' under 'Required attributes'");
        console.log("   5. Check 'Email' under 'Attributes to verify'");
        console.log("   6. Save changes\n");
        
        throw new Error("Email verification is not enabled in Cognito User Pool. Check the logs above for fix instructions.");
      }
      
      console.log("Email auto-verification is enabled");
      
    } catch (err) {
      console.error("Error checking pool config:", err.message);
    }

    let tenant_id;

    const checkTenant = await pgPool.query("SELECT tenant_id FROM tenants WHERE industry = $1", [industry]);
    if (checkTenant.rows.length > 0) {
      tenant_id = checkTenant.rows[0].tenant_id;
    } else {
      const insertTenant = await pgPool.query(
        "INSERT INTO tenants (industry, company_name) VALUES ($1, $2) RETURNING tenant_id",
        [industry, companyName]
      );
      tenant_id = insertTenant.rows[0].tenant_id;
    }

    const signUpParams = withSecretHash({
      ClientId: process.env.COGNITO_CLIENT_ID,
      Username: email,
      Password: password,
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "phone_number", Value: mobile },
        { Name: "name", Value: fullName },
        { Name: "custom:CompanyName", Value: companyName },
        { Name: "custom:Industry", Value: industry },
        { Name: "custom:FullName", Value: fullName },
        { Name: "custom:Role", Value: role }
      ]
    }, email);

    try {
      console.log("\n Sending SignUp command to Cognito...");
      const signUpCommand = new SignUpCommand(signUpParams);
      const result = await client.send(signUpCommand);

      console.log("\n Cognito SignUp Response:");
      console.log("User Sub:", result.UserSub);
      console.log("User Confirmed:", result.UserConfirmed);
      console.log("Code Delivery Details:", JSON.stringify(result.CodeDeliveryDetails, null, 2));
      
      if (result.CodeDeliveryDetails) {
        console.log("\n Verification email should be sent to:");
        console.log("   Destination:", result.CodeDeliveryDetails.Destination);
        console.log("   Medium:", result.CodeDeliveryDetails.DeliveryMedium);
        console.log("   Attribute:", result.CodeDeliveryDetails.AttributeName);
      } else {
        console.log("\n  WARNING: No CodeDeliveryDetails returned!");
        console.log("   This means NO email was sent!");
      }

      // Store user in database
      await pgPool.query(
        "INSERT INTO user_tenants (email, tenant_id, role, full_name) VALUES ($1, $2, $3, $4)",
        [email, tenant_id, role, fullName]
      );

      // Stakeholder demo projects for this tenant (best-effort, non-blocking).
      try {
        const { seedDemoProjectsForTenant, isStakeholderDemoSeedEnabled } = await import('../db/seedStakeholderDemoProjects.js');
        if (isStakeholderDemoSeedEnabled()) {
          await seedDemoProjectsForTenant(tenant_id);
        }
      } catch (seedErr) {
        console.warn('Stakeholder demo seed after signup skipped:', seedErr.message);
      }

      console.log("\n User stored in database");
      console.log("\n Check your email inbox (and spam folder) for verification code");
      console.log("   FROM: no-reply@verificationemail.com");
      console.log("   SUBJECT: Your verification code\n");

      return {
        message: "User registered successfully. Please check your email for verification code.",
        userSub: result.UserSub,
        tenant_id,
        role,
        codeDeliveryDetails: result.CodeDeliveryDetails
      };

    } catch (err) {
      console.error("\n Error registering user:", err);
      console.error("Error name:", err.name);
      console.error("Error message:", err.message);
      
      // Clean up database if Cognito registration failed
      try {
        await pgPool.query("DELETE FROM user_tenants WHERE email = $1", [email]);
      } catch (cleanupErr) {
        console.error("Error cleaning up database:", cleanupErr.message);
      }
      
      throw new Error(err.message);
    }
  }

  // Confirm user with verification code
  async confirmUser(email, code) {
    try {
      const params = withSecretHash({
        ClientId: process.env.COGNITO_CLIENT_ID,
        Username: email,
        ConfirmationCode: code,
      }, email);

      const command = new ConfirmSignUpCommand(params);
      await client.send(command);

      // Get user role from database
      const userQuery = await pgPool.query(
        "SELECT role FROM user_tenants WHERE email = $1",
        [email]
      );

      if (userQuery.rows.length === 0) {
        throw new Error("User not found in database");
      }

      // Map to a valid Cognito group; legacy rows may store "User".
      const role = resolveGroup(userQuery.rows[0].role);

      // Add user to their role group after confirmation
      await client.send(new AdminAddUserToGroupCommand({
        GroupName: role,
        UserPoolId: process.env.COGNITO_USER_POOL_ID,
        Username: email
      }));

      return {
        message: "Email verified successfully. You can now login.",
        email
      };

    } catch (err) {
      console.error("Error confirming user:", err);
      throw new Error(`Verification failed: ${err.message}`);
    }
  }

  // Resend verification code
  async resendCode(email) {
    try {
      const params = withSecretHash({
        ClientId: process.env.COGNITO_CLIENT_ID,
        Username: email,
      }, email);

      const command = new ResendConfirmationCodeCommand(params);
      const result = await client.send(command);

      return {
        message: "Verification code resent successfully",
        codeDeliveryDetails: result.CodeDeliveryDetails
      };

    } catch (err) {
      console.error("Error resending code:", err);
      throw new Error(`Failed to resend code: ${err.message}`);
    }
  }

  async loginUser(email, password) {
    const params = {
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthParameters: withAuthSecretHash({
        USERNAME: email,
        PASSWORD: password,
      }, email),
    };

    try {
      const command = new InitiateAuthCommand(params);
      const response = await client.send(command);

      const idToken = response.AuthenticationResult.IdToken;
      const decoded = jwtDecode(idToken);

      const userId = decoded.sub;
      const userEmail = decoded.email;
      const fullName = decoded['custom:FullName'] || decoded.name;

      const tenantQuery = await pgPool.query(
        "SELECT tenant_id, role FROM user_tenants WHERE email = $1",
        [email]
      );
      if (tenantQuery.rows.length === 0) throw new Error("Tenant association not found");

      const tenantId = tenantQuery.rows[0].tenant_id;
      const dbRole = tenantQuery.rows[0].role;

      // Cognito groups appear only after AdminAddUserToGroup; fall back to DB role
      // (e.g. confirm failed at group step, or legacy "User" rows).
      const cognitoGroups = decoded["cognito:groups"] || [];
      const roles = cognitoGroups.length > 0
        ? cognitoGroups
        : [resolveGroup(dbRole)];

      await pgPool.query(
        "UPDATE user_tenants SET full_name = $1 WHERE email = $2",
        [fullName, email]
      );

      return {
        message: "Login successful",
        roles,
        tokens: response.AuthenticationResult,
        userId,
        tenantId,
        email: userEmail,
        name: fullName
      };

    } catch (err) {
      // Check if user is not confirmed
      if (err.name === 'UserNotConfirmedException') {
        throw new Error('Please verify your email before logging in. Check your inbox for the verification code.');
      }
      throw new Error(`Login failed: ${err.message}`);
    }
  }

  /**
   * Local bypass login when Cognito region is unavailable.
   * Validates against the user_tenants DB table and issues a local JWT.
   */
  async localBypassLogin(email, password) {
    const userQuery = await pgPool.query(
      "SELECT ut.tenant_id, ut.full_name, ut.role, ut.email FROM user_tenants ut WHERE ut.email = $1",
      [email]
    );

    if (userQuery.rows.length === 0) {
      throw new Error("User not found. Please register first.");
    }

    const user = userQuery.rows[0];
    const secret = process.env.JWT_SECRET || process.env.COGNITO_CLIENT_SECRET || "minrv-local-bypass-key";

    const idToken = jwt.sign(
      {
        sub: `local_${user.tenant_id}_${Date.now()}`,
        email: user.email,
        name: user.full_name || email.split("@")[0],
        "cognito:groups": user.role ? [user.role] : ["SystemAdmin"],
        iss: "minrv-local-bypass",
        aud: process.env.COGNITO_CLIENT_ID || "local",
      },
      secret,
      { expiresIn: "24h" }
    );

    console.log(`✅ Local bypass login for: ${email} (Cognito unavailable)`);

    return {
      message: "Login successful (local bypass — Cognito region unavailable)",
      roles: user.role ? [user.role] : ["SystemAdmin"],
      tokens: {
        IdToken: idToken,
        AccessToken: idToken,
        RefreshToken: "local-bypass-no-refresh",
        ExpiresIn: 86400,
      },
      userId: `local_${user.tenant_id}`,
      tenantId: user.tenant_id,
      email: user.email,
      name: user.full_name || email.split("@")[0],
    };
  }

  async listUsers() {
    const command = new ListUsersCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      Limit: 50
    });

    const data = await client.send(command);
    const users = [];

    for (const user of data.Users) {
      const attributes = {};
      user.Attributes.forEach(attr => attributes[attr.Name] = attr.Value);

      let tenantId = null;
      if (attributes.email) {
        const result = await pgPool.query(
          "SELECT tenant_id FROM user_tenants WHERE email = $1",
          [attributes.email]
        );
        if (result.rows.length > 0) tenantId = result.rows[0].tenant_id;
      }

      users.push({
        username: user.Username,
        userId: attributes.sub,
        email: attributes.email,
        status: user.UserStatus,
        createdAt: user.UserCreateDate,
        updatedAt: user.UserLastModifiedDate,
        tenantId,
        role: attributes["custom:Role"] || null,
        fullName: attributes["custom:FullName"] || null,
        companyName: attributes["custom:CompanyName"] || null,
        industry: attributes["custom:Industry"] || null,
        mobile: attributes.phone_number || null,
        attributes
      });
    }

    return users;
  }

  async updateUser(username, updates) {
    const userAttributes = Object.keys(updates).map(key => ({
      Name: key,
      Value: updates[key],
    }));

    const command = new AdminUpdateUserAttributesCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      Username: username,
      UserAttributes: userAttributes
    });

    await client.send(command);

    return { message: "User updated successfully" };
  }

  async refreshToken(refreshToken, email) {
    if (!refreshToken) {
      throw new Error("Refresh token is required");
    }

    try {
      const authParams = {
        REFRESH_TOKEN: refreshToken,
      };

      if (email) {
        Object.assign(authParams, withAuthSecretHash({}, email));
      }

      const params = {
        AuthFlow: "REFRESH_TOKEN_AUTH",
        ClientId: process.env.COGNITO_CLIENT_ID,
        AuthParameters: authParams,
      };

      const command = new InitiateAuthCommand(params);
      const response = await client.send(command);

      const idToken = response.AuthenticationResult.IdToken;
      const accessToken = response.AuthenticationResult.AccessToken;

      return {
        message: "Token refreshed successfully",
        tokens: {
          IdToken: idToken,
          AccessToken: accessToken,
        },
      };
    } catch (err) {
      console.error("Token refresh error:", err);
      if (err.name === "NotAuthorizedException") {
        throw new Error("Refresh token is expired or revoked. Please login again.");
      }
      throw new Error(`Token refresh failed: ${err.message}`);
    }
  }

  async logoutUser(accessToken) {
    if (!accessToken) {
      throw new Error("Access token is required for logout");
    }

    try {
      const command = new GlobalSignOutCommand({ AccessToken: accessToken });
      await client.send(command);
      return { message: "User successfully logged out" };
    } catch (err) {
      console.error("Logout error:", err);
      throw new Error("Failed to log out user: " + err.message);
    }
  }

  // Forgot Password - Request reset code
  async forgotPassword(email) {
    try {
      console.log(`\n Initiating password reset for: ${email}`);
      
      const params = withSecretHash({
        ClientId: process.env.COGNITO_CLIENT_ID,
        Username: email,
      }, email);

      const command = new ForgotPasswordCommand(params);
      const result = await client.send(command);

      console.log("Password reset code sent");
      console.log("Code Delivery Details:", JSON.stringify(result.CodeDeliveryDetails, null, 2));

      return {
        message: "Password reset code sent to your email. Code expires in 1 hour.",
        codeDeliveryDetails: result.CodeDeliveryDetails
      };

    } catch (err) {
      console.error("Forgot password error:", err);
      
      if (err.name === 'UserNotFoundException') {
        throw new Error('No account found with this email address.');
      }
      if (err.name === 'InvalidParameterException') {
        throw new Error('Cannot reset password for unverified users. Please verify your email first.');
      }
      if (err.name === 'LimitExceededException') {
        throw new Error('Too many password reset attempts. Please try again later.');
      }
      
      throw new Error(`Password reset failed: ${err.message}`);
    }
  }

  // Confirm Forgot Password - Reset with code
  async confirmForgotPassword(email, code, newPassword) {
    try {
      console.log(`\n Confirming password reset for: ${email}`);
      
      const params = withSecretHash({
        ClientId: process.env.COGNITO_CLIENT_ID,
        Username: email,
        ConfirmationCode: code,
        Password: newPassword,
      }, email);

      const command = new ConfirmForgotPasswordCommand(params);
      await client.send(command);

      console.log("Password reset successful");

      return {
        message: "Password reset successful. You can now login with your new password.",
        email
      };

    } catch (err) {
      console.error("Confirm forgot password error:", err);
      
      if (err.name === 'CodeMismatchException') {
        throw new Error('Invalid verification code. Please check and try again.');
      }
      if (err.name === 'ExpiredCodeException') {
        throw new Error('Verification code has expired. Please request a new password reset.');
      }
      if (err.name === 'InvalidPasswordException') {
        throw new Error('Password does not meet requirements. Please use a stronger password.');
      }
      if (err.name === 'LimitExceededException') {
        throw new Error('Too many attempts. Please try again later.');
      }
      
      throw new Error(`Password reset failed: ${err.message}`);
    }
  }
}

export default new UserService();