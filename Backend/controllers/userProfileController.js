// Backend_code/controllers/userProfileController.js
import { 
    CognitoIdentityProviderClient,
    GetUserCommand,
    UpdateUserAttributesCommand,
  } from '@aws-sdk/client-cognito-identity-provider';
  import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
  import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
  
  // Initialize AWS Clients
  const cognitoClient = new CognitoIdentityProviderClient({
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
  
  const s3Client = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });

  // ✅ CHANGED: Use new avatar bucket
  const AVATAR_BUCKET = process.env.AVATAR_BUCKET_NAME || 'storageminrv';
  
  // Get user profile from Cognito
  export const getUserProfileHandler = async (req, res) => {
    console.log('📋 Getting user profile...');
    try {
      const accessToken = req.user.accessToken;
  
      const command = new GetUserCommand({
        AccessToken: accessToken,
      });
  
      const response = await cognitoClient.send(command);
  
      const attributes = {};
      response.UserAttributes.forEach(attr => {
        attributes[attr.Name] = attr.Value;
      });
  
      const profile = {
        userId: response.Username,
        name: attributes.name || '',
        email: attributes.email || '',
        phone: attributes.phone_number || '',
        avatarUrl: attributes['custom:avatar_url'] || null,
      };
  
      console.log('✅ Profile fetched:', profile);
      res.json(profile);
    } catch (error) {
      console.error('❌ Get profile error:', error);
      res.status(500).json({ 
        error: 'Failed to fetch profile',
        message: error.message 
      });
    }
  };
  
  // Update user profile in Cognito
  export const updateUserProfileHandler = async (req, res) => {
    console.log('📝 Updating user profile...');
    try {
      const accessToken = req.user.accessToken;
      const { name, phone } = req.body;
  
      const userAttributes = [];
  
      if (name) {
        userAttributes.push({
          Name: 'name',
          Value: name,
        });
      }
  
      if (phone) {
        userAttributes.push({
          Name: 'phone_number',
          Value: phone.startsWith('+') ? phone : `+${phone}`,
        });
      }
  
      if (userAttributes.length === 0) {
        return res.status(400).json({ error: 'No attributes to update' });
      }
  
      const command = new UpdateUserAttributesCommand({
        AccessToken: accessToken,
        UserAttributes: userAttributes,
      });
  
      await cognitoClient.send(command);
  
      // Get updated profile
      const getUserCommand = new GetUserCommand({
        AccessToken: accessToken,
      });
  
      const response = await cognitoClient.send(getUserCommand);
  
      const attributes = {};
      response.UserAttributes.forEach(attr => {
        attributes[attr.Name] = attr.Value;
      });
  
      const profile = {
        userId: response.Username,
        name: attributes.name || '',
        email: attributes.email || '',
        phone: attributes.phone_number || '',
        avatarUrl: attributes['custom:avatar_url'] || null,
      };
  
      console.log('✅ Profile updated:', profile);
      res.json(profile);
    } catch (error) {
      console.error('❌ Update profile error:', error);
      res.status(500).json({ 
        error: 'Failed to update profile',
        message: error.message 
      });
    }
  };
  
  // Get presigned URL for S3 avatar upload
  export const getAvatarUploadUrlHandler = async (req, res) => {
    console.log('📸 Getting avatar upload URL...');
    console.log('🪣 Using bucket:', AVATAR_BUCKET); // ✅ Added debug log
    try {
      const { fileName, fileType } = req.body;
      const userId = req.user.userId;
  
      if (!fileName || !fileType) {
        return res.status(400).json({ error: 'fileName and fileType are required' });
      }
  
      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
      if (!allowedTypes.includes(fileType)) {
        return res.status(400).json({ error: 'Invalid file type. Only JPEG, PNG, and WEBP are allowed' });
      }
  
      // Generate unique file name
      const timestamp = Date.now();
      const fileExtension = fileName.split('.').pop();
      const s3FileName = `avatars/${userId}/${timestamp}-avatar.${fileExtension}`;
  
      console.log('📁 S3 file path:', s3FileName);
  
      // ✅ CHANGED: Use AVATAR_BUCKET instead of process.env.S3_BUCKET
      const command = new PutObjectCommand({
        Bucket: AVATAR_BUCKET,
        Key: s3FileName,
        ContentType: fileType,
        ACL: 'public-read', // ✅ ADDED: Make object publicly readable
      });
  
      const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });
  
      // ✅ CHANGED: Use AVATAR_BUCKET in file URL
      const fileUrl = `https://${AVATAR_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${s3FileName}`;
  
      console.log('✅ Upload URL generated');
      console.log('🔗 File URL will be:', fileUrl); // ✅ Added debug log
      res.json({
        uploadUrl,
        fileUrl,
      });
    } catch (error) {
      console.error('❌ Get upload URL error:', error);
      res.status(500).json({ 
        error: 'Failed to generate upload URL',
        message: error.message 
      });
    }
  };
  
  // Update avatar URL in Cognito
  export const updateAvatarUrlHandler = async (req, res) => {
    console.log('🖼️ Updating avatar URL in Cognito...');
    try {
      const accessToken = req.user.accessToken;
      const { avatarUrl } = req.body;
  
      if (!avatarUrl) {
        return res.status(400).json({ error: 'avatarUrl is required' });
      }
  
      const command = new UpdateUserAttributesCommand({
        AccessToken: accessToken,
        UserAttributes: [
          {
            Name: 'custom:avatar_url',
            Value: avatarUrl,
          },
        ],
      });
  
      await cognitoClient.send(command);
  
      // Get updated profile
      const getUserCommand = new GetUserCommand({
        AccessToken: accessToken,
      });
  
      const response = await cognitoClient.send(getUserCommand);
  
      const attributes = {};
      response.UserAttributes.forEach(attr => {
        attributes[attr.Name] = attr.Value;
      });
  
      const profile = {
        userId: response.Username,
        name: attributes.name || '',
        email: attributes.email || '',
        phone: attributes.phone_number || '',
        avatarUrl: attributes['custom:avatar_url'] || null,
      };
  
      console.log('✅ Avatar URL updated:', avatarUrl);
      res.json(profile);
    } catch (error) {
      console.error('❌ Update avatar URL error:', error);
      res.status(500).json({ 
        error: 'Failed to update avatar URL',
        message: error.message 
      });
    }
  };