/* ═══════════════════════════════════
   js/auth.js — Lock screen, PIN unlock & security settings

   The server enforces auth (see server/auth.js); this file only
   drives the UI. Sessions live in HttpOnly cookies, so nothing
   secret is ever stored in JS or localStorage.
   ═══════════════════════════════════ */

const Auth = (() => {
  const IDLE_LOCK_MS = 15 * 60 * 1000;  // lock the screen after 15 min without interaction
  const KEEPALIVE_MS = 5 * 60 * 1000;   // while active, refresh the server session this often

  let status  = null;   // last /api/auth/status response
  let waiting = null;   // { promise, resolve } while the lock screen is up
  let mode    = 'login';
  let lastActivity = Date.now();
  let lastPing     = Date.now();
  let idleTimer    = null;
  let loginPassword = null; // held only between password login and the "set a PIN" offer
  const SKIP_PIN_KEY = 'rx_pin_offer_skipped';

  const $ = (id) => document.getElementById(id);

  async function call(action, method = 'GET', body) {
    const res = await fetch('/api/auth/' + action, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.data = data;
      throw err;
    }
    return data;
  }

  async function refresh() {
    status = await call('status');
    return status;
  }

  /* ── lock screen ── */
  function show(nextMode) {
    mode = nextMode;
    $('auth-ov').classList.remove('hide');
    $('auth-login').style.display        = mode === 'login'        ? '' : 'none';
    $('auth-pin').style.display          = mode === 'pin'          ? '' : 'none';
    $('auth-unconfigured').style.display = mode === 'unconfigured' ? '' : 'none';
    $('auth-setpin').style.display       = mode === 'setpin'       ? '' : 'none';
    $('auth-use-pin').style.display = status && status.pinReady ? '' : 'none';
    setError('');

    if (mode === 'login') {
      $('auth-pass').value = '';
      ($('auth-user').value ? $('auth-pass') : $('auth-user')).focus();
    }
    if (mode === 'pin') {
      const input = $('auth-pin-input');
      input.value = '';
      input.maxLength = status.pinLength || 6;
      renderPinDots();
      input.focus();
    }
    if (mode === 'setpin') {
      $('auth-new-pin').value = '';
      $('auth-new-pin2').value = '';
      $('auth-new-pin').focus();
    }
  }

  function hide() {
    $('auth-ov').classList.add('hide');
  }

  function setError(msg) {
    $('auth-error-login').textContent = mode === 'login' ? msg : '';
    $('auth-error-pin').textContent   = mode === 'pin'   ? msg : '';
    $('auth-error-setpin').textContent = mode === 'setpin' ? msg : '';
  }

  function renderPinDots() {
    const len    = status && status.pinLength ? status.pinLength : 4;
    const filled = $('auth-pin-input').value.length;
    $('auth-pin-dots').innerHTML = Array.from({ length: len }, (_, i) =>
      `<span class="pin-dot${i < filled ? ' on' : ''}"></span>`).join('');
  }

  function busy(formId, on) {
    $(formId).querySelectorAll('button, input').forEach((el) => { el.disabled = on; });
  }

  /** Show the right lock screen and resolve once the user is signed in. */
  function prompt() {
    if (!waiting) {
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      waiting = { promise, resolve };
    }
    if (!status.configured) show('unconfigured');
    else show(status.pinReady ? 'pin' : 'login');
    return waiting.promise;
  }

  function signedIn(newStatus) {
    status = newStatus;
    hide();
    lastActivity = lastPing = Date.now();
    startIdleWatch();
    if (waiting) { waiting.resolve(); waiting = null; }
  }

  /* ── idle auto-lock ── */
  function onActivity() {
    lastActivity = Date.now();
    if (status && status.authenticated && lastActivity - lastPing > KEEPALIVE_MS) {
      lastPing = lastActivity;
      refresh().catch(() => {});
    }
  }

  function checkIdle() {
    if (status && status.authenticated && Date.now() - lastActivity > IDLE_LOCK_MS) lock();
  }

  function startIdleWatch() {
    if (idleTimer) return;
    ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach((ev) =>
      document.addEventListener(ev, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });
    idleTimer = setInterval(checkIdle, 30 * 1000);
  }

  /* ── actions ── */
  async function submitLogin(event) {
    event.preventDefault();
    busy('auth-login', true);
    try {
      const password  = $('auth-pass').value;
      const newStatus = await call('login', 'POST', {
        username: $('auth-user').value.trim(),
        password,
      });
      if (!newStatus.pinSet && !localStorage.getItem(SKIP_PIN_KEY)) {
        status = newStatus;
        loginPassword = password;
        show('setpin');
      } else {
        signedIn(newStatus);
      }
    } catch (err) {
      setError(err.message);
      $('auth-pass').value = '';
    } finally {
      busy('auth-login', false);
      if (waiting) $('auth-pass').focus();
    }
  }

  async function submitPin() {
    const input = $('auth-pin-input');
    busy('auth-pin', true);
    try {
      signedIn(await call('unlock', 'POST', { pin: input.value }));
    } catch (err) {
      if (err.data && err.data.needPassword) {
        status.pinReady = false;
        show('login');
      }
      setError(err.message);
      input.value = '';
      renderPinDots();
    } finally {
      busy('auth-pin', false);
      if (waiting && mode === 'pin') input.focus();
    }
  }

  /* ── "Set a PIN" offer right after password login ── */
  async function submitNewPin(event) {
    event.preventDefault();
    const pin = $('auth-new-pin').value;
    if (!/^\d{4,6}$/.test(pin))            { setError('PIN must be 4 to 6 digits'); return; }
    if (pin !== $('auth-new-pin2').value)  { setError('PINs do not match'); return; }
    busy('auth-setpin', true);
    try {
      await call('pin', 'PUT', { pin, password: loginPassword });
      loginPassword = null;
      signedIn(await refresh());
      toast('PIN set ✓ — next time just enter your PIN');
    } catch (err) {
      setError(err.message);
    } finally {
      busy('auth-setpin', false);
    }
  }

  function skipNewPin() {
    localStorage.setItem(SKIP_PIN_KEY, '1');
    loginPassword = null;
    signedIn(status);
  }

  function onPinInput() {
    const input = $('auth-pin-input');
    input.value = input.value.replace(/\D/g, '');
    renderPinDots();
    if (status.pinLength && input.value.length === status.pinLength) submitPin();
  }

  /** Lock now: keeps this device trusted so the PIN works; reload wipes data from memory. */
  async function lock() {
    await call('lock', 'POST').catch(() => {});
    location.reload();
  }

  async function logout() {
    await call('logout', 'POST').catch(() => {});
    location.reload();
  }

  async function logoutAll() {
    if (!confirm('Sign out on every device? You will need your password everywhere, including here.')) return;
    await call('logout-all', 'POST').catch(() => {});
    location.reload();
  }

  /* ── Settings → Security ── */
  function renderSettings() {
    if (!status || !status.authenticated) return;
    $('sec-user').textContent = status.username;
    $('sec-pin-state').textContent = status.pinSet ? 'PIN is set' : 'No PIN set';
    $('sec-pin-state').style.color = status.pinSet ? 'var(--acc)' : 'var(--txt3)';
    $('sec-pin-remove').style.display = status.pinSet ? '' : 'none';
    $('sec-pin-save').textContent = status.pinSet ? 'Change PIN' : 'Set PIN';
  }

  async function savePin() {
    const pin     = $('sec-pin').value;
    const pin2    = $('sec-pin2').value;
    const password = $('sec-pass').value;
    if (!/^\d{4,6}$/.test(pin)) { toast('PIN must be 4 to 6 digits', 'error'); return; }
    if (pin !== pin2)            { toast('PINs do not match', 'error'); return; }
    if (!password)               { toast('Enter your password to confirm', 'error'); return; }
    try {
      await call('pin', 'PUT', { pin, password });
      ['sec-pin', 'sec-pin2', 'sec-pass'].forEach((id) => { $(id).value = ''; });
      await refresh();
      renderSettings();
      localStorage.removeItem(SKIP_PIN_KEY);
      toast('PIN saved ✓');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function removePin() {
    if (!confirm('Remove your PIN? You will need your password to unlock.')) return;
    try {
      await call('pin', 'DELETE');
      await refresh();
      renderSettings();
      toast('PIN removed');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return {
    /** Resolves once signed in; shows the lock screen first if needed. */
    async ensure() {
      await refresh();
      if (status.authenticated) { signedIn(status); return; }
      return prompt();
    },

    /** Called by DB when the server answers 401 (session expired mid-use). */
    async handleUnauthorized() {
      await refresh();
      if (status.authenticated) return;
      return prompt();
    },

    submitLogin, submitPin, onPinInput, submitNewPin, skipNewPin,
    usePassword() { show('login'); },
    usePin()      { show('pin'); },
    lock, logout, logoutAll,
    renderSettings, savePin, removePin,
  };
})();
