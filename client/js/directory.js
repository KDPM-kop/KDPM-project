/**
 * Members page (directory.html)
 * Order follows the member's designation:
 *   Office Bearers — President, then Vice President, then Secretary and
 *   Treasurer side by side — then Executive Board, Advisory Board, and
 *   everyone else under "Our Esteemed Members".
 * Within a group, members are ordered by membership number.
 */

document.addEventListener('DOMContentLoaded', () => {
  fetchMembers();
  setupShowcase();
});

const isPlaceholder = (val) =>
  !val || ['nil', 'n/a', 'na', 'none', '-', '—'].includes(String(val).toLowerCase().trim());

let allMembers = [];
let orderedMembers = [];

// Profiles are private: logged-in members get the details, visitors only
// the card fronts (the public feed doesn't contain the details at all)
const canViewProfiles = () => MemberSession.canViewProfiles();

async function fetchMembers() {
  try {
    let data;
    if (MemberSession.isLoggedIn()) {
      try {
        data = await MemberSession.request('/api/account/members');
      } catch (err) {
        if (err.status !== 401) throw err;
        data = null; // session expired: fall back below
      }
    }
    // A logged-in admin sees profiles too, with the admin login
    if (!data && MemberSession.adminToken()) {
      const res = await fetch('/api/account/members', {
        headers: { Authorization: `Bearer ${MemberSession.adminToken()}` },
      });
      if (res.ok) data = await res.json();
      else if (res.status === 401) localStorage.removeItem('kdpm_token'); // admin session ended
    }
    if (!data) {
      const res = await fetch('/api/public/members');
      data = await res.json();
    }

    if (data.success) {
      allMembers = data.data;
      renderDirectory(allMembers);
    } else {
      showError('Failed to load members.');
    }
  } catch (error) {
    showError('Error connecting to the server.');
    console.error(error);
  }
}

const isLifetime = (m) => (m.membershipType || '').toLowerCase().includes('life');

const OFFICE_BEARERS = ['President', 'Vice President', 'Secretary', 'Treasurer'];

// "Member" is the default designation and is never shown publicly
const shownDesignation = (m) =>
  m.designation && m.designation !== 'Member' ? m.designation : '';

const byNumberThenName = (a, b) =>
  (a.membershipNumber || Infinity) - (b.membershipNumber || Infinity) ||
  (a.fullName || '').localeCompare(b.fullName || '');

/**
 * Sections in page order. Office bearers are split into rows so the
 * president sits alone at the top and secretary/treasurer share a row.
 * Empty rows and sections are dropped.
 */
function buildSections(members) {
  const sorted = [...members].sort(byNumberThenName);
  const withDesignation = (...names) => sorted.filter((m) => names.includes(m.designation));
  const known = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Executive Board', 'Advisory Board'];

  const sections = [
    {
      title: 'Office Bearers',
      kind: 'office',
      rows: [
        withDesignation('President'),
        withDesignation('Vice President'),
        // secretary first, then treasurer, side by side
        [...withDesignation('Secretary'), ...withDesignation('Treasurer')],
      ].filter((row) => row.length),
    },
    { title: 'Executive Board', rows: [withDesignation('Executive Board')] },
    { title: 'Advisory Board', rows: [withDesignation('Advisory Board')] },
    { title: 'Our Esteemed Members', rows: [sorted.filter((m) => !known.includes(m.designation))] },
  ];

  return sections
    .map((s) => ({ ...s, rows: s.rows.filter((row) => row.length) }))
    .filter((s) => s.rows.length)
    .map((s) => ({ ...s, members: s.rows.flat() }));
}

