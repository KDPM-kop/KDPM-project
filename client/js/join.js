/**
 * Membership sign-up panel (floating "Join" button, bottom-right).
 * Images are resized in the browser and sent as JPEG data URLs.
 */
(function () {
  const fab = document.getElementById('joinFab');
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
