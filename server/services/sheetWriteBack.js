const Member = require('../models/Member');
const RemovedMember = require('../models/RemovedMember');
const { appendSheetRows, setColumnWhere } = require('../config/googleSheets');
const { fieldForHeader } = require('../utils/sheetColumns');

const lower = (v) => String(v || '').trim().toLowerCase();
// Same number however it is written: +91 98765 43210 = 9876543210
const phoneKey = (v) => String(v || '').replace(/\D/g, '').slice(-10);

/** Every email and phone in the sheet, verified or not. */
function sheetIdentifiers(rows, mapRow) {
  const emails = new Set();
  const phones = new Set();
  for (const row of rows) {
    const { email, phone } = mapRow(row);
    if (lower(email)) emails.add(lower(email));
    if (phoneKey(phone)) phones.add(phoneKey(phone));
  }
  return { emails, phones };
}

/** Names are stored as "Dr. Lastname Firstname", or as typed: "Firstname Lastname". */
function splitName(fullName) {
  const name = String(fullName || '').trim();
  const parts = name.replace(/^dr\.?\s+/i, '').split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { first: parts[0] || '', last: '' };
  if (/^dr\.?\s/i.test(name)) return { last: parts[0], first: parts.slice(1).join(' ') };
  return { last: parts[parts.length - 1], first: parts.slice(0, -1).join(' ') };
}

/** One sheet row for a member, following whatever columns the sheet has. */
function memberToRow(member, headers) {
  const name = splitName(member.fullName);
  const used = new Set();
  return headers.map((header) => {
    if (header === 'timestamp') {
      return `Website ${new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}`;
    }
    const field = fieldForHeader(header);
    if (!field || used.has(field)) return ''; // e.g. only the first "Laboratory Attachment"
    used.add(field);
    if (field === '_verified') return 'Yes';
    if (field === '_firstName') return name.first;
    if (field === '_lastName') return name.last;
    const value = String(member[field] ?? '').trim();
    return value.startsWith('data:') ? '' : value; // uploaded images don't fit in a cell
  });
}

/**
 * Add approved members who have no row in the sheet yet.
 * Returns how many rows were added.
 */
async function addMissingMembers(rows, mapRow) {
  const { emails, phones } = sheetIdentifiers(rows, mapRow);
  const members = await Member.find({ approvalStatus: { $ne: 'pending' } })
    .select('-profilePhoto')
    .sort({ membershipNumber: 1 });
  const missing = members.filter(
    (m) =>
      !emails.has(lower(m.email)) &&
      !(m.sheetEmail && emails.has(lower(m.sheetEmail))) &&
      !phones.has(phoneKey(m.phone))
  );
  if (!missing.length) return 0;

  await appendSheetRows((headers) => {
    const fields = headers.map(fieldForHeader);
    if (!['email', 'phone', '_verified'].every((f) => fields.includes(f))) {
      throw new Error('The sheet needs Email, Mobile Number and Verified columns.');
    }
    return missing.map((m) => memberToRow(m, headers));
  });
  await Member.bulkWrite(
    missing.map((m) => ({
      updateOne: { filter: { _id: m._id }, update: { $set: { sheetEmail: lower(m.email) } } },
    }))
  );
  return missing.length;
}

/** Remember a member deleted on the website, so the sync doesn't bring them back. */
async function rememberRemoval(member) {
  if (!process.env.GOOGLE_SHEET_ID) return;
  const emails = [...new Set([lower(member.email), lower(member.sheetEmail)].filter(Boolean))];
  await RemovedMember.create({ emails, phone: phoneKey(member.phone) });
}

/** Test for sheet entries that belong to someone deleted on the website. */
async function loadRemovals() {
  const list = await RemovedMember.find();
  const emails = new Set(list.flatMap((r) => r.emails));
  const phones = new Set(list.map((r) => r.phone).filter(Boolean));
  return {
    ids: list.map((r) => r._id),
    includes: ({ email, phone }) => emails.has(lower(email)) || phones.has(phoneKey(phone)),
  };
}

/**
 * Set "Verified" to "Removed" on the rows of deleted members, then forget
 * them. Setting a row back to "Yes" later adds that person again.
 */
async function markRemovedRows(removals, rowsToMark, mapRow) {
  if (rowsToMark.length) {
    const { emails } = sheetIdentifiers(rowsToMark, mapRow);
    await setColumnWhere(
      (header) => fieldForHeader(header) === '_verified',
      (row) => emails.has(lower(mapRow(row).email)),
      'Removed'
    );
  }
  if (removals.ids.length) await RemovedMember.deleteMany({ _id: { $in: removals.ids } });
}

/** Plain-words reason the sheet couldn't be changed. */
function describeSheetError(err) {
  if (err && (err.code === 403 || err.status === 403)) {
    return `The website is not allowed to edit the sheet. Share the sheet with ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL} as Editor, then sync again.`;
  }
  return `The sheet could not be updated: ${err.message}`;
}

module.exports = { addMissingMembers, rememberRemoval, loadRemovals, markRemovedRows, describeSheetError };
