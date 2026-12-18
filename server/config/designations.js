/**
 * Designations: a member's position in the association, highest first.
 * This order is also the order of the public Members page:
 *   President, Vice President, Secretary & Treasurer (side by side),
 *   Executive Board, Advisory Board, then everyone else ("Member").
 *
 * "Member" is the default and is never shown on the public site.
 */
const DEFAULT_DESIGNATION = 'Member';

const DESIGNATIONS = [
  'President',
  'Vice President',
  'Secretary',
  'Treasurer',
  'Executive Board',
  'Advisory Board',
  DEFAULT_DESIGNATION,
];

/** Match a value to a designation, ignoring case and spacing; null if none. */
function matchDesignation(value) {
  const key = String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return DESIGNATIONS.find((d) => d.toLowerCase() === key) || null;
}

module.exports = { DESIGNATIONS, DEFAULT_DESIGNATION, matchDesignation };
