const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Member = require('../models/Member');
const memberAuth = require('../middleware/memberAuth');
const { readMemberInput, MEMBER_EDITABLE } = require('../utils/memberInput');
const { findByToken, sendReset } = require('../services/accounts');
const { jwtSecret } = require('../config/secrets');
const { recordHit, isOver } = require('../utils/rateLimit');
const router = express.Router();

const MIN_PASSWORD = 8;
const SESSION = '30d';

// Fields other members may see once logged in (never email, phone or DOB)
const DIRECTORY_FIELDS =
  'fullName membershipNumber designation customRole membershipType qualification specialization ' +
  'jobTitle primaryAssociation mmcNumber address labAttachments gender specialInterests hobbies notes profilePhoto';

// Counts this try and says whether there have been too many
function tooMany(key, limit = 10, windowMs = 15 * 60 * 1000) {
  recordHit(key, windowMs);
  return isOver(key, limit + 1, windowMs);
}

const sessionFor = (member) =>
  jwt.sign({ role: 'member', sub: String(member._id) }, jwtSecret(), { expiresIn: SESSION });

const publicSelf = (m) => ({
  _id: m._id,
  fullName: m.fullName,
  email: m.email,
  membershipNumber: m.membershipNumber,
});

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return `Password must be at least ${MIN_PASSWORD} characters.`;
  }
  if (password.length > 200) return 'Password is too long.';
  return null;
}

/**
 * GET /api/account/link?type=invite|reset&token=...
 * Check a link from an email before showing the password form.
 */
router.get('/link', async (req, res, next) => {
  const type = req.query.type === 'reset' ? 'reset' : 'invite';
  let member;
  try {
    member = await findByToken(req.query.token, type);
  } catch (error) {
    return next(error);
  }
  if (!member) {
    return res.status(400).json({
      success: false,
      message: 'This link is invalid or has expired. Ask the association to send a new one.',
    });
  }
  res.json({ success: true, data: { fullName: member.fullName, email: member.email } });
});

/**
 * POST /api/account/setup  { token, password }
 * First password from the "create your account" email. Logs the member in.
 */
router.post('/setup', async (req, res) => {
  try {
    const { token, password } = req.body || {};
    const problem = checkPassword(password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const member = await findByToken(token, 'invite');
    if (!member) {
      return res.status(400).json({
        success: false,
        message: 'This link is invalid or has expired. Ask the association to send a new one.',
      });
    }

    member.passwordHash = await bcrypt.hash(password, 12);
    member.passwordChangedAt = new Date(); // ends logins made before now
    member.accountCreatedAt = member.accountCreatedAt || new Date();
    member.accountToken = '';
    member.accountTokenType = '';
    member.accountTokenExpires = null;
    await member.save();

    res.json({ success: true, message: 'Your account is ready.', token: sessionFor(member), member: publicSelf(member) });
  } catch (error) {
    console.error('Account setup error:', error);
    res.status(500).json({ success: false, message: 'Could not create your account. Please try again.' });
  }
});

/**
 * POST /api/account/login  { email, password }
 */
router.post('/login', async (req, res) => {
  try {
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    const password = String((req.body || {}).password || '');
    if (tooMany(`login:${req.ip}`, 20) || tooMany(`login:${email}`, 8)) {
      return res.status(429).json({ success: false, message: 'Too many attempts. Please wait 15 minutes and try again.' });
    }

    const member = await Member.findOne({ email, approvalStatus: { $ne: 'pending' } }).select('+passwordHash');
    const ok = member && member.passwordHash && (await bcrypt.compare(password, member.passwordHash));
    if (!ok) {
      return res.status(401).json({
        success: false,
        message: member && !member.passwordHash
          ? 'You haven’t created your account yet. Use the link in your welcome email, or ask the association to resend it.'
          : 'Incorrect email or password.',
      });
    }

    res.json({ success: true, token: sessionFor(member), member: publicSelf(member) });
  } catch (error) {
    console.error('Member login error:', error);
    res.status(500).json({ success: false, message: 'Could not log in. Please try again.' });
  }
});

/**
 * POST /api/account/forgot  { email }
 * Always answers the same way, so it can't be used to discover members.
 */
router.post('/forgot', async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const reply = {
    success: true,
    message: 'If that email belongs to a member account, a reset link is on its way.',
  };
  if (tooMany(`forgot:${req.ip}`, 10) || tooMany(`forgot:${email}`, 3, 60 * 60 * 1000)) {
    return res.json(reply);
  }
  try {
    const member = await Member.findOne({ email, approvalStatus: { $ne: 'pending' } }).select('+passwordHash');
    if (member && member.passwordHash) await sendReset(member, req);
  } catch (error) {
    console.error('Password reset email failed:', error.message);
  }
  res.json(reply);
});