function renderDirectory(members) {
  const container = document.getElementById('directorySections');
  container.removeAttribute('aria-busy');

  const sections = buildSections(members);
  if (!sections.length) {
    container.innerHTML = '<div class="members-grid"><p class="empty-state">No members to show yet.</p></div>';
    return;
  }

  container.innerHTML = sections
    .map((section, i) => {
      const title = `
      <h3 class="section-title${i ? ' mt-4' : ''}">
        ${escapeHTML(section.title)} <span class="section-count">${section.members.length}</span>
      </h3>`;
      if (section.kind === 'office') {
        return (
          title +
          section.rows
            .map(
              (row, r) => `
      <div class="office-row${r === 0 && row[0].designation === 'President' ? ' is-president' : ''}">
        ${row.map((m) => createMemberCard(m)).join('')}
      </div>`
            )
            .join('')
        );
      }
      return (
        title +
        `
      <div class="members-grid">
        ${section.members.map((m) => createMemberCard(m)).join('')}
      </div>`
      );
    })
    .join('');

  // Display order drives the profile's prev/next arrows
  orderedMembers = sections.flatMap((s) => s.members);

  container.querySelectorAll('.member-card').forEach((card) => {
    const open = () =>
      canViewProfiles() ? openShowcase(card.dataset.id, card) : openLoginPrompt(card);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
    attachTilt(card);
  });
}

/**
 * Format a name for display as "Dr. Lastname Firstname".
 * If the name already starts with "Dr.", it is returned as-is.
 */
function formatDisplayName(fullName) {
  if (!fullName) return '';
  // Already formatted
  if (fullName.toLowerCase().startsWith('dr.') || fullName.toLowerCase().startsWith('dr ')) {
    return fullName;
  }
  const parts = fullName.trim().split(/\s+/).filter(p => p.length > 0);
  if (parts.length === 1) return `Dr. ${parts[0]}`;
  const last = parts[parts.length - 1];
  const first = parts.slice(0, parts.length - 1).join(' ');
  return `Dr. ${last} ${first}`;
}

