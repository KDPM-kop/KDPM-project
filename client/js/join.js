/**
 * Membership sign-up panel (floating "Join" button, bottom-right).
 * Include on any public page with join.css; any element with
 * [data-open-join] opens the panel.
 * Images are resized in the browser and sent as JPEG data URLs.
 */
(function () {
  // The panel markup lives here so every public page gets the same form.
  // Static markup only — no user data is interpolated.
  const PANEL_HTML = `
<!-- Membership sign-up: floating button + panel -->
<button type="button" class="join-fab" id="joinFab" aria-expanded="false" aria-controls="joinPanel">
  <span class="fab-icon" aria-hidden="true">+</span> Join APMKD
</button>

<section class="join-panel" id="joinPanel" role="dialog" aria-modal="false" aria-labelledby="joinTitle" aria-hidden="true">
  <div class="join-panel-header">
    <div>
      <h2 id="joinTitle">Become a Member</h2>
      <p>Apply for APMKD membership. Your application is reviewed before it appears in the directory.</p>
    </div>
    <button type="button" class="join-close" id="joinClose" aria-label="Close sign-up form">&times;</button>
  </div>

  <div class="join-panel-body">
    <form id="joinForm" novalidate>
      <h3 class="join-section-title">Personal details</h3>
      <div class="join-row">
        <div class="join-field">
          <label for="jFirstName">First name <span class="req">*</span></label>
          <input id="jFirstName" name="firstName" autocomplete="given-name" maxlength="100" required>
        </div>
        <div class="join-field">
          <label for="jLastName">Last name <span class="req">*</span></label>
          <input id="jLastName" name="lastName" autocomplete="family-name" maxlength="100" required>
        </div>
      </div>
      <div class="join-row">
        <div class="join-field">
          <label for="jEmail">Email <span class="req">*</span></label>
          <input id="jEmail" name="email" type="email" autocomplete="email" maxlength="200" required>
        </div>
        <div class="join-field">
          <label for="jPhone">Mobile number <span class="req">*</span></label>
          <input id="jPhone" name="phone" type="tel" autocomplete="tel" maxlength="20" required>
        </div>
      </div>
      <div class="join-row">
        <div class="join-field">
          <label for="jGender">Sex</label>
          <select id="jGender" name="gender">
            <option value="">Select…</option>
            <option>Male</option>
            <option>Female</option>
            <option>Other</option>
          </select>
        </div>
        <div class="join-field">
          <label for="jDob">Date of birth</label>
          <input id="jDob" name="dob" type="date">
        </div>
      </div>

      <h3 class="join-section-title">Professional details</h3>
      <div class="join-row">
        <div class="join-field">
          <label for="jQualification">Qualification <span class="req">*</span></label>
          <input id="jQualification" name="qualification" placeholder="e.g. MD Pathology" maxlength="200" required>
        </div>
        <div class="join-field">
          <label for="jSpecialization">Specialization</label>
          <input id="jSpecialization" name="specialization" maxlength="200">
        </div>
      </div>
      <div class="join-row">
        <div class="join-field">
          <label for="jMmc">MMC No</label>
          <input id="jMmc" name="mmcNumber" maxlength="50">
        </div>
        <div class="join-field">
          <label for="jDesignation">Designation at workplace</label>
          <input id="jDesignation" name="jobTitle" placeholder="e.g. Consultant Pathologist" maxlength="200">
        </div>
      </div>
      <div class="join-field">
        <label for="jPrimaryAssociation">Primary association</label>
        <input id="jPrimaryAssociation" name="primaryAssociation" placeholder="Gov / Private, institution or lab name" maxlength="300">
      </div>
      <div class="join-field">
        <label for="jLabAttachments">Laboratory attachments</label>
        <input id="jLabAttachments" name="labAttachments" placeholder="Labs you are attached to, comma separated" maxlength="500">
      </div>
      <div class="join-field">
        <label for="jAddress">Address</label>
        <textarea id="jAddress" name="address" rows="2" autocomplete="street-address" maxlength="500"></textarea>
      </div>

      <h3 class="join-section-title">About you</h3>
      <div class="join-field">
        <label for="jSpecialInterests">Special interests</label>
        <input id="jSpecialInterests" name="specialInterests" maxlength="1000">
      </div>
      <div class="join-field">
        <label for="jHobbies">Hobbies</label>
        <input id="jHobbies" name="hobbies" maxlength="1000">
      </div>

      <h3 class="join-section-title">Membership &amp; payment</h3>
      <div class="join-membership-type">
        <span class="join-membership-label">Membership type</span>
        <strong>Lifetime Membership</strong>
      </div>
      <div class="join-pay">
        <img class="join-pay-qr" src="images/payment-qr.png" alt="UPI QR code to pay APM KOLHAPUR" width="200" height="200">
        <div class="join-pay-info">
          <p class="join-pay-step">Scan with any UPI app (Google Pay, PhonePe, Paytm, BHIM) and pay the membership fee.</p>
          <p class="join-pay-name">Pay to <strong>APM KOLHAPUR</strong></p>
          <p class="join-pay-upi">
            UPI ID: <code id="jUpiId">81055301@ubin</code>
            <button type="button" class="join-pay-copy" id="jUpiCopy">Copy</button>
          </p>
          <a class="join-pay-app" href="upi://pay?pa=81055301@ubin&amp;pn=APM%20KOLHAPUR&amp;cu=INR">Open in UPI app</a>
          <p class="join-pay-step">Then upload a screenshot of the successful payment below.</p>
        </div>
      </div>
      <div class="join-field">
        <label for="jPayment">Screenshot of payment <span class="req">*</span></label>
        <label class="join-upload" for="jPayment">
          <span class="join-upload-thumb" id="jPaymentThumb" aria-hidden="true">🧾</span>
          <span class="join-upload-text" id="jPaymentText">Choose an image…</span>
          <input id="jPayment" type="file" accept="image/jpeg,image/png,image/webp" required>
        </label>
      </div>
      <div class="join-field">
        <label for="jPhoto">Profile photo</label>
        <label class="join-upload" for="jPhoto">
          <span class="join-upload-thumb" id="jPhotoThumb" aria-hidden="true">👤</span>
          <span class="join-upload-text" id="jPhotoText">Optional, shown in the directory</span>
          <input id="jPhoto" type="file" accept="image/jpeg,image/png,image/webp">
        </label>
      </div>

      <div class="join-hp" aria-hidden="true">
        <label for="jWebsite">Website</label>
        <input id="jWebsite" name="website" tabindex="-1" autocomplete="off">
      </div>

      <div class="join-error" id="joinError" role="alert"></div>
      <button type="submit" class="join-submit" id="joinSubmit">Submit application</button>
      <p class="join-footnote">Fields marked <span style="color:#d11275">*</span> are required.</p>
    </form>

    <div class="join-success" id="joinSuccess" role="status">
      <div class="join-success-icon" aria-hidden="true">✓</div>
      <h3>Application submitted</h3>
      <p>Thank you! The association will review your application. You'll receive an email once it's approved.</p>
      <button type="button" class="join-submit" id="joinDone">Close</button>
    </div>
  </div>
</section>`;

  if (!document.getElementById('joinPanel')) {
    document.body.insertAdjacentHTML('beforeend', PANEL_HTML);
  }

  const fab = document.getElementById('joinFab');
  // Logged-in members are already members: no floating Join button for them
  if (fab && typeof MemberSession !== 'undefined' && MemberSession.isLoggedIn()) fab.hidden = true;
  const panel = document.getElementById('joinPanel');
  const form = document.getElementById('joinForm');
  const errorBox = document.getElementById('joinError');
  const submitBtn = document.getElementById('joinSubmit');
  const success = document.getElementById('joinSuccess');
  if (!fab || !panel || !form) return;

  const images = { paymentScreenshot: '', profilePhoto: '' };

  // ---- Open / close ----
  function openPanel() {
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    fab.setAttribute('aria-expanded', 'true');
    setTimeout(() => {
      const first = form.style.display === 'none'
        ? document.getElementById('joinDone')
        : document.getElementById('jFirstName');
      first && first.focus({ preventScroll: true });
    }, 50);
  }

  function closePanel() {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    fab.setAttribute('aria-expanded', 'false');
    fab.focus();
  }

  fab.addEventListener('click', () =>
    panel.classList.contains('open') ? closePanel() : openPanel()
  );
  document.getElementById('joinClose').addEventListener('click', closePanel);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel.classList.contains('open')) closePanel();
  });
  document.querySelectorAll('[data-open-join]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.preventDefault();
      openPanel();
    })
  );
  if (location.hash === '#join') openPanel();

  // After a successful submission, "Close" resets the form for another use
  document.getElementById('joinDone').addEventListener('click', () => {
    closePanel();
    form.reset();
    resetUpload('jPayment', '🧾', 'Choose an image…');
    resetUpload('jPhoto', '👤', 'Optional, shown in the directory');
    images.paymentScreenshot = '';
    images.profilePhoto = '';
    success.classList.remove('show');
    form.style.display = '';
  });

  // ---- Image handling ----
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
        ctx.fillStyle = '#fff'; // flatten transparent PNGs onto white
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('That file could not be read as an image. Please use JPG or PNG.'));
      };
      img.src = url;
    });
  }

  function resetUpload(inputId, icon, text) {
    const thumb = document.getElementById(inputId + 'Thumb');
    thumb.style.backgroundImage = '';
    thumb.textContent = icon;
    document.getElementById(inputId + 'Text').textContent = text;
  }

  function setupUpload(inputId, key, maxDim, icon, emptyText) {
    const input = document.getElementById(inputId);
    input.addEventListener('change', async () => {
      const file = input.files[0];
      images[key] = '';
      if (!file) return resetUpload(inputId, icon, emptyText);
      if (!file.type.startsWith('image/')) {
        input.value = '';
        resetUpload(inputId, icon, emptyText);
        return showError('Please choose an image file (JPG or PNG).');
      }
      if (file.size > 15 * 1024 * 1024) {
        input.value = '';
        resetUpload(inputId, icon, emptyText);
        return showError('That image is larger than 15 MB. Please choose a smaller one.');
      }
      try {
        images[key] = await resizeImage(file, maxDim, 0.85);
        const thumb = document.getElementById(inputId + 'Thumb');
        thumb.textContent = '';
        thumb.style.backgroundImage = `url("${images[key]}")`;
        document.getElementById(inputId + 'Text').textContent = file.name;
        hideError();
      } catch (err) {
        input.value = '';
        resetUpload(inputId, icon, emptyText);
        showError(err.message);
      }
    });
  }

  // Payment screenshot stays readable at 1600px; profile photos only need ~500px
  setupUpload('jPayment', 'paymentScreenshot', 1600, '🧾', 'Choose an image…');
  setupUpload('jPhoto', 'profilePhoto', 500, '👤', 'Optional, shown in the directory');

  // ---- Payment: copy the UPI ID ----
  const upiCopy = document.getElementById('jUpiCopy');
  upiCopy.addEventListener('click', async () => {
    const upi = document.getElementById('jUpiId').textContent.trim();
    try {
      await navigator.clipboard.writeText(upi);
      upiCopy.textContent = 'Copied';
    } catch (_) {
      upiCopy.textContent = 'Copy failed';
    }
    setTimeout(() => { upiCopy.textContent = 'Copy'; }, 1800);
  });

  // ---- Errors ----
  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.add('show');
    errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function hideError() {
    errorBox.classList.remove('show');
  }

  // ---- Submit ----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    // Native validation for text fields, in field order
    const invalid = [...form.elements].find(
      (el) => el.type !== 'file' && el.willValidate && !el.checkValidity()
    );
    if (invalid) {
      invalid.focus();
      const label = form.querySelector(`label[for="${invalid.id}"]`);
      const name = label ? label.textContent.replace('*', '').trim() : 'This field';
      return showError(
        invalid.validity.valueMissing
          ? `${name} is required.`
          : `Please check ${name.toLowerCase()}.`
      );
    }
    if (!images.paymentScreenshot) {
      document.getElementById('jPayment').focus();
      return showError('Please upload the screenshot of your payment.');
    }

    const body = Object.fromEntries(new FormData(form).entries());
    body.paymentScreenshot = images.paymentScreenshot;
    if (images.profilePhoto) body.profilePhoto = images.profilePhoto;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting…';
    try {
      const res = await fetch('/api/public/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Could not submit your application. Please try again.');
      }
      form.style.display = 'none';
      success.classList.add('show');
      document.getElementById('joinDone').focus();
    } catch (err) {
      showError(
        err instanceof TypeError
          ? 'Could not reach the server. Please check your connection and try again.'
          : err.message
      );
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit application';
    }
  });
})();
