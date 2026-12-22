/**
 * The one member form for the admin panel.
 *
 * Used by "Add Member" (members list) and "Edit" (members list pop-up and the
 * member page), and for the read-only details on the member page — so every
 * place shows the same fields, in the same order, with the same inputs.
 * Field list is kept in step with the server (routes/members.js).
 */
const MemberForm = (() => {
  const GENDERS = ['Male', 'Female', 'Other'];
  // Only Lifetime membership is offered; 'Temporary Membership' is legacy and
  // stays selectable only on a member who already has it (server rule too).
  const MEMBERSHIP_TYPES = ['Lifetime Membership'];
  const LEGACY_TYPE = 'Temporary Membership';

  const SECTIONS = [
    {
      title: 'Personal Details',
      fields: [
        { name: 'fullName', label: 'Full Name', required: true, placeholder: 'e.g. Dr. Patil Asha' },
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'phone', label: 'Phone', type: 'tel', required: true },
        { name: 'gender', label: 'Gender', type: 'select', options: GENDERS, blank: 'Select…' },
        { name: 'dob', label: 'Date of Birth', type: 'date' },
        { name: 'address', label: 'Address', type: 'textarea', full: true },
      ],
    },
    {
      title: 'Professional Details',
      fields: [
        { name: 'qualification', label: 'Qualification', placeholder: 'e.g. MD Pathology' },
        { name: 'specialization', label: 'Specialization' },
        { name: 'mmcNumber', label: 'MMC No' },
        { name: 'jobTitle', label: 'Position at Workplace', placeholder: 'e.g. Consultant Pathologist' },
        { name: 'primaryAssociation', label: 'Primary Association', placeholder: 'Gov / Private, institution or lab', full: true },
        { name: 'labAttachments', label: 'Lab Attachments', placeholder: 'Comma separated', full: true },
      ],
    },
    {
      title: 'Association & Membership',
      fields: [
        { name: 'membershipNumber', label: 'Membership No', type: 'number',
          hint: 'Given automatically when approved. Change only to correct it.',
          addHint: 'Leave blank to give the next number automatically.' },
        { name: 'designation', label: 'Designation', type: 'select', options: () => DESIGNATIONS,
          optionLabel: (d) => (d === 'Member' ? 'Member (no designation)' : d),
          hint: 'Sets the order on the public Members page.' },
        { name: 'customRole', label: 'Custom Role', placeholder: 'e.g. CME Coordinator 2026', maxlength: 100 },
        { name: 'membershipType', label: 'Membership Type', type: 'select', options: MEMBERSHIP_TYPES },
        { name: 'membershipStartDate', label: 'Membership Start', type: 'date' },
        { name: 'membershipEndDate', label: 'Membership End', type: 'date',
          hint: 'Lifetime members never expire; this date only matters for old Temporary memberships.' },
      ],
    },
    {
      title: 'Photo & Payment',
      fields: [
        { name: 'profilePhoto', label: 'Profile Photo', type: 'photo', hint: 'Shown on your card on the Members page.' },
        { name: 'paymentScreenshot', label: 'Payment Screenshot Link', type: 'link',
          placeholder: 'https://…', hint: 'Paste a link to replace the current screenshot.' },
      ],
    },
    {
      title: 'About',
      fields: [
        { name: 'specialInterests', label: 'Special Interests', full: true },
        { name: 'hobbies', label: 'Hobbies', full: true },
        { name: 'notes', label: 'Notes', type: 'textarea', full: true, hint: 'Shown on the member profile as "Additional Information".' },
      ],
    },
  ];

  const FIELDS = SECTIONS.flatMap((s) => s.fields);

  // ---------- helpers ----------
  const esc = (v) => {
    const div = document.createElement('div');
    div.textContent = v ?? '';
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // safe inside attributes too
  };
  const isImageData = (v) => /^data:image\/(jpeg|png|webp);base64,/.test(v || '');
  const isLink = (v) => /^https?:\/\//i.test(v || '');
  const optionsOf = (f) => (typeof f.options === 'function' ? f.options() : f.options);

  const pad = (n) => String(n).padStart(2, '0');
  const toInputDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // Dates stored as Date (membership dates) → yyyy-mm-dd in local time
  function dateValue(value) {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : toInputDate(d);
  }

  // Date of birth is stored as text; the Google Form may have used dd/mm/yyyy
  function parseDob(raw) {
    const s = String(raw || '').trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return '';
  }

  function formatDob(raw) {
    const iso = parseDob(raw);
    if (!iso) return raw || '';
    const [y, mo, d] = iso.split('-');
    return new Date(+y, +mo - 1, +d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function normalizeGender(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (['m', 'male'].includes(s)) return 'Male';
    if (['f', 'female'].includes(s)) return 'Female';
    if (s === 'other') return 'Other';
    return raw || '';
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
        reject(new Error('That file could not be read as an image. Please use JPG or PNG.'));
      };
      img.src = url;
    });
  }

  // ---------- editable form ----------
  function fieldInput(f, mode) {
    const id = `mf_${f.name}`;
    const req = f.required ? ' required' : '';
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    const max = f.maxlength ? ` maxlength="${f.maxlength}"` : '';
    switch (f.type) {
      case 'select': {
        const blank = f.blank ? `<option value="">${esc(f.blank)}</option>` : '';
        const opts = optionsOf(f)
          .map((o) => `<option value="${esc(o)}">${esc(f.optionLabel ? f.optionLabel(o) : o)}</option>`)
          .join('');
        return `<select class="form-control" id="${id}" name="${f.name}">${blank}${opts}</select>`;
      }
      case 'textarea':
        return `<textarea class="form-control" id="${id}" name="${f.name}" rows="2"${ph}${max}></textarea>`;
      case 'number':
        return `<input type="number" class="form-control" id="${id}" name="${f.name}" min="1" step="1"${mode === 'add' ? ' placeholder="Automatic"' : ''}>`;
      case 'photo':
        return `
          <div class="photo-field" id="${id}">
            <div class="photo-field-preview" data-role="preview" aria-hidden="true">No photo</div>
            <div class="photo-field-actions">
              <label class="btn btn-outline btn-sm">
                Choose photo
                <input type="file" accept="image/jpeg,image/png,image/webp" data-role="file" hidden>
              </label>
              <button type="button" class="btn btn-ghost btn-sm" data-role="remove">Remove</button>
            </div>
          </div>`;
      default: {
        const type = f.type === 'link' ? 'url' : f.type || 'text';
        return `<input type="${type}" class="form-control" id="${id}" name="${f.name}"${req}${ph}${max}>`;
      }
    }
  }

  // Fields rendered in this container (all, or the `only` list)
  const fieldsIn = (container) =>
    container._only ? FIELDS.filter((f) => container._only.includes(f.name)) : FIELDS;

  /**
   * Render the form fields into `container` ("add" or "edit" mode).
   * `only` limits the form to some fields (a member editing their profile).
   */
  function render(container, mode = 'edit', { only = null } = {}) {
    container.dataset.mode = mode;
    container._only = only;
    const sections = SECTIONS.map((s) => {
      const fields = only ? s.fields.filter((f) => only.includes(f.name)) : s.fields;
      // a section reduced to just the photo is titled for what it holds
      const title = fields.length === 1 && fields[0].type === 'photo' ? 'Profile Photo' : s.title;
      return { ...s, title, fields };
    }).filter((s) => s.fields.length);
    container.innerHTML = sections.map(
      (s) => `
      <fieldset class="form-section">
        <legend class="form-section-title">${esc(s.title)}</legend>
        <div class="form-grid">
          ${s.fields
            .map((f) => {
              const hint = mode === 'add' && f.addHint ? f.addHint : f.hint;
              return `
            <div class="form-group${f.full || f.type === 'photo' ? ' full-width' : ''}">
              <label class="form-label" for="mf_${f.name}">${esc(f.label)}${f.required ? ' *' : ''}</label>
              ${fieldInput(f, mode)}
              ${hint ? `<small class="form-hint">${esc(hint)}</small>` : ''}
              ${f.type === 'date' && f.name === 'dob' ? '<small class="form-hint" data-role="dob-raw" hidden></small>' : ''}
            </div>`;
            })
            .join('')}
        </div>
      </fieldset>`
    ).join('');

    // photo upload
    const photo = container.querySelector('#mf_profilePhoto');
    if (!photo) return fill(container, {});
    const file = photo.querySelector('[data-role="file"]');
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      try {
        container._photo = await resizeImage(f, 500, 0.85);
        showPhoto(container, container._photo);
      } catch (err) {
        showToast(err.message, 'error');
      }
      file.value = '';
    });
    photo.querySelector('[data-role="remove"]').addEventListener('click', () => {
      container._photo = '';
      showPhoto(container, '');
    });

    fill(container, {});
  }

  function showPhoto(container, src) {
    const preview = container.querySelector('#mf_profilePhoto [data-role="preview"]');
    if (!preview) return;
    preview.style.backgroundImage = src ? `url("${src}")` : '';
    preview.textContent = src ? '' : 'No photo';
    container.querySelector('#mf_profilePhoto [data-role="remove"]').hidden = !src;
  }

  /** Put a member's values into the form (empty object = defaults for Add). */
  function fill(container, m) {
    container._original = m;
    container._photo = undefined; // undefined = unchanged
    const set = (name, value) => {
      const el = container.querySelector(`#mf_${name}`);
      if (el) el.value = value ?? '';
    };

    for (const f of fieldsIn(container)) {
      if (f.type === 'photo') continue;
      if (f.name === 'dob') {
        const iso = parseDob(m.dob);
        set('dob', iso);
        const rawNote = container.querySelector('[data-role="dob-raw"]');
        rawNote.hidden = !(m.dob && !iso);
        rawNote.textContent = m.dob && !iso ? `Saved as "${m.dob}" — pick the date to tidy it.` : '';
      } else if (f.name === 'gender') {
        const g = normalizeGender(m.gender);
        const select = container.querySelector('#mf_gender');
        // keep an unusual saved value selectable so saving doesn't lose it
        [...select.querySelectorAll('[data-extra]')].forEach((o) => o.remove());
        if (g && !GENDERS.includes(g)) {
          select.insertAdjacentHTML('beforeend', `<option value="${esc(g)}" data-extra>${esc(g)}</option>`);
        }
        select.value = g;
      } else if (f.type === 'date') {
        set(f.name, dateValue(m[f.name]));
      } else if (f.name === 'paymentScreenshot') {
        set(f.name, isLink(m.paymentScreenshot) ? m.paymentScreenshot : '');
      } else if (f.name === 'designation') {
        set(f.name, DESIGNATIONS.includes(m.designation) ? m.designation : 'Member');
      } else if (f.name === 'membershipType') {
        const select = container.querySelector('#mf_membershipType');
        [...select.querySelectorAll('[data-extra]')].forEach((o) => o.remove());
        if (m.membershipType === LEGACY_TYPE) {
          select.insertAdjacentHTML('beforeend', `<option value="${LEGACY_TYPE}" data-extra>${LEGACY_TYPE} (old — change to Lifetime)</option>`);
          select.value = LEGACY_TYPE;
        } else {
          select.value = MEMBERSHIP_TYPES[0];
        }
      } else {
        set(f.name, m[f.name]);
      }
    }

    // sensible defaults for a new member
    if (!m._id && container.querySelector('#mf_membershipStartDate')) {
      const today = new Date();
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      set('membershipStartDate', toInputDate(today));
      set('membershipEndDate', toInputDate(nextYear));
    }

    showPhoto(container, isImageData(m.profilePhoto) ? m.profilePhoto : '');
  }

  /**
   * Read the form. Returns { body } ready to send, or { error, field }.
   * Every text field is sent (so fields can be cleared); the photo, date of
   * birth and payment link are only sent when they actually change.
   */
  function collect(container) {
    const original = container._original || {};
    const body = {};
    for (const f of fieldsIn(container)) {
      if (f.type === 'photo') continue;
      const el = container.querySelector(`#mf_${f.name}`);
      body[f.name] = (el.value || '').trim();
    }

    for (const name of ['fullName', 'email', 'phone']) {
      if (name in body && !body[name]) {
        const label = FIELDS.find((f) => f.name === name).label;
        return { error: `${label} is required.`, field: name };
      }
    }

    // keep an unparseable old date of birth unless a new date was picked
    if (!body.dob && original.dob && !parseDob(original.dob)) delete body.dob;
    // payment screenshot: only a newly typed link replaces the stored one
    if (!body.paymentScreenshot || body.paymentScreenshot === original.paymentScreenshot) {
      delete body.paymentScreenshot;
    }
    // membership number: blank means "automatic" (add) or "keep" (edit)
    if (!body.membershipNumber) delete body.membershipNumber;
    if (container._photo !== undefined) body.profilePhoto = container._photo;

    return { body };
  }

  function focusField(container, name) {
    const el = container.querySelector(`#mf_${name}`);
    if (el) el.focus();
  }

  // ---------- read-only details (member page) ----------
  function displayValue(f, m) {
    const v = m[f.name];
    if (f.name === 'dob') return v ? esc(formatDob(v)) : '—';
    if (f.name === 'gender') return v ? esc(normalizeGender(v)) : '—';
    if (f.name === 'membershipEndDate' && m.membershipType === MEMBERSHIP_TYPES[0]) return 'Never, lifetime member';
    if (f.type === 'date') return v ? esc(formatDate(v)) : '—';
    if (f.name === 'membershipNumber') {
      if (v) return esc(String(v));
      return m.approvalStatus === 'pending' ? 'Given on approval' : '—';
    }
    if (f.name === 'designation') return esc(v || 'Member');
    if (f.name === 'profilePhoto') {
      return isImageData(v) ? `<img class="uploaded-photo" src="${v}" alt="Profile photo">` : 'No photo';
    }
    if (f.name === 'paymentScreenshot') {
      if (isImageData(v)) return `<img class="uploaded-image" src="${v}" alt="Payment screenshot">`;
      if (isLink(v)) return `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">View screenshot</a>`;
      return v ? esc(v) : '—';
    }
    return v ? esc(v) : '—';
  }

  /**
   * HTML for the member page's detail cards, one card per form section.
   * `extras` adds items to a section by title, e.g. status and source.
   */
  function renderDetails(m, extras = {}) {
    return SECTIONS.map(
      (s) => `
      <div class="card detail-section">
        <div class="card-header">
          <h3 class="card-title">${esc(s.title)}</h3>
        </div>
        <div class="card-body">
          <div class="info-grid">
            ${s.fields
              .map(
                (f) => `
              <div class="info-item${f.full || f.type === 'photo' || f.name === 'paymentScreenshot' ? ' full' : ''}">
                <div class="info-label">${esc(f.label)}</div>
                <div class="info-value">${displayValue(f, m)}</div>
              </div>`
              )
              .join('')}
            ${(extras[s.title] || [])
              .map(
                ([label, html]) => `
              <div class="info-item">
                <div class="info-label">${esc(label)}</div>
                <div class="info-value">${html}</div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </div>`
    ).join('');
  }

  return { render, fill, collect, focusField, renderDetails, SECTIONS };
})();
