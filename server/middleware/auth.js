const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/secrets');

/**
 * JWT Authentication Middleware
 * Verifies the token from Authorization header (Bearer <token>)
 */
const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided.',
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, jwtSecret());
    // Member logins use the same signing key; only admin tokens pass here
    if (decoded.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Admin access only.' });
    }
    req.admin = decoded;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expired. Please login again.',
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Invalid token.',
    });
  }
};

module.exports = authMiddleware;
