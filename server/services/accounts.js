const crypto = require('crypto');
const Member = require('../models/Member');
const { sendAccountInvite, sendPasswordReset, isMailServerDown } = require('./emailService');

const INVITE_DAYS = 7;
const RESET_HOURS = 2;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Base URL for links in emails: SITE_URL if set, else the site the admin
 * (or member) is using right now.
 */
function siteUrl(req) {
  const configured = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const origin = req && req.get && req.get('origin');
  if (origin && /^https?:\/\//.test(origin)) return origin.replace(/\/+$/, '');
  const host = req && req.get && req.get('host');
  return host ? `${req.protocol}://${host}` : 'http://localhost:5000';
}

/** Create a one-time code for a member and return the plain code. */
async function issueToken(memberId, type) {
  const token = crypto.randomBytes(32).toString('hex');
  const ms = type === 'invite' ? INVITE_DAYS * 864e5 : RESET_HOURS * 36e5;
  await Member.updateOne(
    { _id: memberId },
    {
      $set: {
        accountToken: hashToken(token),
        accountTokenType: type,
        accountTokenExpires: new Date(Date.now() + ms),
      },
    }
  );
  return token;
}

/**
 * Email a member their "create your account" link.
 * `welcome` adds the "you are now a member" wording (used on approval).
 * Throws if the email can't be sent.
 */
async function sendInvite(member, req, { welcome = true } = {}) {
  const token = await issueToken(member._id, 'invite');
  const link = `${siteUrl(req)}/account.html?invite=${token}`;
  await sendAccountInvite(member, link, { welcome, days: INVITE_DAYS });
  await Member.updateOne({ _id: member._id }, { $set: { accountInviteSentAt: new Date() } });
}

/** Email a password reset link. Throws if the email can't be sent. */
async function sendReset(member, req) {
  const token = await issueToken(member._id, 'reset');
  const link = `${siteUrl(req)}/account.html?reset=${token}`;
  await sendPasswordReset(member, link, { hours: RESET_HOURS });
}

/**
 * Find the member a link code belongs to (still valid and of `type`),
 * including the account fields. Returns null if invalid or expired.
 */
async function findByToken(token, type) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  return Member.findOne({
    accountToken: hashToken(token),
    accountTokenType: type,
    accountTokenExpires: { $gt: new Date() },
    approvalStatus: { $ne: 'pending' },
  }).select('+passwordHash +accountToken +accountTokenType +accountTokenExpires');
}

/**
 * Send invites to approved members without an account, best effort.
 * Used after imports; returns how many were emailed.
 */
async function inviteMembers(members, req) {
  let sent = 0;
  for (const m of members) {
    try {
      await sendInvite(m, req);
      sent++;
    } catch (err) {
      console.error(`Account invite to ${m.email} failed:`, err.message);
      if (isMailServerDown(err)) break; // the rest would fail the same way
    }
  }
  return sent;
}

module.exports = { sendInvite, sendReset, findByToken, inviteMembers, siteUrl, INVITE_DAYS };
