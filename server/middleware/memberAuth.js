const jwt = require('jsonwebtoken');

/**
 * Member login middleware: accepts a member token (Bearer <token>) and sets
 * req.memberId. Admin tokens are not member sessions and are rejected.
 */
const memberAuth = (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Please log in.' });
  }
  try {
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    if (decoded.role !== 'member' || !decoded.sub) {
      return res.status(401).json({ success: false, message: 'Please log in as a member.' });
    }
    req.memberId = decoded.sub;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: error.name === 'TokenExpiredError' ? 'Session expired. Please log in again.' : 'Please log in.',
    });
  }
};

/**
 * Like memberAuth, but a logged-in admin is let through too (the admin can
 * see everything members can). Sets req.memberId for members, req.admin
 * for the admin.
 */
memberAuth.orAdmin = (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Please log in.' });
  }
  try {
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    if (decoded.role === 'admin') {
      req.admin = decoded;
      return next();
    }
    if (decoded.role === 'member' && decoded.sub) {
      req.memberId = decoded.sub;
      return next();
    }
    return res.status(401).json({ success: false, message: 'Please log in.' });
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: error.name === 'TokenExpiredError' ? 'Session expired. Please log in again.' : 'Please log in.',
    });
  }
};

module.exports = memberAuth;
