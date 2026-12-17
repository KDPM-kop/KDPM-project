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

document.addEventListener('DOMContentLoaded', () => {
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