function createMemberCard(member) {
  const displayName = formatDisplayName(member.fullName);
  const initials = getInitials(member.fullName);
  // Only office bearers get their designation on the card; board members
  // are already grouped under their board's heading, so the card shows just
  // their custom role (if any). The full profile still shows the board.
  const designation = OFFICE_BEARERS.includes(member.designation) ? member.designation : '';
  const qualification = member.qualification || '';
  const custom = titleLine(member);

  // Tall portrait card: photo (or initials) fills the card, details sit on a
  // dark band at the bottom, a light frame peeks out behind the cut corner
  return `
    <div class="member-card${hasPhoto(member) ? ' has-photo' : ''}" data-id="${escapeHTML(member._id)}" tabindex="0" role="button" aria-label="View profile of ${escapeHTML(displayName)}">
      <span class="card-frame" aria-hidden="true"></span>
      <div class="card-body">
        <div class="card-face">
          <div class="card-portrait" aria-hidden="true">
            ${hasPhoto(member)
              ? `<img class="card-photo" src="${member.profilePhoto}" alt="">`
              : `<div class="card-monogram"><span>${escapeHTML(initials)}</span></div>`}
          </div>
          <span class="card-glare" aria-hidden="true"></span>
          <div class="card-info">
            <div class="card-name-row">
              <h3 class="member-name">${escapeHTML(displayName)}</h3>
              ${member.membershipNumber ? `<span class="member-no-chip" title="Membership No">${escapeHTML(member.membershipNumber)}</span>` : ''}
            </div>
            ${designation || custom ? `
            <div class="card-tags">
              ${designation ? `<span class="member-designation">${escapeHTML(designation)}</span>` : ''}
              ${custom ? `<span class="member-title-line">${escapeHTML(custom)}</span>` : ''}
            </div>` : ''}
            ${qualification ? `<p class="member-qualification">${escapeHTML(qualification)}</p>` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

// Free-text custom role, shown under the designation
function titleLine(member) {
  return member.customRole || '';
}

// Uploaded profile photo (data URL) if present, otherwise initials
function hasPhoto(member) {
  return /^data:image\/(jpeg|png|webp);base64,/.test(member.profilePhoto || '');
}


function getInitials(name) {
  if (!name) return '?';
  const parts = name.split(' ').filter(p => p.length > 0 && p.toLowerCase() !== 'dr' && p.toLowerCase() !== 'dr.');
  if (parts.length === 0) return name.charAt(0).toUpperCase();
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}


// ---------- Visitors: "log in to view profiles" ----------

let promptReturnFocus = null;

function openLoginPrompt(fromCard) {
  const prompt = document.getElementById('loginPrompt');
  promptReturnFocus = fromCard || null;
  prompt.classList.add('open');
  prompt.setAttribute('aria-hidden', 'false');
  setTimeout(() => prompt.querySelector('.btn-brand').focus({ preventScroll: true }), 50);
}

function closeLoginPrompt() {
  const prompt = document.getElementById('loginPrompt');
  prompt.classList.remove('open');
  prompt.setAttribute('aria-hidden', 'true');
  if (promptReturnFocus) promptReturnFocus.focus({ preventScroll: true });
}

document.addEventListener('DOMContentLoaded', () => {
  const note = document.getElementById('directoryNote');
  if (note && !canViewProfiles()) {
    note.innerHTML = 'Members can <a href="account.html">log in</a> to view full profiles.';
  }

  const prompt = document.getElementById('loginPrompt');
  if (!prompt) return;
  prompt.addEventListener('click', (e) => {
    if (e.target === prompt || e.target.closest('[data-close-prompt]')) closeLoginPrompt();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && prompt.classList.contains('open')) closeLoginPrompt();
  });
  // Become a Member opens the join panel
  prompt.querySelector('[data-open-join]')?.addEventListener('click', closeLoginPrompt);
});

// ---------- Card hover: 3D tilt that follows the pointer ----------

const canTilt =
  window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function attachTilt(card) {
  if (!canTilt) return;
  let frame = null;

  card.addEventListener('pointermove', (e) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width; // 0..1
      const y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
      card.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
      card.style.setProperty('--gx', `${x * 100}%`);
      card.style.setProperty('--gy', `${y * 100}%`);
      card.style.setProperty('--mx', (x - 0.5).toFixed(3));
      card.style.setProperty('--my', (y - 0.5).toFixed(3));
      card.classList.add('is-tilting');
    });
  });

  card.addEventListener('pointerleave', () => {
    if (frame) cancelAnimationFrame(frame);
    frame = null;
    card.classList.remove('is-tilting');
    card.style.removeProperty('--rx');
    card.style.removeProperty('--ry');
    card.style.removeProperty('--mx');
    card.style.removeProperty('--my');
  });
}

// ---------- Profile showcase: portrait left, details right ----------

const showcase = document.getElementById('memberShowcase');
let showcaseIndex = -1;
let returnFocusTo = null;


function setupShowcase() {
  document.getElementById('showcaseClose').addEventListener('click', closeShowcase);
  document.getElementById('showcasePrev').addEventListener('click', () => stepShowcase(-1));
  document.getElementById('showcaseNext').addEventListener('click', () => stepShowcase(1));

  // click on the empty area around the stage closes it
  showcase.addEventListener('click', (e) => {
    if (e.target === showcase) closeShowcase();
  });

  document.addEventListener('keydown', (e) => {
    if (!showcase.classList.contains('open')) return;
    if (e.key === 'Escape') closeShowcase();
    else if (e.key === 'ArrowLeft') stepShowcase(-1);
    else if (e.key === 'ArrowRight') stepShowcase(1);
    else if (e.key === 'Tab') trapFocus(e);
  });

  // Portrait drifts slightly with the pointer
  const visual = document.getElementById('showcaseVisual');
  if (canTilt) {
    visual.addEventListener('pointermove', (e) => {
      const r = visual.getBoundingClientRect();
      visual.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      visual.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    visual.addEventListener('pointerleave', () => {
      visual.style.setProperty('--px', 0);
      visual.style.setProperty('--py', 0);
    });
  }
}

function trapFocus(e) {
  const focusable = [...showcase.querySelectorAll('button:not([disabled])')];
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function openShowcase(id, fromCard) {
  showcaseIndex = orderedMembers.findIndex((m) => m._id === id);
  if (showcaseIndex < 0) return;
  returnFocusTo = fromCard || null;

  fillShowcase(orderedMembers[showcaseIndex]);
  showcase.setAttribute('aria-hidden', 'false');
  showcase.classList.add('open');
  document.body.style.overflow = 'hidden';
  replayAnimation();
  setTimeout(() => document.getElementById('showcaseClose').focus({ preventScroll: true }), 50);
}

function closeShowcase() {
  showcase.classList.remove('open');
  showcase.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (returnFocusTo) returnFocusTo.focus({ preventScroll: true });
}

function stepShowcase(delta) {
  if (orderedMembers.length < 2) return;
  showcaseIndex = (showcaseIndex + delta + orderedMembers.length) % orderedMembers.length;
  const member = orderedMembers[showcaseIndex];
  fillShowcase(member);
  replayAnimation(delta);
  // keep focus on the card of whoever is shown, for when the profile closes
  returnFocusTo = document.querySelector(`.member-card[data-id="${CSS.escape(member._id)}"]`);
}

// Restart the entrance animation (used when opening and when flipping)
function replayAnimation(direction = 0) {
  const stage = document.getElementById('showcaseStage');
  stage.classList.remove('animate', 'from-left', 'from-right');
  void stage.offsetWidth; // reflow so the animation runs again
  if (direction < 0) stage.classList.add('from-left');
  if (direction > 0) stage.classList.add('from-right');
  stage.classList.add('animate');
  document.getElementById('showcaseInfo').parentElement.scrollTop = 0;
}

function fillShowcase(m) {
  const displayName = formatDisplayName(m.fullName);
  const initials = getInitials(m.fullName);

  // Portrait: uploaded photo, otherwise a large monogram
  document.getElementById('showcasePortrait').innerHTML = hasPhoto(m)
    ? `<img src="${m.profilePhoto}" alt="Photo of ${escapeHTML(displayName)}">`
    : `<div class="showcase-monogram" aria-hidden="true"><span>${escapeHTML(initials)}</span></div>`;
  document.getElementById('showcaseWatermark').textContent = initials;

  document.getElementById('showcaseCustomRole').textContent = m.customRole || '';
  document.getElementById('showcaseType').textContent =
    (m.membershipType || '').toLowerCase().includes('life') ? 'Lifetime Member' : 'Member';

  document.getElementById('showcaseName').textContent = displayName;
  document.getElementById('showcaseRole').textContent = shownDesignation(m);

  const facts = [
    ['Membership No', m.membershipNumber],
    ['Qualification', m.qualification],
    ['Position at Workplace', m.jobTitle],
    ['Primary Association', m.primaryAssociation],
    ['Specialization', m.specialization],
    ['MMC No', m.mmcNumber],
    ['Location', m.address],
    ['Lab Attachments', m.labAttachments],
    ['Gender', m.gender],
  ].filter(([, v]) => !isPlaceholder(v));

  document.getElementById('showcaseFacts').innerHTML = facts
    .map(([label, value]) => `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`)
    .join('');

  for (const [block, text, value] of [
    ['showcaseInterestsBlock', 'showcaseInterests', m.specialInterests],
    ['showcaseHobbiesBlock', 'showcaseHobbies', m.hobbies],
    ['showcaseNotesBlock', 'showcaseNotes', m.notes],
  ]) {
    const show = !isPlaceholder(value);
    document.getElementById(block).hidden = !show;
    document.getElementById(text).textContent = show ? value : '';
  }

  const many = orderedMembers.length > 1;
  document.getElementById('showcasePrev').disabled = !many;
  document.getElementById('showcaseNext').disabled = !many;
  document.getElementById('showcaseCounter').textContent = `${showcaseIndex + 1} / ${orderedMembers.length}`;
}

function showError(msg) {
  const container = document.getElementById('directorySections');
  container.removeAttribute('aria-busy');
  container.innerHTML = `<div class="members-grid"><p class="error-msg">${escapeHTML(msg)}</p></div>`;
}
