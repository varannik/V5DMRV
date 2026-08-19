import pgPool from '../config/db.js';
import microsoftSSOConfig from '../config/microsoftSSOConfig.js';
import crypto from 'crypto';

class MicrosoftSSOService {
  
  generateState() {
    return crypto.randomBytes(32).toString('hex');
  }
  
  generateAuthUrl() {
    const state = this.generateState();
    const params = new URLSearchParams({
      client_id: microsoftSSOConfig.clientId,
      response_type: microsoftSSOConfig.responseType,
      redirect_uri: microsoftSSOConfig.redirectUri,
      scope: microsoftSSOConfig.scopes.join(' '),
      state: state,
      response_mode: 'query'
    });
    
    const authUrl = `${microsoftSSOConfig.authorizationUrl}?${params.toString()}`;
    return { authUrl, state };
  }
  
  async exchangeCodeForToken(code) {
    try {
      const tokenResponse = await fetch(microsoftSSOConfig.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: microsoftSSOConfig.clientId,
          client_secret: microsoftSSOConfig.clientSecret,
          code: code,
          redirect_uri: microsoftSSOConfig.redirectUri,
          grant_type: microsoftSSOConfig.grantType,
          scope: microsoftSSOConfig.scopes.join(' ')
        })
      });
      
      if (!tokenResponse.ok) {
        const error = await tokenResponse.text();
        throw new Error(`Token exchange failed: ${error}`);
      }
      
      return await tokenResponse.json();
    } catch (error) {
      console.error('Error exchanging code for token:', error);
      throw new Error(`Failed to exchange code for token: ${error.message}`);
    }
  }
  
  async getUserInfo(accessToken) {
    try {
      const response = await fetch(microsoftSSOConfig.graphUrl, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (!response.ok) {
        throw new Error(`Failed to fetch user info: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error('Error fetching user info:', error);
      throw new Error(`Failed to fetch user info: ${error.message}`);
    }
  }
  
  async processMicrosoftUser(userInfo, tokens) {
    try {
      const microsoftId = userInfo.id;
      const email = userInfo.mail || userInfo.userPrincipalName;
      const fullName = userInfo.displayName;
      const firstName = userInfo.givenName || '';
      const lastName = userInfo.surname || '';
      
      if (!email) {
        throw new Error('Email not found in Microsoft user info');
      }
      
      const tenantQuery = await pgPool.query(
        "SELECT tenant_id, role FROM user_tenants WHERE email = $1 OR microsoft_id = $2",
        [email, microsoftId]
      );
      
      let tenantId;
      let userRole = 'Viewer';
      
      if (tenantQuery.rows.length > 0) {
        tenantId = tenantQuery.rows[0].tenant_id;
        userRole = tenantQuery.rows[0].role || 'Viewer';
        
        await pgPool.query(
          `UPDATE user_tenants SET 
            microsoft_id = $1, 
            microsoft_email = $2, 
            full_name = $3,
            first_name = $4,
            last_name = $5,
            last_microsoft_login = NOW(),
            sso_provider = 'microsoft'
           WHERE email = $6 OR microsoft_id = $1`,
          [microsoftId, email, fullName, firstName, lastName, email]
        );
      } else {
        console.log(`Auto-provisioning new Microsoft SSO user: ${email}`);
        
        let tenantResult = await pgPool.query("SELECT tenant_id FROM tenants LIMIT 1");
        if (tenantResult.rows.length === 0) {
          tenantResult = await pgPool.query(
            "INSERT INTO tenants (industry, company_name) VALUES ($1, $2) RETURNING tenant_id", 
            ['Technology', 'Default Company']
          );
          console.log('Created default tenant for new SSO user');
        }
        tenantId = tenantResult.rows[0].tenant_id;
        
        await pgPool.query(
          `INSERT INTO user_tenants (tenant_id, email, microsoft_id, microsoft_email, full_name, first_name, last_name, role, last_microsoft_login, sso_provider)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), 'microsoft')`,
          [tenantId, email, microsoftId, email, fullName, firstName, lastName, 'Viewer']
        );
        
        console.log(`Successfully created new Microsoft SSO user: ${email}`);
      }
      
      return {
        userId: microsoftId,
        tenantId: tenantId,
        roles: [userRole],
        tokens: {
          accessToken: tokens.access_token,
          idToken: tokens.id_token,
          refreshToken: tokens.refresh_token || null,
        },
        name: fullName,
        email: email,
      };
      
    } catch (error) {
      console.error('Error processing Microsoft user:', error);
      throw new Error(`Failed to process Microsoft user: ${error.message}`);
    }
  }
  
  async handleCallback(code, state) {
    try {
      const tokens = await this.exchangeCodeForToken(code);
      const userInfo = await this.getUserInfo(tokens.access_token);
      const result = await this.processMicrosoftUser(userInfo, tokens);
      return result;
    } catch (error) {
      console.error('Microsoft SSO callback error:', error);
      throw error;
    }
  }
}

export default new MicrosoftSSOService();