const Member = require('../models/Member');
const { DEFAULT_DESIGNATION, matchDesignation } = require('../config/designations');

/**
 * Bring old records in line with the fixed designation list.
 *
 * Designation used to be free text (often a job title from the Google Form,
 * e.g. "Pathologist"). Values that aren't one of the designations move to
 * "Position at Workplace" (jobTitle) and the designation becomes "Member".
 * Values that match a designation apart from case/spacing are tidied.
 * Safe to run any time; returns how many members were changed.
 */
async function normalizeDesignations() {
  const members = await Member.find({})
    .select('designation jobTitle')
    .lean();

  let changed = 0;
  for (const m of members) {
    const current = (m.designation || '').trim();
    const match = matchDesignation(current);
    if (match && match === m.designation) continue;

    const update = { designation: match || DEFAULT_DESIGNATION };
    if (!match && current && !(m.jobTitle || '').trim()) {
      update.jobTitle = current; // keep the old text
    }
    await Member.updateOne({ _id: m._id }, { $set: update });
    changed++;
  }
  return changed;
}

module.exports = { normalizeDesignations };
