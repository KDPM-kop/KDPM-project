/**
 * Member ranks, highest priority first.
 *
 * The public Members page shows ranked members first, grouped under each
 * rank in this order. Members without a rank follow, split into Lifetime
 * and Temporary members as before.
 *
 * To change ranks, edit this list and restart the server. Renaming a rank
 * here does not rename it on members who already have it; reassign those
 * in the admin panel (Members → member → Edit → Rank).
 *
 * Example: ['President', 'Vice President', 'Secretary', 'Treasurer', 'Committee Member']
 */
const RANKS = [];

module.exports = { RANKS };
