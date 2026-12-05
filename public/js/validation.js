const PK_PHONE_REGEX = /^03\d{2}-?\d{7}$/;
const flagged = new WeakSet();
const announced = new WeakSet();
let announcerEl = null;
let announceTimer = null;
let announcedField = null;

function linkError(el, shown) {
  const errorId = el.dataset?.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) {
    el.setAttribute('aria-describedby', ids.join(' '));
  } else {
    el.removeAttribute('aria-describedby');
  }
}

function spokenText(node) {
  if (!node) return '';
  const copy = node.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
    n.replaceWith(`${n.getAttribute('aria-label')}: `);
  });
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

function announceError(el) {
  if (!announcerEl || !el.dataset?.error) return;
  const errorNode = document.getElementById(el.dataset.error);
  if (!errorNode) return;
  const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
  clearTimeout(announceTimer);
  announcerEl.textContent = '';
  announcedField = el;
  announceTimer = setTimeout(() => {
    announcerEl.textContent = label + spokenText(errorNode);
  }, 450);
}

/**
 * Applies domain-specific rules using native Constraint Validation API.
 */
export function applyCustomValidity(el) {
  if (!el || typeof el.setCustomValidity !== 'function') return;
  el.setCustomValidity('');
  const val = el.value.trim();

  if (el.dataset.validate === 'pk-phone' && val && !PK_PHONE_REGEX.test(val)) {
    el.setCustomValidity('Enter a valid Pakistani mobile number (e.g., 0301-4567890).');
  }

  if (el.dataset.match) {
    const target = document.getElementById(el.dataset.match);
    if (target && el.value && el.value !== target.value) {
      el.setCustomValidity('Passwords must match.');
    }
  }
}

function syncFieldState(el, { announce = false, forceInvalidDisplay = false } = {}) {
  if (!el?.matches?.('input, select, textarea') || el.type === 'hidden') return;
  applyCustomValidity(el);

  const isInvalid = forceInvalidDisplay
    ? !el.validity.valid
    : el.matches(':user-invalid') || el.classList.contains('user-invalid-fallback');

  if (isInvalid && !el.validity.valid) {
    if (announce && !announced.has(el)) {
      announceError(el);
      announced.add(el);
    }
    el.classList.add('user-invalid-fallback');
    el.classList.remove('user-valid-fallback');
    el.setAttribute('aria-invalid', 'true');
    linkError(el, true);
    flagged.add(el);
  } else if (el.validity.valid) {
    el.classList.remove('user-invalid-fallback');
    if (flagged.has(el) || el.matches(':user-valid')) {
      el.classList.add('user-valid-fallback');
    }
    el.setAttribute('aria-invalid', 'false');
    linkError(el, false);
    flagged.delete(el);
    announced.delete(el);
    if (announcedField === el) {
      clearTimeout(announceTimer);
      if (announcerEl) announcerEl.textContent = '';
    }
  }
}

/**
 * Sets initial aria-invalid="false" on dynamically rendered form controls.
 */
export function initFormControls(root = document) {
  root.querySelectorAll('input, select, textarea').forEach((el) => {
    if (el.type === 'hidden') return;
    el.setAttribute('aria-invalid', 'false');
    el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
    linkError(el, false);
  });
}

/**
 * Validates an entire form on submit, marks invalid controls, and focuses the first error.
 */
export function validateForm(form) {
  const controls = [...form.querySelectorAll('input, select, textarea')].filter(
    (el) => el.type !== 'hidden' && !el.disabled
  );

  let firstInvalid = null;
  for (const el of controls) {
    applyCustomValidity(el);
    if (!el.validity.valid) {
      if (!firstInvalid) firstInvalid = el;
      announced.add(el);
      syncFieldState(el, { announce: false, forceInvalidDisplay: true });
    } else {
      syncFieldState(el, { announce: false });
    }
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return false;
  }
  return true;
}

/**
 * Initializes interaction-aware validation across the entire SPA document.
 */
export function initAccessibleValidation() {
  announcerEl = document.getElementById('aria-announcer');
  initFormControls(document);

  document.addEventListener(
    'blur',
    (e) => {
      if (!e.target?.matches?.('input, select, textarea')) return;
      applyCustomValidity(e.target);
      const shouldShow = e.target.value.length > 0 || e.target.matches(':user-invalid');
      if (shouldShow && !e.target.validity.valid) {
        syncFieldState(e.target, { announce: true, forceInvalidDisplay: true });
      } else {
        syncFieldState(e.target, { announce: true });
      }
    },
    true
  );

  document.addEventListener('input', (e) => {
    if (!e.target?.matches?.('input, select, textarea')) return;
    applyCustomValidity(e.target);
    if (e.target.hasAttribute('aria-invalid')) {
      syncFieldState(e.target, { announce: false });
    }
  });

  document.addEventListener(
    'change',
    (e) => {
      if (!e.target?.matches?.('input, select, textarea')) return;
      syncFieldState(e.target, { announce: true });
    },
    true
  );

  document.addEventListener(
    'invalid',
    (e) => {
      announced.add(e.target);
      syncFieldState(e.target, { announce: false, forceInvalidDisplay: true });
    },
    true
  );

  document.addEventListener(
    'reset',
    (e) => {
      setTimeout(() => initFormControls(e.target));
    },
    true
  );
}
