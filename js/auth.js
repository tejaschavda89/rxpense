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
    let res;
    try {
      res = await fetch('/api/auth/' + action, {
        method,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error('No connection. Check your internet and try again.');
    }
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
      const n = status.pinLength;
      $('auth-pin-sub').textContent = n ? `Enter your ${n}-digit PIN to unlock` : 'Enter your PIN to unlock';
      unlockPad.configure({ slots: n || 4, min: n || 4, max: n || 6, autoLen: n || 0 });
    }
    if (mode === 'setpin') setPinStep(1);
  }

  function hide() {
    $('auth-ov').classList.add('hide');
  }

  function setError(msg) {
    $('auth-error-login').textContent = mode === 'login' ? msg : '';
  }

  /** Disable a form while it submits; its main button shows a spinner. */
  function busy(formId, on, label = 'Please wait…') {
    const form = $(formId);
    form.querySelectorAll('button, input').forEach((el) => { el.disabled = on; });
    const btn = form.querySelector('.auth-submit');
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.innerHTML;
      btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>${label}`;
    } else if (btn.dataset.label) {
      btn.innerHTML = btn.dataset.label;
    }
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ── PIN pad: dots + on-screen keypad (a physical keyboard works too) ── */
  function createPad(el, onSubmit) {
    const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'enter'];
    el.innerHTML = `
      <div class="pp-dots" aria-hidden="true"></div>
      <div class="pp-status" role="status" aria-live="polite"></div>
      <div class="pp-keys">${KEYS.map((k) =>
        k === 'del'   ? '<button type="button" class="pp-key ghost" data-k="del" aria-label="Delete last digit">⌫</button>' :
        k === 'enter' ? '<button type="button" class="pp-key enter" data-k="enter" aria-label="Enter">→</button>' :
                        `<button type="button" class="pp-key" data-k="${k}">${k}</button>`).join('')}
      </div>`;
    const dots   = el.querySelector('.pp-dots');
    const note   = el.querySelector('.pp-status');
    const enter  = el.querySelector('[data-k=enter]');
    const keys   = el.querySelectorAll('.pp-key');
    let value = '', min = 4, max = 6, autoLen = 0, hint = '', locked = false;

    function update() {
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i < value.length));
      enter.disabled = locked || value.length < min;
    }
    function setNote(text, kind = '') {
      note.textContent = text;
      note.className = 'pp-status' + (kind ? ' ' + kind : '');
    }
    function clearError() {
      if (!el.classList.contains('is-error')) return;
      el.classList.remove('is-error');
      setNote(hint);
    }
    function press(k) {
      if (locked) return;
      if (k === 'enter') { if (value.length >= min) onSubmit(value); return; }
      clearError();
      if (k === 'del') value = value.slice(0, -1);
      else if (value.length < max) value += k;
      update();
      if (autoLen && value.length === autoLen) { locked = true; setTimeout(() => { locked = false; onSubmit(value); }, 140); }
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (b) press(b.dataset.k);
    });

    return {
      press,
      configure(opts) {
        ({ min = 4, max = 6, autoLen = 0, hint = '' } = opts);
        value = ''; locked = false;
        el.classList.remove('is-error', 'is-busy', 'is-ok');
        keys.forEach((b) => { b.disabled = false; });
        enter.textContent = '→';
        dots.innerHTML = Array.from({ length: opts.slots }, (_, i) =>
          `<span class="pp-dot${i >= min ? ' opt' : ''}" style="--i:${i}"></span>`).join('');
        setNote(hint);
        update();
      },
      flash(k) {
        const b = el.querySelector(`[data-k="${k}"]`);
        if (!b) return;
        b.classList.add('pressed');
        setTimeout(() => b.classList.remove('pressed'), 110);
      },
      busy(text) {
        locked = true;
        el.classList.add('is-busy');
        keys.forEach((b) => { b.disabled = true; });
        enter.innerHTML = '<span class="btn-spinner" aria-hidden="true"></span>';
        setNote(text, 'busy');
      },
      error(text) {
        locked = false;
        el.classList.remove('is-busy', 'is-error');
        void el.offsetWidth;                 // restart the shake animation
        el.classList.add('is-error');
        keys.forEach((b) => { b.disabled = false; });
        enter.textContent = '→';
        setNote(text, 'error');
        if (navigator.vibrate) navigator.vibrate(120);
        setTimeout(() => { value = ''; update(); }, 450);
      },
      ok(text) {
        el.classList.remove('is-busy');
        el.classList.add('is-ok');
        enter.textContent = '✓';
        setNote(text, 'ok');
      },
      note: setNote,
    };
  }

  const unlockPad = createPad($('pad-unlock'), submitPin);
  const setPad    = createPad($('pad-setpin'), submitNewPin);

  document.addEventListener('keydown', (e) => {
    if ($('auth-ov').classList.contains('hide')) return;
    const pad = mode === 'pin' ? unlockPad : mode === 'setpin' ? setPad : null;
    if (!pad || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : e.key === 'Enter' ? 'enter' : null;
    if (!k) return;
    e.preventDefault();
    pad.flash(k);
    pad.press(k);
  });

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
    busy('auth-login', true, 'Signing in…');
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

  async function submitPin(pin) {
    unlockPad.busy('Checking your PIN…');
    try {
      const newStatus = await call('unlock', 'POST', { pin });
      unlockPad.ok('Unlocked — welcome back!');
      await wait(450);
      signedIn(newStatus);
    } catch (err) {
      if (err.data && err.data.needPassword) {
        status.pinReady = false;
        show('login');
        setError(err.message);
        return;
      }
      unlockPad.error(err.message);
    }
  }

  /* ── "Set a PIN" offer right after password login: create, then confirm ── */
  let firstPin = null;

  function setPinStep(step) {
    $('setpin-step2').classList.toggle('on', step === 2);
    const alt = $('setpin-alt');
    if (step === 1) {
      firstPin = null;
      $('setpin-title').textContent = 'Create a quick PIN';
      $('setpin-sub').textContent   = 'Choose 4–6 digits to unlock faster next time.';
      setPad.configure({ slots: 6, min: 4, max: 6, hint: 'Tap → when you’re done' });
      alt.textContent = 'Not now';
      alt.onclick = skipNewPin;
    } else {
      $('setpin-title').textContent = 'Confirm your PIN';
      $('setpin-sub').textContent   = `Enter the same ${firstPin.length} digits once more.`;
      setPad.configure({ slots: firstPin.length, min: firstPin.length, max: firstPin.length, autoLen: firstPin.length });
      alt.textContent = 'Start over';
      alt.onclick = () => setPinStep(1);
    }
  }

  async function submitNewPin(pin) {
    if (!firstPin) { firstPin = pin; setPinStep(2); return; }

    if (pin !== firstPin) {
      setPad.error('PINs didn’t match');
      await wait(900);
      setPinStep(1);
      setPad.note('They didn’t match — please choose your PIN again', 'error');
      return;
    }

    setPad.busy('Saving your PIN…');
    try {
      await call('pin', 'PUT', { pin, password: loginPassword });
      loginPassword = null;
      setPad.ok('PIN saved! Next time just tap it in.');
      await wait(800);
      signedIn(await refresh());
    } catch (err) {
      setPad.error(err.message);
    }
  }

  function skipNewPin() {
    localStorage.setItem(SKIP_PIN_KEY, '1');
    loginPassword = null;
    signedIn(status);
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

    submitLogin, skipNewPin,
    usePassword() { show('login'); },
    usePin()      { show('pin'); },
    lock, logout, logoutAll,
    renderSettings, savePin, removePin,
  };
})();
