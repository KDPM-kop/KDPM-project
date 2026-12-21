const Member = require('../models/Member');
const { DESIGNATIONS, DEFAULT_DESIGNATION } = require('../config/designations');

// Editable text fields and their maximum lengths (admin form)
const TEXT_FIELDS = {
  fullName: 200,
  email: 200,
  phone: 20,
  gender: 20,
  dob: 30,
  address: 500,
  qualification: 200,
  specialization: 200,
  mmcNumber: 50,
  jobTitle: 200,
  primaryAssociation: 300,
  labAttachments: 500,
  customRole: 100,
  specialInterests: 1000,
  hobbies: 1000,
  notes: 2000,
};
const GENDERS = ['Male', 'Female', 'Other'];
const { OFFERED_MEMBERSHIP_TYPES, LEGACY_TEMPORARY } = require('../config/membership');
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 1.5 * 1024 * 1024;

/** Fields a member may change on their own profile (everything else is admin-only). */
const MEMBER_EDITABLE = [
  'phone',
  'gender',
  'dob',
  'address',
  'qualification',
  'specialization',
  'mmcNumber',
  'jobTitle',
  'primaryAssociation',
  'labAttachments',
  'specialInterests',
  'hobbies',
  'notes',
  'profilePhoto',
];

/**
 * Read and check member fields. The admin's Add and Edit and the member's
 * own My Profile all use this function, so they accept the same fields
 * with the same checks (`allowed` limits which fields a member may change).
 * Returns { data } with the fields to save, or { status, error }.
 */
async function readMemberInput(body, existing = null, { allowed = null } = {}) {
  // Members editing their own profile may only change some fields
  if (allowed) {
    body = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
  }
  const data = {};
  const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

  for (const [field, max] of Object.entries(TEXT_FIELDS)) {
    if (body[field] === undefined) continue;
    const value = str(body[field]);
    if (value.length > max) {
      return { status: 400, error: `${field} is too long (max ${max} characters).` };
    }
    data[field] = value;
  }

  // required on add, and can't be blanked on edit
  for (const [field, label] of [['fullName', 'Full name'], ['email', 'Email'], ['phone', 'Phone']]) {
    if ((existing ? data[field] === '' : !data[field])) {
      return { status: 400, error: `${label} is required.` };
    }
  }
  if (data.email) {
    data.email = data.email.toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(data.email)) return { status: 400, error: 'Please enter a valid email.' };
  }

  if (data.gender && !GENDERS.includes(data.gender) && data.gender !== existing?.gender) {
    return { status: 400, error: `Gender must be one of: ${GENDERS.join(', ')}.` };
  }

  if (body.designation !== undefined) {
    data.designation = str(body.designation) || DEFAULT_DESIGNATION;
    if (!DESIGNATIONS.includes(data.designation)) {
      return { status: 400, error: `Designation must be one of: ${DESIGNATIONS.join(', ')}.` };
    }
  }

  if (body.membershipType !== undefined) {
    // Only Lifetime is offered now; a member already on the old Temporary
    // type may keep it until the admin moves them to Lifetime.
    const keepsLegacy =
      body.membershipType === LEGACY_TEMPORARY && existing && existing.membershipType === LEGACY_TEMPORARY;
    if (!OFFERED_MEMBERSHIP_TYPES.includes(body.membershipType) && !keepsLegacy) {
      return { status: 400, error: `Membership type must be: ${OFFERED_MEMBERSHIP_TYPES.join(', ')}.` };
    }
    data.membershipType = body.membershipType;
  }

  for (const field of ['membershipStartDate', 'membershipEndDate']) {
    if (body[field] === undefined || body[field] === '') continue;
    const d = new Date(body[field]);
    if (Number.isNaN(d.getTime())) return { status: 400, error: `Invalid ${field}.` };
    data[field] = d;
  }

  // Membership number: blank = automatic (add) / unchanged (edit)
  if (body.membershipNumber !== undefined && body.membershipNumber !== '' && body.membershipNumber !== null) {
    const n = Number(body.membershipNumber);
    if (!Number.isInteger(n) || n < 1) {
      return { status: 400, error: 'Membership number must be a whole number of 1 or more.' };
    }
    if (!existing || n !== existing.membershipNumber) {
      const holder = await Member.findOne({ membershipNumber: n }).select('fullName').lean();
      if (holder) {
        return { status: 409, error: `Membership number ${n} already belongs to ${holder.fullName}.` };
      }
    }
    data.membershipNumber = n;
  }

  // Payment screenshot: a link replaces the current one; anything else is ignored
  if (body.paymentScreenshot !== undefined) {
    const link = str(body.paymentScreenshot);
    if (/^https?:\/\//i.test(link) && link.length <= 2000) data.paymentScreenshot = link;
  }

  // Profile photo: resized image from the form, or '' to remove
  if (body.profilePhoto !== undefined) {
    if (body.profilePhoto === '') {
      data.profilePhoto = '';
    } else if (typeof body.profilePhoto !== 'string' || !IMAGE_DATA_URL.test(body.profilePhoto)) {
      return { status: 400, error: 'Profile photo must be a JPG, PNG or WebP image.' };
    } else if (body.profilePhoto.length > MAX_IMAGE_CHARS) {
      return { status: 400, error: 'Profile photo is too large.' };
    } else {
      data.profilePhoto = body.profilePhoto;
    }
  }

  return { data };
}

module.exports = { readMemberInput, MEMBER_EDITABLE, GENDERS };
