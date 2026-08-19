import microsoftSSOService from '../service/microsoftSSOService.js';
import ssoSessionCache from '../service/ssoSessionCache.js';
import crypto from 'crypto';

class MicrosoftSSOController {
  
  async initiateLogin(req, res) {
    try {
      const { authUrl, state } = microsoftSSOService.generateAuthUrl();
      
      if (req.session) {
        req.session.microsoftSSOState = state;
      }
      
      res.json({
        success: true,
        authUrl: authUrl,
        state: state
      });
    } catch (error) {
      console.error('Microsoft SSO initiation error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to initiate Microsoft SSO login'
      });
    }
  }
  
  async handleCallback(req, res) {
    try {
      const { code, state, error, error_description } = req.query;

      console.log('Microsoft SSO callback received');
      console.log('Query params:', {
        hasCode: Boolean(code),
        hasState: Boolean(state),
        error: error || null,
      });
      
      if (error) {
        console.error('Microsoft OAuth error:', error, error_description);
        const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth' : 'http://localhost:3000');
        return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(error_description || error)}`);
      }
      
      if (!code) {
        console.error('No authorization code provided');
        const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth' : 'http://localhost:3000');
        return res.redirect(`${frontendUrl}/login?error=No authorization code provided`);
      }
      
      // Check if code was already processed (prevent replay attacks)
      if (ssoSessionCache.isCodeProcessed(code)) {
        console.log('⚠️ Code already processed, redirecting to success page');
        const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth' : 'http://localhost:3000');
        // Redirect to login with success message - user already logged in
        return res.redirect(`${frontendUrl}/login?auth=success`);
      }
      
      console.log('Processing callback with code:', code.substring(0, 20) + '...');
      
      const result = await microsoftSSOService.handleCallback(code, state);
      
      console.log('Microsoft SSO result:', {
        userId: result.userId,
        tenantId: result.tenantId,
        email: result.email,
        roles: result.roles,
      });
      
      // Mark code as processed
      ssoSessionCache.markCodeAsProcessed(code);
      
      // Generate session ID
      const sessionId = crypto.randomBytes(32).toString('hex');
      
      // Store auth data in cache
      const authDataForStorage = {
        tokens: result.tokens,
        roles: result.roles,
        userId: result.userId,
        tenantId: result.tenantId,
        loginTime: Date.now(),
        name: result.name,
        email: result.email
      };
      
      ssoSessionCache.createSession(sessionId, authDataForStorage);
      
      const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth' : 'http://localhost:3000');
      
      console.log('Redirecting to /sso-callback.html with session ID');
      res.redirect(`${frontendUrl}/sso-callback.html?session_id=${sessionId}`);
      
    } catch (error) {
      console.error('Microsoft SSO callback error:', error);
      console.error('Error stack:', error.stack);
      
      const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth' : 'http://localhost:3000');
      const errorMessage = encodeURIComponent(error.message);
      res.redirect(`${frontendUrl}/login?error=${errorMessage}`);
    }
  }
  
  async getSessionData(req, res) {
    try {
      const { session_id } = req.query;
      
      if (!session_id) {
        return res.status(400).json({
          success: false,
          error: 'Session ID required'
        });
      }
      
      const sessionData = ssoSessionCache.getSession(session_id);
      
      if (!sessionData) {
        return res.status(404).json({
          success: false,
          error: 'Session expired or invalid'
        });
      }
      
      res.json({
        success: true,
        data: sessionData
      });
      
    } catch (error) {
      console.error('Error retrieving session data:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve session data'
      });
    }
  }
  
  async getConfig(req, res) {
    try {
      const redirectUri = process.env.MICROSOFT_REDIRECT_URI || (process.env.NODE_ENV === 'production' ? 'https://minrv.4401.earth/api/sso/microsoft/callback' : 'http://localhost:4000/api/sso/microsoft/callback');
      res.json({
        success: true,
        config: {
          clientId: process.env.MICROSOFT_CLIENT_ID || '',
          tenantId: process.env.MICROSOFT_TENANT_ID || '',
          redirectUri: redirectUri
        }
      });
    } catch (error) {
      console.error('Error getting Microsoft SSO config:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get Microsoft SSO configuration'
      });
    }
  }
}

export default new MicrosoftSSOController();