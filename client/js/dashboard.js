/**
 * Dashboard Page Logic
 */
(function () {
  // Require auth
  if (!AuthService.requireAuth()) return;
  initSidebar();

  // Load dashboard data
  loadStats();
  renderBearers();

  async function loadStats() {
    try {
      const data = await AuthService.apiRequest('/members/stats');
      const stats = data.data;

      renderSummary(stats);

      // Render recent members
      renderRecentMembers(stats.recentMembers);
    } catch (error) {
      showToast('Failed to load dashboard data: ' + error.message, 'error');
    }
  }

  /** The state of the membership in words, then only what needs attention. */
  function renderSummary({ total, active, expired, pendingRenewal, pendingApproval }) {
    const members = (n) => `${n.toLocaleString()} member${n === 1 ? '' : 's'}`;
    let text;
    if (!total) text = 'No members yet.';
    else if (active === total) text = `${members(total)}, ${total === 1 ? 'active' : 'all active'}.`;
    else {
      const parts = [`${active} active`];
      if (pendingRenewal) parts.push(`${pendingRenewal} due for renewal`);
      if (expired) parts.push(`${expired} expired`);
      text = `${members(total)}: ${parts.join(', ')}.`;
    }

    const items = [
      [pendingApproval, (n) => `${n} application${n === 1 ? '' : 's'} waiting for approval`, 'pending_approval', 'Review'],
      [pendingRenewal, (n) => `${members(n)} due for renewal`, 'pending_renewal', 'See who'],
      [expired, (n) => `${members(n)} expired`, 'expired', 'See who'],
    ].filter(([n]) => n > 0);

    document.getElementById('summary').textContent = items.length ? text : `${text} Nothing needs your attention.`;
    document.getElementById('attention').innerHTML = items
      .map(
        ([n, label, status, action]) =>
          `<li><span>${label(n)}</span><a class="btn btn-outline btn-sm" href="members.html?status=${status}">${action}</a></li>`
      )
      .join('');
  }

  /**
   * Format a name for display as "Dr. Lastname Firstname".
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

  function renderRecentMembers(members) {
    const tbody = document.getElementById('recentMembersTable');
    if (!members || members.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4">
            <div class="empty-state">
              <h3>No members yet</h3>
              <p>Add the first one, or sync the Google Sheet.</p>
              <a href="members.html?action=add" class="btn btn-primary btn-sm">Add member</a>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = members
      .map(
        (m) => `
      <tr class="clickable-row" onclick="window.location.href='member-detail.html?id=${m._id}'">
        <td>
          <div class="member-cell">${avatar(m._id, formatDisplayName(m.fullName))}
          <div class="member-info-cell">
            <span class="member-name">${escapeHTML(formatDisplayName(m.fullName))}</span>
            <span class="member-email">${escapeHTML(m.email)}</span>
          </div>
          </div>
        </td>
        <td>${escapeHTML(m.specialization || '—')}</td>
        <td>${statusBadge(m.membershipStatus)}</td>
        <td class="cell-quiet">${formatDate(m.createdAt)}</td>
      </tr>
    `
      )
      .join('');
    showPhotos(tbody);
  }

  /** The four office posts, including any nobody holds yet. */
  async function renderBearers() {
    const box = document.getElementById('bearers');
    try {
      const members = await loadPublicMembers();
      box.innerHTML = ['President', 'Vice President', 'Secretary', 'Treasurer']
        .flatMap((post) => {
          const holders = members.filter((m) => m.designation === post);
          if (!holders.length) {
            return `<div class="bearer vacant"><span class="avatar" aria-hidden="true"></span><div><strong>Not set</strong><span>${post}</span></div></div>`;
          }
          return holders.map((m) => {
            const name = formatDisplayName(m.fullName);
            return `<a class="bearer" href="member-detail.html?id=${escapeHTML(m._id)}">${avatar(m._id, name)}<div><strong>${escapeHTML(name)}</strong><span>${post}</span></div></a>`;
          });
        })
        .join('');
      showPhotos(box);
    } catch (error) {
      box.textContent = 'Office bearers could not be loaded. Refresh the page to try again.';
    }
  }

  function escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // safe inside attributes too
  }
})();
