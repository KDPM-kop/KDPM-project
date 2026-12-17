/**
 * Members page (directory.html)
 * Members are grouped by rank, highest priority first (order comes from the
 * server's config/ranks.js). Members without a rank are listed after the
 * ranked groups, split into Lifetime and Temporary members.
 */

document.addEventListener('DOMContentLoaded', () => {
  fetchMembers();
  setupShowcase();
});

let allMembers = [];
let orderedMembers = [];

async function fetchMembers() {
  try {
    const res = await fetch('/api/public/members');
    const data = await res.json();

    if (data.success) {
      allMembers = data.data;
      renderDirectory(allMembers, data.ranks || []);
    } else {
      showError('Failed to load members.');
    }
  } catch (error) {
    showError('Error connecting to the server.');
    console.error(error);
  }
}

const isLifetime = (m) => (m.membershipType || '').toLowerCase().includes('life');

/**
 * Build the list of sections: one per rank (in priority order), then the
 * unranked members split by membership type. Empty sections are skipped.
 */
function buildSections(members, ranks) {
  const sections = ranks.map((rank) => ({
    title: rank,
    members: members.filter((m) => m.rank === rank),
  }));

  // Members with no rank, or a rank no longer in the list
  const unranked = members.filter((m) => !m.rank || !ranks.includes(m.rank));
  sections.push(
    { title: 'Lifetime Members', members: unranked.filter(isLifetime) },
    { title: 'Temporary Members', members: unranked.filter((m) => !isLifetime(m)) }
  );

  return sections.filter((s) => s.members.length);
}

function renderDirectory(members, ranks) {
  const container = document.getElementById('directorySections');
  container.removeAttribute('aria-busy');

  const sections = buildSections(members, ranks);
  if (!sections.length) {
    container.innerHTML = '<div class="members-grid"><p class="empty-state">No members to show yet.</p></div>';
    return;
  }

  container.innerHTML = sections
    .map(
      (section, i) => `
      <h3 class="section-title${i ? ' mt-4' : ''}">
        ${escapeHTML(section.title)} <span class="section-count">${section.members.length}</span>
      </h3>
      <div class="members-grid">
        ${section.members.map((m) => createMemberCard(m)).join('')}
      </div>`
    )
    .join('');

  // Display order (rank groups first) drives the profile's prev/next arrows
  orderedMembers = sections.flatMap((s) => s.members);

  container.querySelectorAll('.member-card').forEach((card) => {
    const open = () => openShowcase(card.dataset.id, card);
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
  const designation = member.designation || '';
  const primaryAssociation = member.primaryAssociation || '';
  const qualification = member.qualification || '';

  // Build "Designation At Primary Association" subtitle
  let subtitle = '';
  if (designation && primaryAssociation) {
    subtitle = `${designation} At ${primaryAssociation}`;
  } else if (designation) {
    subtitle = designation;
  } else if (primaryAssociation) {
    subtitle = primaryAssociation;
  } else {
    subtitle = 'Member';
  }

  return `
    <div class="member-card" data-id="${escapeHTML(member._id)}" tabindex="0" role="button" aria-label="View profile of ${escapeHTML(displayName)}">
      <span class="card-glare" aria-hidden="true"></span>
      <div class="member-card-bg"></div>
      ${member.membershipNumber ? `<span class="member-no-chip">No. ${escapeHTML(member.membershipNumber)}</span>` : ''}
      <div class="member-card-content">
        <div class="member-avatar-wrapper">
          <div class="member-avatar">${avatarContent(member, initials)}</div>
        </div>
        <div class="member-text-group">
          <h3 class="member-name">${escapeHTML(displayName)}</h3>
          ${titleLine(member) ? `<p class="member-title-line">${escapeHTML(titleLine(member))}</p>` : ''}
          <p class="member-role">${escapeHTML(subtitle)}</p>
          ${qualification ? `<p class="member-qualification">${escapeHTML(qualification)}</p>` : '<p class="member-qualification is-empty">&nbsp;</p>'}
        </div>
      </div>
      <div class="member-card-overlay">
        <span>View Profile</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
      </div>
    </div>
  `;
}

// Custom role, else the role when it's more than plain "Member"
function titleLine(member) {
  if (member.customRole) return member.customRole;
  if (member.role && member.role !== 'Member') return member.role;
  return '';
}

// Uploaded profile photo (data URL) if present, otherwise initials
function hasPhoto(member) {
  return /^data:image\/(jpeg|png|webp);base64,/.test(member.profilePhoto || '');
}

function avatarContent(member, initials) {
  return hasPhoto(member)
    ? `<img class="member-photo" src="${member.profilePhoto}" alt="">`
    : escapeHTML(initials);
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.split(' ').filter(p => p.length > 0 && p.toLowerCase() !== 'dr' && p.toLowerCase() !== 'dr.');
  if (parts.length === 0) return name.charAt(0).toUpperCase();
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}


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
      card.classList.add('is-tilting');
    });
  });

  card.addEventListener('pointerleave', () => {
    if (frame) cancelAnimationFrame(frame);
    frame = null;
    card.classList.remove('is-tilting');
    card.style.removeProperty('--rx');
    card.style.removeProperty('--ry');
  });
}

// ---------- Profile showcase: portrait left, details right ----------

const showcase = document.getElementById('memberShowcase');
let showcaseIndex = -1;
let returnFocusTo = null;

const isPlaceholder = (val) =>
  !val || ['nil', 'n/a', 'na', 'none', '-', '—'].includes(String(val).toLowerCase().trim());

function roleLine(m) {
  const d = (m.designation || '').trim();
  const p = (m.primaryAssociation || '').trim();
  if (d && p) return `${d} at ${p}`;
  return d || p || 'Member';
}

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

  const rank = document.getElementById('showcaseRank');
  rank.textContent = m.rank || '';
  const role = document.getElementById('showcaseRoleTag');
  role.textContent = m.role && m.role !== 'Member' && m.role !== m.rank ? m.role : '';
  document.getElementById('showcaseCustomRole').textContent = m.customRole || '';
  document.getElementById('showcaseType').textContent =
    (m.membershipType || '').toLowerCase().includes('life') ? 'Lifetime Member' : 'Member';

  document.getElementById('showcaseName').textContent = displayName;
  document.getElementById('showcaseRole').textContent = roleLine(m);

  const facts = [
    ['Membership No', m.membershipNumber],
    ['Qualification', m.qualification],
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
