/**
 * Admin News page: list, add, edit and delete home-page news posts.
 */
(function () {
  if (!AuthService.requireAuth()) return;
  initSidebar();

  let posts = [];
  let editingId = null;
  // undefined = keep the existing picture, '' = remove it, data URL = new picture
  let pendingImage;

  const listEl = document.getElementById('newsList');
  const modal = document.getElementById('newsModal');
  const form = document.getElementById('newsForm');
  const imageInput = document.getElementById('nImage');
  const previewGroup = document.getElementById('nImagePreviewGroup');
  const preview = document.getElementById('nImagePreview');
  const saveBtn = document.getElementById('newsSave');

  // Local calendar date as YYYY-MM-DD (date inputs work in local time)
  const localDate = (value) => {
    const d = new Date(value);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  let originalDate = '';

  const isImage = (v) => /^data:image\/(jpeg|png|webp);base64,/.test(v || '');

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
  }

  // ---- List ----
  async function loadNews() {
    try {
      const data = await AuthService.apiRequest('/news');
      posts = data.data;
      renderList();
    } catch (error) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>Could not load news</h3><p>${escapeHTML(error.message)}</p></div>`;
    }
  }

  function renderList() {
    if (!posts.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📰</div>
          <h3>No news yet</h3>
          <p>Posts you add here appear on the home page, newest first.</p>
          <button class="btn btn-primary btn-sm" id="emptyAddBtn">➕ Add the first post</button>
        </div>`;
      document.getElementById('emptyAddBtn').addEventListener('click', () => openModal());
      return;
    }

    const now = new Date();
    listEl.innerHTML = posts
      .map((p) => {
        const scheduled = new Date(p.publishedAt) > now;
        return `
        <div class="news-admin-item" data-id="${escapeHTML(p._id)}">
          ${isImage(p.image)
            ? `<img class="news-admin-thumb" src="${p.image}" alt="">`
            : '<div class="news-admin-thumb placeholder" aria-hidden="true">📰</div>'}
          <div class="news-admin-text">
            <div class="news-admin-meta">
              ${escapeHTML(formatDate(p.publishedAt))}
              ${scheduled ? '<span class="badge pending_approval"><span class="badge-dot"></span>Scheduled</span>' : ''}
            </div>
            <h3>${escapeHTML(p.title)}</h3>
            <p>${escapeHTML(p.body)}</p>
          </div>
          <div class="news-admin-actions">
            <button class="btn btn-outline btn-sm" data-action="edit">✏️ Edit</button>
            <button class="btn btn-danger btn-sm" data-action="delete">🗑️ Delete</button>
          </div>
        </div>`;
      })
      .join('');

    listEl.querySelectorAll('.news-admin-item').forEach((item) => {
      const post = posts.find((p) => p._id === item.dataset.id);
      item.querySelector('[data-action="edit"]').addEventListener('click', () => openModal(post));
      item.querySelector('[data-action="delete"]').addEventListener('click', () => deletePost(post));
    });
  }

  // ---- Modal ----
  function showPreview(src) {
    if (src) {
      preview.src = src;
      previewGroup.style.display = '';
    } else {
      preview.removeAttribute('src');
      previewGroup.style.display = 'none';
    }
  }

  function openModal(post) {
    editingId = post ? post._id : null;
    pendingImage = undefined;
    form.reset();
    document.getElementById('newsModalTitle').textContent = post ? 'Edit News' : 'Add News';
    saveBtn.textContent = post ? 'Save Changes' : 'Publish';
    document.getElementById('nTitle').value = post ? post.title : '';
    document.getElementById('nBody').value = post ? post.body : '';
    originalDate = post ? localDate(post.publishedAt) : '';
    document.getElementById('nDate').value = post ? originalDate : localDate(new Date());
    showPreview(post && isImage(post.image) ? post.image : '');
    modal.classList.add('show');
    setTimeout(() => document.getElementById('nTitle').focus(), 50);
  }

  function closeModal() {
    modal.classList.remove('show');
  }

  function resizeImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('That file could not be read as an image.'));
      };
      img.src = url;
    });
  }

  imageInput.addEventListener('change', async () => {
    const file = imageInput.files[0];
    if (!file) return;
    try {
      pendingImage = await resizeImage(file, 1400, 0.82);
      showPreview(pendingImage);
    } catch (error) {
      imageInput.value = '';
      showToast(error.message, 'error');
    }
  });

  document.getElementById('nImageRemove').addEventListener('click', () => {
    pendingImage = '';
    imageInput.value = '';
    showPreview('');
  });

  async function save() {
    const title = document.getElementById('nTitle').value.trim();
    const body = document.getElementById('nBody').value.trim();
    const date = document.getElementById('nDate').value;
    if (!title || !body) {
      showToast('Please fill in the title and the text.', 'warning');
      (title ? document.getElementById('nBody') : document.getElementById('nTitle')).focus();
      return;
    }

    const payload = { title, body };
    // Only send a date when it was changed; today's date means "now" so the
    // post appears immediately instead of at midnight UTC
    if (date && date !== originalDate) {
      payload.publishedAt = date === localDate(new Date()) ? new Date().toISOString() : new Date(`${date}T09:00:00`).toISOString();
    }
    if (pendingImage !== undefined) payload.image = pendingImage;

    saveBtn.disabled = true;
    try {
      const data = await AuthService.apiRequest(editingId ? `/news/${editingId}` : '/news', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      showToast(data.message, 'success');
      closeModal();
      loadNews();
    } catch (error) {
      showToast('Save failed: ' + error.message, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deletePost(post) {
    if (!confirm(`Delete "${post.title}"? This cannot be undone.`)) return;
    try {
      const data = await AuthService.apiRequest(`/news/${post._id}`, { method: 'DELETE' });
      showToast(data.message, 'success');
      loadNews();
    } catch (error) {
      showToast('Delete failed: ' + error.message, 'error');
    }
  }

  // ---- Wire up ----
  document.getElementById('addNewsBtn').addEventListener('click', () => openModal());
  document.getElementById('newsModalClose').addEventListener('click', closeModal);
  document.getElementById('newsCancel').addEventListener('click', closeModal);
  saveBtn.addEventListener('click', save);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) closeModal();
  });

  loadNews();
})();
