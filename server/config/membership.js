/**
 * Membership types.
 * APMKD now offers only Lifetime (permanent) membership. "Temporary
 * Membership" is kept only so older records still load; no new member
 * can be given it, and an existing one can only be moved to Lifetime.
 */
const LIFETIME = 'Lifetime Membership';
const LEGACY_TEMPORARY = 'Temporary Membership';

module.exports = {
  LIFETIME,
  LEGACY_TEMPORARY,
  ALL_MEMBERSHIP_TYPES: [LIFETIME, LEGACY_TEMPORARY], // what the database accepts
  OFFERED_MEMBERSHIP_TYPES: [LIFETIME], // what can be chosen now
};
