/**
 * Member Detail Page Logic
 */
(function () {
  if (!AuthService.requireAuth()) return;
  initSidebar();

  const urlParams = new URLSearchParams(window.location.search);
  const memberId = urlParams.get('id');

  if (!memberId) {
    window.location.href = 'members.html';
    return;
  }

  let memberData = null;

  // Load member
  loadMember();

  async function loadMember() {
    try {
      const data = await AuthService.apiRequest(`/members/${memberId}`);
      memberData = data.data;
      renderMember(memberData);
    } catch (error) {
      showToast('Failed to load member: ' + error.message, 'error');
      document.getElementById('memberHeader').innerHTML = `
        <div class="empty-state">
          <h3>Member not found</h3>
          <p>${escapeHTML(error.message)}</p>
          <a href="members.html" class="btn btn-primary btn-sm">Back to members</a>
        </div>`;
    }
  }

  /**
   * Format a name for display as "Dr. Lastname Firstname".
   * If the name already starts with "Dr.", it is returned as-is.
   */
  function formatDisplayName(fullName) {
    if (!fullName) return '';
    if (fullName.toLowerCase().startsWith('dr.') || fullName.toLowerCase().startsWith('dr ')) {
      return fullName;
    }
    const parts = fullName.trim().split(/\s+/).filter(p => p.length > 0);
    if (parts.length === 1) return `Dr. ${parts[0]}`;
    const last = parts[parts.length - 1];
    const first = parts.slice(0, parts.length - 1).join(' ');
    return `Dr. ${last} ${first}`;
  }

  /**
   * Header line: designation (position in the association) and qualification.
   */
  function buildDesignationLine(m) {
    const designation = m.designation && m.designation !== 'Member' ? m.designation : '';
    return [designation, m.jobTitle, m.qualification]
      .map((v) => (v || '').trim())
      .filter(Boolean)
      .join(' • ');
  }

  // Uploaded images are stored as data URLs; older records hold Drive links
  const isImageData = (v) => /^data:image\/(jpeg|png|webp);base64,/.test(v || '');



  function renderMember(m) {
    const isPending = m.approvalStatus === 'pending';
    const badge = statusBadge(isPending ? 'pending_approval' : m.membershipStatus);

    // Header
    const displayName = formatDisplayName(m.fullName);
    const initials = m.fullName
      .split(' ')
      .filter(n => n.toLowerCase() !== 'dr.' && n.toLowerCase() !== 'dr')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    document.getElementById('memberHeader').innerHTML = `
      <div class="detail-avatar${isImageData(m.profilePhoto) ? ' has-photo' : ''}"
        ${isImageData(m.profilePhoto) ? `style="background-image: url('${m.profilePhoto}')"` : ''}>${escapeHTML(initials)}</div>
      <div class="detail-info">
        <h2>${escapeHTML(displayName)}${m.membershipNumber ? ` <span class="member-no-badge">No. ${m.membershipNumber}</span>` : ''}</h2>
        <p>${escapeHTML(buildDesignationLine(m))}</p>
        <div style="margin-top: 6px;">${badge}</div>
      </div>
      <div class="detail-actions">
        ${isPending ? `
        <button class="btn btn-primary btn-sm" id="approveBtn">Approve</button>
        <button class="btn btn-danger-quiet btn-sm" id="rejectBtn">Reject</button>
        <button class="btn btn-outline btn-sm" id="editBtn">Edit</button>` : `
        <button class="btn btn-outline btn-sm" id="editBtn">Edit</button>
        ${m.accountCreatedAt
          ? '<button class="btn btn-outline btn-sm" id="accountMailBtn" data-kind="reset">Send password reset</button>'
          : '<button class="btn btn-primary btn-sm" id="accountMailBtn" data-kind="invite">Send account invite</button>'}
        <button class="btn btn-outline btn-sm" id="sendReminderBtn">Send reminder</button>
        <button class="btn btn-danger-quiet btn-sm" id="deleteMemberBtn">Delete</button>`}
      </div>
    `;

    // Event listeners for action buttons
    document.getElementById('editBtn').addEventListener('click', toggleEdit);
    if (isPending) {
      document.getElementById('approveBtn').addEventListener('click', approveMember);
      document.getElementById('rejectBtn').addEventListener('click', rejectMember);
    } else {
      document.getElementById('sendReminderBtn').addEventListener('click', sendReminder);
      document.getElementById('accountMailBtn').addEventListener('click', sendAccountMail);
      document.getElementById('deleteMemberBtn').addEventListener('click', deleteMember);
    }

    // Details: same sections and fields as the edit form
    const daysRemaining = Math.ceil(
      (new Date(m.membershipEndDate) - new Date()) / (1000 * 60 * 60 * 24)
    );
    const isLifetime = m.membershipType === 'Lifetime Membership';
    const daysText = isLifetime
      ? 'Lifetime — never expires'
      : !m.membershipEndDate
      ? '—'
      : daysRemaining > 0
        ? `${daysRemaining} days remaining`
        : `Expired ${Math.abs(daysRemaining)} days ago`;
    const daysColor = isLifetime || daysRemaining > 30 ? 'var(--success-500)' : daysRemaining > 0 ? 'var(--warning-500)' : 'var(--danger-500)';

    document.getElementById('memberDetails').innerHTML = MemberForm.renderDetails(m, {
      'Association & Membership': [
        ['Status', badge],
        ['Days Remaining', `<span style="color: ${daysColor};">${escapeHTML(daysText)}</span>`],
        ['Source', { google_sheet: 'Google Sheet', website: 'Website sign-up' }[m.source] || 'Added by admin'],
        ['Last Reminder Sent', m.lastReminderSent ? formatDate(m.lastReminderSent) : 'Never'],
        ['Member Account', m.accountCreatedAt
          ? `Active since ${formatDate(m.accountCreatedAt)}`
          : isPending
            ? 'Invite is sent on approval'
            : m.accountInviteSentAt
              ? `Invited ${formatDate(m.accountInviteSentAt)}, not created yet`
              : 'Not invited yet'],
      ],
    });

    MemberForm.fill(document.getElementById('editFormFields'), m);
  }

  const editSection = document.getElementById('editSection');
  const editFields = document.getElementById('editFormFields');
  MemberForm.render(editFields, 'edit');

  function toggleEdit() {
    editSection.hidden = !editSection.hidden;
    if (!editSection.hidden) {
      editSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Cancel edit: hide and reset to the saved values
  document.getElementById('cancelEditBtn').addEventListener('click', () => {
    editSection.hidden = true;
    if (memberData) MemberForm.fill(editFields, memberData);
  });

  // Save edit
  document.getElementById('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { body, error, field } = MemberForm.collect(editFields);
    if (error) {
      showToast(error, 'warning');
      MemberForm.focusField(editFields, field);
      return;
    }

    const btn = document.getElementById('saveEditBtn');
    btn.disabled = true;
    try {
      await AuthService.apiRequest(`/members/${memberId}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      showToast('Member updated successfully!', 'success');
      editSection.hidden = true;
      loadMember(); // Reload data
    } catch (error) {
      showToast('Update failed: ' + error.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  async function sendReminder() {
    try {
      showToast('Sending reminder email...', 'info');
      const data = await AuthService.apiRequest(
        `/members/${memberId}/send-reminder`,
        { method: 'POST' }
      );
      showToast(data.message, 'success');
      loadMember(); // Reload to update lastReminderSent
    } catch (error) {
      showToast('Failed: ' + error.message, 'error');
    }
  }

  // Account invite (no account yet) or password reset (has an account)
  async function sendAccountMail(e) {
    const btn = e.currentTarget;
    const kind = btn.dataset.kind;
    const ok = confirm(
      kind === 'invite'
        ? `Email ${memberData.email} a link to create their member account?`
        : `Email ${memberData.email} a link to reset their password?`
    );
    if (!ok) return;
    btn.disabled = true;
    try {
      const data = await AuthService.apiRequest(`/members/${memberId}/send-${kind}`, { method: 'POST' });
      showToast(data.message, 'success');
      loadMember();
    } catch (error) {
      showToast(error.message, 'error');
      btn.disabled = false;
    }
  }

  async function approveMember() {
    if (!confirm('Approve this application? Their membership will start today.')) return;
    try {
      const data = await AuthService.apiRequest(`/members/${memberId}/approve`, {
        method: 'POST',
      });
      showToast(data.message, 'success');
      loadMember();
    } catch (error) {
      showToast('Approve failed: ' + error.message, 'error');
    }
  }

  async function rejectMember() {
    if (!confirm('Reject this application? It will be permanently deleted.')) return;
    try {
      await AuthService.apiRequest(`/members/${memberId}`, { method: 'DELETE' });
      showToast('Application rejected.', 'success');
      setTimeout(() => (window.location.href = 'members.html?status=pending_approval'), 1000);
    } catch (error) {
      showToast('Reject failed: ' + error.message, 'error');
    }
  }

  async function deleteMember() {
    if (!confirm('Are you sure you want to delete this member? This cannot be undone.')) {
      return;
    }

    try {
      await AuthService.apiRequest(`/members/${memberId}`, {
        method: 'DELETE',
      });
      showToast('Member deleted.', 'success');
      setTimeout(() => (window.location.href = 'members.html'), 1000);
    } catch (error) {
      showToast('Delete failed: ' + error.message, 'error');
    }
  }

  function escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // safe inside attributes too
  }
})();
