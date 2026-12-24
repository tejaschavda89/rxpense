/* ═══════════════════════════════════════════
   server/auth.js — Login, PIN unlock and sessions

   Single-user auth for the whole API:
   - Credentials come from env vars APP_USERNAME / APP_PASSWORD,
     so nobody can "claim" the app through a public signup screen.
   - A password login issues two HttpOnly cookies:
       rx_session — short sliding session (expires after inactivity)
       rx_device  — long-lived "trusted device" marker
   - With a PIN set, a trusted device can start a new session with
     just the PIN. Too many wrong PINs revoke every device, so the
     password is needed again.
   - Tokens are HMAC-signed (stateless, works on serverless) and carry
     an epoch; bumping the epoch signs out every device at once.
   ═══════════════════════════════════════════ */

const crypto = require('node:crypto');
const Store  = require('./db');

const SESSION_IDLE_MS    = 30 * 60 * 1000;            // session ends after 30 min without API calls
const DEVICE_TTL_MS      = 30 * 24 * 60 * 60 * 1000;  // PIN unlock allowed for 30 days after a password login
const MAX_PASSWORD_FAILS = 5;
const PASSWORD_LOCK_MS   = 15 * 60 * 1000;
const MAX_PIN_FAILS      = 5;
const PIN_PATTERN        = /^\d{4,6}$/;

const SESSION_COOKIE = 'rx_session';
const DEVICE_COOKIE  = 'rx_device';

function isConfigured() {
  return Boolean(process.env.APP_USERNAME && process.env.APP_PASSWORD);
}

/* ── persisted auth state ── */
async function getState(key, fallback) {
  const value = await Store.getAuth(key);
  return value === null ? fallback : value;
}

let cachedSecret = null;
async function signingSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  // Insert-if-absent then re-read, so concurrent cold starts agree on one secret.
  await Store.addAuthIfAbsent('secret', crypto.randomBytes(32).toString('hex'));
  cachedSecret = await Store.getAuth('secret');
  return cachedSecret;
}

const currentEpoch = () => getState('epoch', 0);

async function revokeAllDevices() {
  await Store.putAuth('epoch', (await currentEpoch()) + 1);
}

