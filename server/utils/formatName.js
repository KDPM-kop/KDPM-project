/**
 * Format name as "Dr. Lastname Firstname"
 * Handles:
 *  - Separate first/last name fields
 *  - Full name crammed into the "First Name" field (common in the form)
 *  - Names that already start with "Dr." or "Dr"
 */
function formatDoctorName(memberData) {
  let firstName = (memberData._firstName || '').trim();
  let lastName = (memberData._lastName || '').trim();

  // If we have BOTH first and last name fields filled in
  if (firstName && lastName) {
    // Strip existing Dr. prefix from either
    firstName = firstName.replace(/^dr\.?\s*/i, '').trim();
    lastName = lastName.replace(/^dr\.?\s*/i, '').trim();
    return `Dr. ${lastName} ${firstName}`;
  }

  // Otherwise, treat whichever name field we have as a full name
  let nameToProcess = firstName || lastName || memberData.fullName || '';
  if (!nameToProcess) return '';

  // Strip any existing "Dr." / "Dr " prefix to avoid duplication
  nameToProcess = nameToProcess.replace(/^dr\.?\s*/i, '').trim();

  const parts = nameToProcess.split(/\s+/).filter(p => p.length > 0);

  if (parts.length === 0) return '';
  if (parts.length === 1) return `Dr. ${parts[0]}`;

  // Last word → surname, everything else → first/middle names
  const last = parts[parts.length - 1];
  const first = parts.slice(0, parts.length - 1).join(' ');
  return `Dr. ${last} ${first}`;
}

module.exports = { formatDoctorName };
