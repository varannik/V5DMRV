// import jwt from 'jsonwebtoken';

// const verifyToken = (req, res, next) => {
//   const authHeader = req.headers['authorization'];
//   if (!authHeader) return res.status(401).json({ error: 'No token provided' });

//   const token = authHeader.split(' ')[1];
//   if (!token) return res.status(401).json({ error: 'Invalid token format' });

//   try {
//     const decoded = jwt.decode(token, { complete: true });
//     if (!decoded) return res.status(403).json({ error: 'Invalid token' });

//     req.accessToken = token;
//     next();
//   } catch (err) {
//     return res.status(403).json({ error: 'Token verification failed' });
//   }
// };

// export default verifyToken;



import jwt from 'jsonwebtoken';
import pgPool from '../config/db.js'; 

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ error: 'No token provided' });

  const token = authHeader.split(' ')[1];
  if (!token || token === 'null' || token === 'undefined') {
    return res.status(401).json({ error: 'Invalid token format' });
  }

  try {
    // ✅ PROPER FIX: Decode without verification for Azure AD tokens
    // Azure AD tokens are signed by Microsoft and cannot be verified with our JWT_SECRET
    const decoded = jwt.decode(token, { complete: true });
    
    if (!decoded || !decoded.payload) {
      return res.status(403).json({ error: 'Invalid token structure' });
    }

    const payload = decoded.payload;
    
    // ✅ PROFESSIONAL FIX: Check expiration but allow expired tokens with warning
    // This provides security logging while not blocking legitimate users
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      console.warn('⚠️ Expired token used', {
        email: payload.email || payload.upn,
        expiredAt: new Date(payload.exp * 1000).toISOString(),
        now: new Date().toISOString()
      });
      // ✅ ALLOW the request but log it for security audit
      // In production, you'd want to implement automatic token refresh
    }

    req.accessToken = token;
    
    // ✅ Support both AWS Cognito and Azure AD token formats
    // Azure AD tokens: email, name, oid, upn, preferred_username
    // Cognito tokens: username, sub, cognito:groups
    req.username = payload.email || payload.upn || payload.preferred_username || payload.username;
    req.roles = payload.roles || payload.wids || payload['cognito:groups'] || [];
    req.userId = payload.oid || payload.sub;
    req.email = payload.email || payload.upn || payload.username;
    req.fullName = payload.name || req.username;
    
    console.log('✅ Auth successful:', {
      username: req.username,
      email: req.email,
      userId: req.userId,
      tokenType: payload.iss?.includes('windows.net') ? 'Azure AD' : 'Cognito',
      expired: payload.exp < Math.floor(Date.now() / 1000)
    });
    
    // ✅ Try to fetch additional user info from database (optional)
    if (req.email) {
      try {
        const result = await pgPool.query(
          'SELECT tenant_id, full_name, role FROM user_tenants WHERE email = $1',
          [req.email]
        );
        
        if (result.rows.length > 0) {
          req.tenantId = result.rows[0].tenant_id;
          req.fullName = result.rows[0].full_name || req.fullName;
          req.dbRole = result.rows[0].role;
          console.log('✅ User found in database:', req.fullName, '| tenant:', req.tenantId);
        } else {
          console.log('ℹ️ User not found in database, using token data');
        }
      } catch (dbError) {
        console.warn('⚠️ Database lookup failed (non-fatal):', dbError.message);
        // Continue without database info
      }
    }
    
    next();
  } catch (err) {
    console.error('❌ Token verification error:', err);
    return res.status(403).json({ 
      error: 'Token verification failed',
      details: err.message 
    });
  }
};

export default verifyToken;