/* ── hashing ── */
function safeEqual(a, b) {
  // Hash first so lengths match and comparison time leaks nothing.
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

/* ── signed tokens ── */
async function mac(body) {
  return crypto.createHmac('sha256', await signingSecret()).update(body).digest();
}

async function signToken(type, ttlMs) {
  const payload = { t: type, exp: Date.now() + ttlMs, e: await currentEpoch() };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${(await mac(body)).toString('base64url')}`;
}

async function verifyToken(token, type) {
  if (typeof token !== 'string') return false;
  const [body, sig] = token.split('.');
  if (!body || !sig) return false;

  const expected = await mac(body);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return false;

  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); }
  catch { return false; }

  return payload.t === type
    && typeof payload.exp === 'number' && payload.exp > Date.now()
    && payload.e === await currentEpoch();
}

/* ── cookies ── */
function readCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(req, res, name, value, maxAgeMs) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket?.encrypted;
  const cookie = [
    `${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`, secure && 'Secure',
  ].filter(Boolean).join('; ');
  const prev = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [].concat(prev, cookie));
}

async function issueSession(req, res) {
  setCookie(req, res, SESSION_COOKIE, await signToken('session', SESSION_IDLE_MS), SESSION_IDLE_MS);
}

async function issueDevice(req, res) {
  setCookie(req, res, DEVICE_COOKIE, await signToken('device', DEVICE_TTL_MS), DEVICE_TTL_MS);
}

function clearCookies(req, res, { device }) {
  setCookie(req, res, SESSION_COOKIE, '', 0);
  if (device) setCookie(req, res, DEVICE_COOKIE, '', 0);
}

/* ── checks ── */
const hasSession = (req) => verifyToken(readCookies(req)[SESSION_COOKIE], 'session');
const hasDevice  = (req) => verifyToken(readCookies(req)[DEVICE_COOKIE], 'device');

/** True if the request carries a valid session; slides its expiry forward. */
async function authenticate(req, res) {
  if (!isConfigured() || !(await hasSession(req))) return false;
  await issueSession(req, res);
  return true;
}

/** Checks the password with lockout. Returns null on success, else { status, error }. */
async function checkPassword(username, password) {
  const lockedUntil = await getState('pw_locked_until', 0);
  if (lockedUntil > Date.now()) {
    const mins = Math.ceil((lockedUntil - Date.now()) / 60000);
    return { status: 429, error: `Too many failed attempts. Try again in ${mins} min.` };
  }

  // Evaluate both comparisons so timing doesn't reveal which one failed.
  const userOk = safeEqual(username ?? '', process.env.APP_USERNAME);
  const passOk = safeEqual(password ?? '', process.env.APP_PASSWORD);
  if (userOk && passOk) {
    await Store.putAuth('pw_fails', 0);
    return null;
  }

  const fails = (await getState('pw_fails', 0)) + 1;
  if (fails >= MAX_PASSWORD_FAILS) {
    await Store.putAuth('pw_locked_until', Date.now() + PASSWORD_LOCK_MS);
    await Store.putAuth('pw_fails', 0);
    return { status: 429, error: `Too many failed attempts. Try again in ${PASSWORD_LOCK_MS / 60000} min.` };
  }
  await Store.putAuth('pw_fails', fails);
  return { status: 401, error: 'Wrong username or password' };
}

async function statusFor(req, authenticated) {
  const pin = await getState('pin', null);
  const deviceTrusted = await hasDevice(req);
  const pinReady = Boolean(pin && deviceTrusted);
  return {
    configured: isConfigured(),
    authenticated,
    username:  authenticated ? process.env.APP_USERNAME : undefined,
    pinSet:    authenticated ? Boolean(pin) : undefined,
    pinReady,
    pinLength: pinReady ? pin.digits : undefined,
  };
}

/* ── /api/auth/<action> ── */
async function handleAuth(req, res, action, { sendJSON, readBody }) {
  if (action === 'status' && req.method === 'GET') {
    if (!isConfigured()) return sendJSON(res, 200, { configured: false, authenticated: false });
    return sendJSON(res, 200, await statusFor(req, await authenticate(req, res)));
  }

  if (!isConfigured()) {
    return sendJSON(res, 503, { error: 'Login is not set up: set APP_USERNAME and APP_PASSWORD env vars.' });
  }
  if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'DELETE') {
    return sendJSON(res, 405, { error: 'Method not allowed' });
  }

  /* password login */
  if (action === 'login' && req.method === 'POST') {
    const body = (await readBody(req)) || {};
    const failure = await checkPassword(body.username, body.password);
    if (failure) return sendJSON(res, failure.status, { error: failure.error });
    await issueSession(req, res);
    await issueDevice(req, res);
    return sendJSON(res, 200, await statusFor(req, true));
  }

  /* PIN unlock on a trusted device */
  if (action === 'unlock' && req.method === 'POST') {
    const pin = await getState('pin', null);
    if (!pin || !(await hasDevice(req))) {
      return sendJSON(res, 401, { error: 'Sign in with your password on this device first.', needPassword: true });
    }
    const body = (await readBody(req)) || {};
    if (typeof body.pin === 'string' && safeEqual(hashPin(body.pin, pin.salt), pin.hash)) {
      await Store.putAuth('pin_fails', 0);
      await issueSession(req, res);
      await issueDevice(req, res);
      return sendJSON(res, 200, await statusFor(req, true));
    }

    const fails = (await getState('pin_fails', 0)) + 1;
    if (fails >= MAX_PIN_FAILS) {
      await Store.putAuth('pin_fails', 0);
      await revokeAllDevices();
      clearCookies(req, res, { device: true });
      return sendJSON(res, 401, { error: 'Too many wrong PINs. Sign in with your password.', needPassword: true });
    }
    await Store.putAuth('pin_fails', fails);
    const left = MAX_PIN_FAILS - fails;
    return sendJSON(res, 401, { error: `Wrong PIN — ${left} attempt${left === 1 ? '' : 's'} left` });
  }

  /* lock: end the session but keep the device trusted (PIN unlock still works) */
  if (action === 'lock' && req.method === 'POST') {
    clearCookies(req, res, { device: false });
    return sendJSON(res, 200, { ok: true });
  }

  /* sign out of this device */
  if (action === 'logout' && req.method === 'POST') {
    clearCookies(req, res, { device: true });
    return sendJSON(res, 200, { ok: true });
  }

  /* everything below needs a signed-in session */
  if (!(await authenticate(req, res))) return sendJSON(res, 401, { error: 'Not signed in' });

  /* sign out everywhere */
  if (action === 'logout-all' && req.method === 'POST') {
    await revokeAllDevices();
    clearCookies(req, res, { device: true });
    return sendJSON(res, 200, { ok: true });
  }

  /* set / change PIN (password required) */
  if (action === 'pin' && req.method === 'PUT') {
    const body = (await readBody(req)) || {};
    if (typeof body.pin !== 'string' || !PIN_PATTERN.test(body.pin)) {
      return sendJSON(res, 400, { error: 'PIN must be 4 to 6 digits' });
    }
    const failure = await checkPassword(process.env.APP_USERNAME, body.password);
    if (failure) return sendJSON(res, failure.status, { error: failure.status === 401 ? 'Wrong password' : failure.error });

    const salt = crypto.randomBytes(16).toString('hex');
    await Store.putAuth('pin', { salt, hash: hashPin(body.pin, salt), digits: body.pin.length });
    await Store.putAuth('pin_fails', 0);
    await issueDevice(req, res);
    return sendJSON(res, 200, { ok: true });
  }

  /* remove PIN */
  if (action === 'pin' && req.method === 'DELETE') {
    await Store.putAuth('pin', null);
    return sendJSON(res, 200, { ok: true });
  }

  return sendJSON(res, 404, { error: 'Unknown auth action' });
}

module.exports = { isConfigured, authenticate, handleAuth };
