/**
 * Column mapping — maps Google Sheet headers to Member model fields
 * Uses exact match (after lowercasing + trimming)
 */
const COLUMN_MAP = {
  'full name': 'fullName',
  'name': 'fullName',
  'first name': '_firstName',
  'firstname': '_firstName',
  'last name': '_lastName',
  'lastname': '_lastName',
  'surname': '_lastName',
  'email': 'email',
  'email address': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'mobile': 'phone',
  'mobile number': 'phone',
  'qualification': 'qualification',
  'specialization': 'specialization',
  'specialty': 'specialization',
  'address': 'address',
  'membership': 'membershipType',
  'hobbies': 'hobbies',
  'profile pic': 'profilePicLink',
  // The form's "designation" is the job title at their workplace; the
  // association designation is set by the admin, never from the sheet
  'designation': 'jobTitle',
  'designation at primary association': 'jobTitle',
  'primary association': 'primaryAssociation',
  'primary association (gov/private, institution/lab)': 'primaryAssociation',
  'mmc no': 'mmcNumber',
  'laboratory attachments': 'labAttachments',
  'dob': 'dob',
  'sex': 'gender',
  'screenshot of payment': 'paymentScreenshot',
  'verified': '_verified',
};

/**
 * Member field a sheet column holds, or undefined. `header` is lowercase.
 * Some headers vary, e.g. "Designation (Gov/Pvt)", "Laboratory Attachment-1".
 */
function fieldForHeader(header) {
  if (COLUMN_MAP[header]) return COLUMN_MAP[header];
  if (header.startsWith('primary association')) return 'primaryAssociation';
  if (header.startsWith('designation')) return 'jobTitle';
  if (header.startsWith('special interest')) return 'specialInterests';
  if (header.startsWith('laboratory attachment')) return 'labAttachments';
  return undefined;
}

module.exports = { fieldForHeader };
