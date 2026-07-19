const { createRemoteJWKSet, jwtVerify } = require("jose-cjs");


const JWKS = createRemoteJWKSet(
  new URL(`${process.env.FRONTEND_URL}/api/auth/jwks`)
);

async function verifyAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const token = authHeader.split(' ')[1];
    const { payload } = await jwtVerify(token, JWKS);

    req.userId = payload.sub;        
    req.userEmail = payload.email; 
    next(); 
  } catch (error) {
    console.error('Auth verify failed:', error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = verifyAuth;