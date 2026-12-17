const Member = require('../models/Member');
const { nextSequence, raiseSequence } = require('../models/Counter');

const COUNTER = 'membershipNumber';

/**
 * Next free membership number. Numbers come from a counter that only goes
 * up, so a deleted member's number is never handed out again. The loop skips
 * any number an admin has set by hand in the meantime.
 */
async function nextMembershipNumber() {
  for (;;) {
    const n = await nextSequence(COUNTER);
    const taken = await Member.exists({ membershipNumber: n });
    if (!taken) return n;
  }
}

/**
 * Give a number to every approved member that doesn't have one, oldest
 * first (by when they were added). Also sets the default role on members
 * created before roles existed. Safe to run any time; it only fills gaps.
 */
async function assignMissingMembershipNumbers() {
  // keep the counter ahead of any existing number (e.g. set by hand)
  const highest = await Member.findOne({ membershipNumber: { $ne: null } })
    .sort({ membershipNumber: -1 })
    .select('membershipNumber')
    .lean();
  if (highest) await raiseSequence(COUNTER, highest.membershipNumber);

  await Member.updateMany(
    { $or: [{ role: { $exists: false } }, { role: '' }, { role: null }] },
    { $set: { role: 'Member' } }
  );

  const unnumbered = await Member.find({
    approvalStatus: { $ne: 'pending' },
    $or: [{ membershipNumber: { $exists: false } }, { membershipNumber: null }],
  })
    .sort({ createdAt: 1, _id: 1 })
    .select('_id')
    .lean();

  for (const { _id } of unnumbered) {
    const n = await nextMembershipNumber();
    await Member.updateOne(
      { _id, $or: [{ membershipNumber: { $exists: false } }, { membershipNumber: null }] },
      { $set: { membershipNumber: n } }
    );
  }

  return unnumbered.length;
}

module.exports = { nextMembershipNumber, assignMissingMembershipNumbers };
