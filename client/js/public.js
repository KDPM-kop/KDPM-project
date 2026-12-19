/**
 * Shared helpers for the public pages (Home, Members).
 */

function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLongDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Member login session (separate from the admin login).
 */
const MemberSession = {
  KEY: 'apmkd_member_token',
  NAME: 'apmkd_member',
  token() {
    return localStorage.getItem(this.KEY);
  },
  member() {
    try {
      return JSON.parse(localStorage.getItem(this.NAME) || 'null');
    } catch {
      return null;
    }
  },
  isLoggedIn() {
    return !!this.token();
  },
  save(token, member) {
    localStorage.setItem(this.KEY, token);
    localStorage.setItem(this.NAME, JSON.stringify(member || {}));
  },
  clear() {
    localStorage.removeItem(this.KEY);
    localStorage.removeItem(this.NAME);
  },
  /** Admin login on this device (the admin can view profiles too) */
  adminToken() {
    return localStorage.getItem('kdpm_token');
  },
  /** Can this visitor see full profiles? (member or admin logged in) */
  canViewProfiles() {
    return this.isLoggedIn() || !!this.adminToken();
  },
  /** fetch() with the member token; clears the session on 401 */
  async request(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token()}`,
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) this.clear();
    if (!res.ok || data.success === false) {
      const err = new Error(data.message || 'Something went wrong. Please try again.');
      err.status = res.status;
      throw err;
    }
    return data;
  },
};

document.addEventListener('DOMContentLoaded', () => {
  // Member Login / My Profile in the menu
  const nav = document.querySelector('.nav-links');
  if (nav && !nav.querySelector('.nav-account')) {
    const onAccountPage = location.pathname.endsWith('/account.html');
    nav.insertAdjacentHTML(
      'beforeend',
      `<a href="account.html" class="nav-account${onAccountPage ? ' active' : ''}"${onAccountPage ? ' aria-current="page"' : ''}>${
        MemberSession.isLoggedIn() ? 'My Profile' : 'Member Login'
      }</a>`
    );
  }

  // Footer year
  const year = document.getElementById('footerYear');
  if (year) year.textContent = new Date().getFullYear();

  // A logged-in admin gets a shortcut to the dashboard; visitors never see it
  if (localStorage.getItem('kdpm_token')) {
    const adminLink = document.getElementById('footerAdminLink');
    if (adminLink) {
      adminLink.textContent = 'Admin Dashboard';
      adminLink.href = 'dashboard.html';
    }
    const nav = document.querySelector('.nav-links');
    if (nav && !nav.querySelector('.nav-admin')) {
      nav.insertAdjacentHTML(
        'beforeend',
        '<a href="dashboard.html" class="btn btn-outline nav-admin">Dashboard</a>'
      );
    }
  }
});
