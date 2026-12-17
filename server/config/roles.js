/**
 * Member roles the admin (president) can assign.
 *
 * Every member starts as "Member". Add the other roles here and restart the
 * server; they then appear in the Role dropdown on the admin member page.
 * For anything one-off, use the member's free-text "Custom Role" instead.
 *
 * This is separate from ranks (config/ranks.js), which only decide the
 * grouping order on the public Members page.
 */
const DEFAULT_ROLE = 'Member';

const ROLES = [DEFAULT_ROLE];

module.exports = { ROLES, DEFAULT_ROLE };