/**
 * POST /api/account/reset  { token, password }
 */
router.post('/reset', async (req, res) => {
  try {
    const { token, password } = req.body || {};
    const problem = checkPassword(password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const member = await findByToken(token, 'reset');
    if (!member) {
      return res.status(400).json({ success: false, message: 'This reset link is invalid or has expired. Request a new one.' });
    }

    member.passwordHash = await bcrypt.hash(password, 12);
    member.passwordChangedAt = new Date(); // ends logins made before now
    member.accountToken = '';
    member.accountTokenType = '';
    member.accountTokenExpires = null;
    await member.save();

    res.json({ success: true, message: 'Password changed.', token: sessionFor(member), member: publicSelf(member) });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ success: false, message: 'Could not change your password. Please try again.' });
  }
});

// ---------------- logged-in member ----------------

/** GET /api/account/me — the member's own full profile */
router.get('/me', memberAuth, async (req, res) => {
  const member = await Member.findById(req.memberId).select('-paymentScreenshot');
  if (!member || member.approvalStatus === 'pending') {
    return res.status(401).json({ success: false, message: 'Please log in.' });
  }
  res.json({ success: true, data: member, editable: MEMBER_EDITABLE });
});

/** PUT /api/account/me — edit own profile; changes go live immediately */
router.put('/me', memberAuth, async (req, res) => {
  try {
    const member = await Member.findById(req.memberId);
    if (!member || member.approvalStatus === 'pending') {
      return res.status(401).json({ success: false, message: 'Please log in.' });
    }

    const { data, status, error } = await readMemberInput(req.body || {}, member, { allowed: MEMBER_EDITABLE });
    if (error) return res.status(status).json({ success: false, message: error });

    if (data.phone && data.phone !== member.phone) {
      const clash = await Member.exists({ _id: { $ne: member._id }, phone: data.phone });
      if (clash) return res.status(409).json({ success: false, message: 'Another member already has this phone number.' });
    }

    Object.assign(member, data);
    await member.save();
    const fresh = await Member.findById(member._id).select('-paymentScreenshot');
    res.json({ success: true, message: 'Your profile has been updated.', data: fresh });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ success: false, message: 'Could not save your profile. Please try again.' });
  }
});

/** POST /api/account/password { currentPassword, newPassword } */
router.post('/password', memberAuth, async (req, res) => {
  try {
    if (tooMany(`password:${req.memberId}`, 10)) {
      return res.status(429).json({ success: false, message: 'Too many attempts. Please wait 15 minutes and try again.' });
    }
    const { currentPassword, newPassword } = req.body || {};
    const problem = checkPassword(newPassword);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const member = await Member.findById(req.memberId).select('+passwordHash');
    if (!member || !(await bcrypt.compare(String(currentPassword || ''), member.passwordHash || ''))) {
      // 400, not 401: a typo here must not end the member's session
      return res.status(400).json({ success: false, message: 'Your current password is incorrect.' });
    }
    member.passwordHash = await bcrypt.hash(newPassword, 12);
    member.passwordChangedAt = new Date(); // ends logins on other devices
    await member.save();
    res.json({ success: true, message: 'Password changed.', token: sessionFor(member) });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'Could not change your password.' });
  }
});

/**
 * GET /api/account/members — directory with profile details, for logged-in
 * members and the admin.
 * Same people as the public page; email, phone and date of birth are never sent.
 */
router.get('/members', memberAuth.orAdmin, async (req, res) => {
  try {
    const members = await Member.find({
      membershipStatus: { $in: ['active', 'pending_renewal'] },
      approvalStatus: { $ne: 'pending' },
    })
      .select(DIRECTORY_FIELDS)
      .sort({ fullName: 1 })
      .lean();
    res.json({ success: true, data: members });
  } catch (error) {
    console.error('Member directory error:', error);
    res.status(500).json({ success: false, message: 'Could not load members.' });
  }
});

module.exports = router;
