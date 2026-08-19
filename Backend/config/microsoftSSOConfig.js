import 'dotenv/config';

const clientId = process.env.MICROSOFT_CLIENT_ID || '';
const tenantId = process.env.MICROSOFT_TENANT_ID || '';
const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
const tenantBase = tenantId
  ? `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0`
  : '';

export const microsoftSSOConfig = {
  clientId,
  clientSecret,
  tenantId,

  authorizationUrl: tenantBase ? `${tenantBase}/authorize` : '',
  tokenUrl: tenantBase ? `${tenantBase}/token` : '',
  graphUrl: 'https://graph.microsoft.com/v1.0/me',

  scopes: ['openid', 'profile', 'email', 'User.Read'],

  get redirectUri() {
    return process.env.MICROSOFT_REDIRECT_URI || (process.env.NODE_ENV === 'production'
      ? 'https://minrv.4401.earth/api/sso/microsoft/callback'
      : 'http://localhost:4000/api/sso/microsoft/callback');
  },

  responseType: 'code',
  grantType: 'authorization_code',
};

export default microsoftSSOConfig;
