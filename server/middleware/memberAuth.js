const jwt = require('jsonwebtoken');
const Member = require('../models/Member');
const { jwtSecret } = require('../config/secrets');

/**
 * The id of the member a token belongs to, or null if the login no longer
 * counts: member deleted or not approved, or password changed since.
 */
async function currentMemberId(decoded) {
  if (decoded.role !== 'member' || !decoded.sub) return null;
  const member = await Member.findById(decoded.sub).select('approvalStatus passwordChangedAt').lean();
  if (!member || member.approvalStatus === 'pending') return null;
  if (member.passwordChangedAt && decoded.iat < Math.floor(member.passwordChangedAt / 1000)) return null;
  return decoded.sub;
}

const reject = (res, error) =>
  res.status(401).json({
    success: false,
    message: error && error.name === 'TokenExpiredError' ? 'Session expired. Please log in again.' : 'Please log in.',
  });

function check({ allowAdmin }) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return reject(res);
    let decoded;
    try {
      decoded = jwt.verify(header.slice(7), jwtSecret());
    } catch (error) {
      return reject(res, error);
    }
    if (allowAdmin && decoded.role === 'admin') {
      req.admin = decoded;
      return next();
    }
    try {
      req.memberId = await currentMemberId(decoded);
    } catch (error) {
      console.error('Member login check failed:', error.message);
      return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
    return req.memberId ? next() : reject(res);
  };
}

/**
 * Member login middleware: accepts a member token (Bearer <token>) and sets
 * req.memberId. Admin tokens are not member sessions and are rejected.
 */
const memberAuth = check({ allowAdmin: false });

/**
 * Like memberAuth, but a logged-in admin is let through too (the admin can
 * see everything members can). Sets req.memberId for members, req.admin
 * for the admin.
 */
memberAuth.orAdmin = check({ allowAdmin: true });

module.exports = memberAuth;
