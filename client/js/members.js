/**
 * Members List Page Logic
 */
(function () {
  if (!AuthService.requireAuth()) return;
  initSidebar();

  // State
  let currentPage = 1;
  let currentSearch = '';
  let currentStatus = 'all';
  let currentDesignation = '';
  let currentSort = 'createdAt';
  let currentSortOrder = 'desc';
  let editingMemberId = null;
  let deletingMemberId = null;

  // Check URL params
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('status')) {
    currentStatus = urlParams.get('status');
    document.getElementById('statusFilter').value = currentStatus;
  }
  if (urlParams.get('action') === 'add') {
    setTimeout(() => openAddModal(), 300);
  }

  // Load initial data
  loadMembers();

  // ---- Event Listeners ----

  // Search with debounce
  let searchTimeout;
  document.getElementById('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      currentSearch = e.target.value.trim();
      currentPage = 1;
      loadMembers();
    }, 400);
  });

  // Status filter
  // Designation filter (same list as the member form)
  const designationFilter = document.getElementById('designationFilter');
  designationFilter.insertAdjacentHTML(
    'beforeend',
    DESIGNATIONS.map((d) => `<option value="${d}">${d === 'Member' ? 'Members (no designation)' : d}</option>`).join('')
  );
  designationFilter.addEventListener('change', (e) => {
    currentDesignation = e.target.value;
    currentPage = 1;
    loadMembers();
  });

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value;
    currentPage = 1;
    loadMembers();
  });

  // Sort by column click
  document.querySelectorAll('[data-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const field = th.dataset.sort;
      if (currentSort === field) {
        currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
      } else {
        currentSort = field;
        currentSortOrder = 'asc';
      }
      loadMembers();
    });
  });

  // Add member button
  document.getElementById('addMemberBtn').addEventListener('click', openAddModal);

  // Modal close
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalCancel').addEventListener('click', closeModal);
  document.getElementById('memberModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  // Modal save
  document.getElementById('modalSave').addEventListener('click', saveMember);

  // Delete modal
  document.getElementById('deleteModalClose').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteCancelBtn').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteConfirmBtn').addEventListener('click', confirmDelete);
  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeDeleteModal();
  });

  // ---- Functions ----

  async function loadMembers() {
    const tbody = document.getElementById('membersTableBody');
    tbody.innerHTML = '<tr><td colspan="7"><div class="spinner"></div></td></tr>';
    document.querySelectorAll('[data-sort]').forEach((th) => {
      if (th.dataset.sort !== currentSort) th.removeAttribute('aria-sort');
      else th.setAttribute('aria-sort', currentSortOrder === 'asc' ? 'ascending' : 'descending');
    });

    try {
      const params = new URLSearchParams({
        page: currentPage,
        limit: 20,
        sortBy: currentSort,
        sortOrder: currentSortOrder,
      });

      if (currentSearch) params.set('search', currentSearch);
      if (currentStatus !== 'all') params.set('status', currentStatus);
      if (currentDesignation) params.set('designation', currentDesignation);

      const data = await AuthService.apiRequest(`/members?${params}`);
      renderMembers(data.data.members);
      renderPagination(data.data.pagination);
    } catch (error) {
      tbody.innerHTML = `
        <tr><td colspan="7">
          <div class="empty-state">
            <h3>Failed to load members</h3>
            <p>${escapeHTML(error.message)}</p>
            <button class="btn btn-primary btn-sm" onclick="location.reload()">Try again</button>
          </div>
        </td></tr>`;
    }
  }

  // Whole row opens the member's page (like the dashboard); the action
  // buttons inside handle their own clicks
  const tableBody = document.getElementById('membersTableBody');
  function openMember(row, newTab) {
    const url = `member-detail.html?id=${encodeURIComponent(row.dataset.id)}`;
    if (newTab) window.open(url, '_blank');
    else window.location.href = url;
  }
  tableBody.addEventListener('click', (e) => {
    const row = e.target.closest('tr.clickable-row');
    if (!row) return;
    const btn = e.target.closest('[data-action]');
    if (btn) {
      e.stopPropagation();
      const { id, name } = row.dataset;
      if (btn.dataset.action === 'edit') openEditModal(id);
      if (btn.dataset.action === 'approve') approve(id);
      if (btn.dataset.action === 'remind') sendReminder(id);
      if (btn.dataset.action === 'delete') openDeleteModal(id, name);
      return;
    }
    openMember(row, e.ctrlKey || e.metaKey);
  });
  tableBody.addEventListener('auxclick', (e) => {
    const row = e.target.closest('tr.clickable-row');
    if (row && e.button === 1 && !e.target.closest('[data-action]')) openMember(row, true);
  });
  tableBody.addEventListener('keydown', (e) => {
    const row = e.target.closest('tr.clickable-row');
    if (row && e.target === row && e.key === 'Enter') openMember(row, false);
  });

  function renderMembers(members) {
    const tbody = document.getElementById('membersTableBody');

    if (!members || members.length === 0) {
      tbody.innerHTML = `
        <tr><td colspan="7">
          <div class="empty-state">
            <h3>No members found</h3>
            <p>Change the search or filters to see more.</p>
            <button class="btn btn-primary btn-sm" onclick="document.getElementById('searchInput').value=''; location.reload();">Clear filters</button>
          </div>
        </td></tr>`;
      return;
    }

    tbody.innerHTML = members
      .map(
        (m) => `
      <tr class="clickable-row" data-id="${escapeHTML(m._id)}" data-name="${escapeHTML(m.fullName)}" tabindex="0" title="Open ${escapeHTML(m.fullName)}">
        <td class="member-no">${m.membershipNumber ? m.membershipNumber : '—'}</td>
        <td>
          <div class="member-cell">${avatar(m._id, m.fullName)}
          <div class="member-info-cell">
            <span class="member-name">${escapeHTML(m.fullName)}</span>
            ${m.designation && m.designation !== 'Member'
              ? `<span class="member-role-line">${escapeHTML(m.designation)}</span>`
              : ''}
            ${m.customRole ? `<span class="member-role-line custom">${escapeHTML(m.customRole)}</span>` : ''}
          </div>
          </div>
        </td>
        <td>${escapeHTML(m.email)}</td>
        <td class="cell-quiet">${escapeHTML(m.phone)}</td>
        <td>${statusBadge(m.approvalStatus === 'pending' ? 'pending_approval' : m.membershipStatus)}</td>
        <td class="cell-quiet">${m.approvalStatus === 'pending' ? '—' : (m.membershipType || '').includes('Lifetime') ? 'Lifetime' : formatDate(m.membershipEndDate)}</td>
        <td>
          <div class="table-actions">
            <button class="action-btn edit" data-action="edit">Edit</button>
            ${m.approvalStatus === 'pending'
              ? '<button class="action-btn approve" data-action="approve">Approve</button>'
              : '<button class="action-btn remind" title="Send a reminder email" data-action="remind">Remind</button>'}
            <button class="action-btn delete" data-action="delete">Delete</button>
          </div>
        </td>
      </tr>
    `
      )
      .join('');
    showPhotos(tbody);
  }

  function renderPagination(pagination) {
    const info = document.getElementById('paginationInfo');
    const controls = document.getElementById('paginationControls');

    const start = (pagination.page - 1) * pagination.limit + 1;
    const end = Math.min(pagination.page * pagination.limit, pagination.total);
    info.textContent = `Showing ${start}–${end} of ${pagination.total} members`;

    if (pagination.pages <= 1) {
      controls.innerHTML = '';
      return;
    }

    let html = '';
    html += `<button class="page-btn" ${pagination.page === 1 ? 'disabled' : ''} onclick="window.membersPage.goToPage(${pagination.page - 1})">‹</button>`;

    for (let i = 1; i <= pagination.pages; i++) {
      if (
        i === 1 ||
        i === pagination.pages ||
        (i >= pagination.page - 1 && i <= pagination.page + 1)
      ) {
        html += `<button class="page-btn ${i === pagination.page ? 'active' : ''}" onclick="window.membersPage.goToPage(${i})">${i}</button>`;
      } else if (i === pagination.page - 2 || i === pagination.page + 2) {
        html += `<span style="padding: 0 4px; color: var(--text-muted);">...</span>`;
      }
    }

    html += `<button class="page-btn" ${pagination.page === pagination.pages ? 'disabled' : ''} onclick="window.membersPage.goToPage(${pagination.page + 1})">›</button>`;
    controls.innerHTML = html;
  }

  // ---- Modal Functions ----

  const formFields = document.getElementById('memberFormFields');

  function openAddModal() {
    editingMemberId = null;
    document.getElementById('modalTitle').textContent = 'Add member';
    MemberForm.render(formFields, 'add');
    document.getElementById('memberModal').classList.add('show');
    setTimeout(() => MemberForm.focusField(formFields, 'fullName'), 50);
  }

  async function openEditModal(id) {
    try {
      const data = await AuthService.apiRequest(`/members/${id}`);
      editingMemberId = id;
      document.getElementById('modalTitle').textContent = 'Edit member';
      MemberForm.render(formFields, 'edit');
      MemberForm.fill(formFields, data.data);
      document.getElementById('memberModal').classList.add('show');
    } catch (error) {
      showToast('Failed to load member: ' + error.message, 'error');
    }
  }

  function closeModal() {
    document.getElementById('memberModal').classList.remove('show');
    editingMemberId = null;
  }

  async function saveMember() {
    const { body, error, field } = MemberForm.collect(formFields);
    if (error) {
      showToast(error, 'warning');
      MemberForm.focusField(formFields, field);
      return;
    }

    const saveBtn = document.getElementById('modalSave');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      if (editingMemberId) {
        await AuthService.apiRequest(`/members/${editingMemberId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showToast('Member updated successfully!', 'success');
      } else {
        const data = await AuthService.apiRequest('/members', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast(data.message || 'Member added.', 'success');
      }
      closeModal();
      loadMembers();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save member';
    }
  }

  // ---- Delete ----

  function openDeleteModal(id, name) {
    deletingMemberId = id;
    document.getElementById('deleteConfirmText').textContent = `Are you sure you want to delete "${name}"? This action cannot be undone.`;
    document.getElementById('deleteModal').classList.add('show');
  }

  function closeDeleteModal() {
    document.getElementById('deleteModal').classList.remove('show');
    deletingMemberId = null;
  }

  async function confirmDelete() {
    if (!deletingMemberId) return;

    const btn = document.getElementById('deleteConfirmBtn');
    btn.disabled = true;
    btn.textContent = 'Deleting...';

    try {
      await AuthService.apiRequest(`/members/${deletingMemberId}`, {
        method: 'DELETE',
      });
      showToast('Member deleted successfully.', 'success');
      closeDeleteModal();
      loadMembers();
    } catch (error) {
      showToast('Failed to delete: ' + error.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Delete';
    }
  }

  // ---- Send Reminder ----

  async function sendReminder(id) {
    try {
      showToast('Sending reminder...', 'info');
      const data = await AuthService.apiRequest(`/members/${id}/send-reminder`, {
        method: 'POST',
      });
      showToast(data.message, 'success');
    } catch (error) {
      showToast('Failed to send reminder: ' + error.message, 'error');
    }
  }

  // ---- Approve application ----

  async function approve(id) {
    if (!confirm('Approve this application? Their membership will start today.')) return;
    try {
      const data = await AuthService.apiRequest(`/members/${id}/approve`, {
        method: 'POST',
      });
      showToast(data.message, 'success');
      loadMembers();
    } catch (error) {
      showToast('Failed to approve: ' + error.message, 'error');
    }
  }

  // ---- Expose functions to global scope for onclick handlers ----
  window.membersPage = {
    goToPage(page) {
      currentPage = page;
      loadMembers();
    },
    openEdit: openEditModal,
    openDelete: openDeleteModal,
    sendReminder,
    approve,
  };

  function escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // safe inside attributes too
  }
})();
