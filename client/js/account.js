/**
 * Member account page (account.html)
 *   ?invite=CODE  → create your account (first password)
 *   ?reset=CODE   → choose a new password
 *   logged in     → My Profile (edit own details, change password)
 *   otherwise     → log in / forgot password
 */
(function () {
  const params = new URLSearchParams(location.search);
  const views = [...document.querySelectorAll('[data-view]')];
  const title = document.getElementById('accountTitle');
  const subtitle = document.getElementById('accountSubtitle');

  function show(name, heading, sub) {
    views.forEach((v) => (v.hidden = v.dataset.view !== name));
    if (heading) title.textContent = heading;
    if (sub !== undefined) subtitle.textContent = sub;
    const first = document.querySelector(`[data-view="${name}"] input:not([readonly])`);
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
  }

  const errorBox = (form) => form.querySelector('.account-error');
  function showError(form, msg) {
    const box = errorBox(form);
    box.textContent = msg;
    box.classList.add('show');
  }
  function clearError(form) {
    errorBox(form)?.classList.remove('show');
  }

  async function post(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || 'Something went wrong. Please try again.');
    return data;
  }

  function busy(button, on, label) {
    button.disabled = on;
    if (on) {
      button.dataset.label = button.textContent;
      button.textContent = label || 'Please wait…';
    } else if (button.dataset.label) {
      button.textContent = button.dataset.label;
    }
  }

  // links between log in / forgot password
  document.querySelectorAll('[data-goto]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.goto === 'forgot') {
        document.getElementById('forgotEmail').value = document.getElementById('loginEmail').value;
        show('forgot', 'Forgot Password', 'We’ll email you a link to choose a new password.');
      } else {
        show('login', 'Member Login', 'Log in to update your profile and view other members.');
      }
    })
  );

  // ---------- Log in ----------
  const loginForm = document.querySelector('[data-view="login"]');
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError(loginForm);
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) return showError(loginForm, 'Please enter your email and password.');
    const btn = loginForm.querySelector('button[type="submit"]');
    busy(btn, true, 'Logging in…');
    try {
      const data = await post('/api/account/login', { email, password });
      MemberSession.save(data.token, data.member);
      location.replace('account.html');
    } catch (err) {
      showError(loginForm, err.message);
      busy(btn, false);
    }
  });

  // ---------- Forgot password ----------
  const forgotForm = document.querySelector('[data-view="forgot"]');
  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError(forgotForm);
    const email = document.getElementById('forgotEmail').value.trim();
    if (!email) return showError(forgotForm, 'Please enter your email.');
    const btn = forgotForm.querySelector('button[type="submit"]');
    busy(btn, true, 'Sending…');
    try {
      const data = await post('/api/account/forgot', { email });
      const ok = forgotForm.querySelector('.account-success');
      ok.textContent = data.message;
      ok.classList.add('show');
      btn.hidden = true;
    } catch (err) {
      showError(forgotForm, err.message);
      busy(btn, false);
    }
  });

  // ---------- Create account / reset password (from an email link) ----------
  const pwForm = document.querySelector('[data-view="password"]');
  async function openLink(type, token) {
    try {
      const res = await fetch(`/api/account/link?type=${type}&token=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message);

      document.getElementById('pwEmail').value = data.data.email;
      document.getElementById('passwordLead').textContent =
        type === 'invite'
          ? `Welcome, ${data.data.fullName}! Choose a password to create your member account.`
          : `Hello ${data.data.fullName}, choose a new password for your member account.`;
      document.getElementById('pwSubmit').textContent = type === 'invite' ? 'Create account' : 'Save new password';
      show(
        'password',
        type === 'invite' ? 'Create Your Account' : 'Choose a New Password',
        type === 'invite' ? 'You’re a member of APMKD — set up your login.' : ''
      );

      pwForm.onsubmit = async (e) => {
        e.preventDefault();
        clearError(pwForm);
        const password = document.getElementById('pwNew').value;
        const confirm = document.getElementById('pwConfirm').value;
        if (password.length < 8) return showError(pwForm, 'Password must be at least 8 characters.');
        if (password !== confirm) return showError(pwForm, 'The two passwords don’t match.');
        const btn = document.getElementById('pwSubmit');
        busy(btn, true, 'Saving…');
        try {
          const result = await post(type === 'invite' ? '/api/account/setup' : '/api/account/reset', { token, password });
          MemberSession.save(result.token, result.member);
          location.replace('account.html?welcome=' + (type === 'invite' ? '1' : 'reset'));
        } catch (err) {
          showError(pwForm, err.message);
          busy(btn, false);
        }
      };
    } catch (err) {
      document.getElementById('badLinkText').textContent =
        err.message || 'This link is invalid or has expired.';
      show('badlink', 'Link Expired', '');
    }
  }

  // ---------- My Profile ----------
  const profileFields = document.getElementById('profileFields');
  let me = null;

  function renderHead(m) {
    const avatar = document.getElementById('profileAvatar');
    const isImg = /^data:image\/(jpeg|png|webp);base64,/.test(m.profilePhoto || '');
    avatar.style.backgroundImage = isImg ? `url("${m.profilePhoto}")` : '';
    avatar.textContent = isImg
      ? ''
      : (m.fullName || '?')
          .split(' ')
          .filter((p) => p && !/^dr\.?$/i.test(p))
          .map((p) => p[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();
    document.getElementById('profileName').textContent = m.fullName;
    document.getElementById('profileEmail').textContent = m.email;

    const tags = [];
    if (m.membershipNumber) tags.push(`<span class="profile-tag">No. ${escapeHTML(m.membershipNumber)}</span>`);
    if (m.designation && m.designation !== 'Member') {
      tags.push(`<span class="profile-tag magenta">${escapeHTML(m.designation)}</span>`);
    }
    if (m.customRole) tags.push(`<span class="profile-tag">${escapeHTML(m.customRole)}</span>`);
    document.getElementById('profileTags').innerHTML = tags.join('');

    const lifetime = m.membershipType === 'Lifetime Membership';
    const facts = [
      ['Membership No', m.membershipNumber || '—'],
      ['Designation', m.designation || 'Member'],
      ['Custom Role', m.customRole || '—'],
      ['Membership Type', m.membershipType || '—'],
      ['Member Since', m.membershipStartDate ? formatLongDate(m.membershipStartDate) : '—'],
      ['Valid Until', lifetime ? 'Lifetime' : m.membershipEndDate ? formatLongDate(m.membershipEndDate) : '—'],
      ['Full Name', m.fullName],
      ['Login Email', m.email],
    ];
    document.getElementById('profileFacts').innerHTML = facts
      .map(([k, v]) => `<div><dt>${escapeHTML(k)}</dt><dd>${escapeHTML(v)}</dd></div>`)
      .join('');
  }

  async function openProfile() {
    try {
      const data = await MemberSession.request('/api/account/me');
      me = data.data;
      MemberForm.render(profileFields, 'edit', { only: data.editable });
      MemberForm.fill(profileFields, me);
      renderHead(me);
      show('profile', 'My Profile', 'Keep your details up to date.');

      const welcome = params.get('welcome');
      if (welcome === '1') showToast('Your account is ready. Welcome to APMKD!', 'success');
      if (welcome === 'reset') showToast('Your new password is saved.', 'success');
      if (welcome) history.replaceState(null, '', 'account.html');
    } catch (err) {
      if (err.status === 401) {
        show('login', 'Member Login', 'Your session has ended. Please log in again.');
      } else {
        showToast(err.message, 'error');
        show('login', 'Member Login', '');
      }
    }
  }

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { body, error, field } = MemberForm.collect(profileFields);
    if (error) {
      showToast(error, 'warning');
      MemberForm.focusField(profileFields, field);
      return;
    }
    const btn = document.getElementById('profileSave');
    busy(btn, true, 'Saving…');
    try {
      const data = await MemberSession.request('/api/account/me', { method: 'PUT', body: JSON.stringify(body) });
      me = data.data;
      MemberForm.fill(profileFields, me);
      renderHead(me);
      showToast(data.message, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      if (err.status === 401) location.replace('account.html');
    } finally {
      busy(btn, false);
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('curPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    if (newPassword.length < 8) return showToast('New password must be at least 8 characters.', 'warning');
    try {
      const data = await MemberSession.request('/api/account/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      // Other devices are logged out; this one carries on with a new login
      MemberSession.save(data.token, MemberSession.member());
      e.target.reset();
      showToast(data.message, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    MemberSession.clear();
    location.replace('account.html');
  });

  // ---------- Start ----------
  if (params.get('invite')) {
    MemberSession.clear(); // a new account replaces any old session on this device
    openLink('invite', params.get('invite'));
  } else if (params.get('reset')) {
    MemberSession.clear();
    openLink('reset', params.get('reset'));
  } else if (MemberSession.isLoggedIn()) {
    openProfile();
  } else {
    show('login', 'Member Login', 'Log in to update your profile and view other members.');
  }
})();
