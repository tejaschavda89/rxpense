/* ═══════════════════════════════════════════
   server/server.js — Local API + static file server

   Zero external dependencies: uses Node's built-in
   `http` module for the server and `node:sqlite` (via
   ./db.js) for persistence. Run with:

     node server/server.js

   Then open http://localhost:5174 in your browser.
   ═══════════════════════════════════════════ */

const http  = require('node:http');
const path  = require('node:path');
const fs    = require('node:fs');
const { URL } = require('node:url');

const Store = require('./db');
const Auth  = require('./auth');

const PORT      = process.env.PORT || 5174;
const ROOT_DIR  = path.join(__dirname, '..');

// Only the frontend is public; server code, the database and dotfiles are never served.
const PUBLIC_PATH = /^\/(index\.html)?$|^\/(css|js)\/[\w./-]+$/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
};

/* ── helpers ── */
function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 5 * 1024 * 1024) { req.destroy(); reject(new Error('Body too large')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve(null);
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

/* ── static file serving (sandboxed to ROOT_DIR) ── */
function serveStatic(req, res, pathname) {
  if (!PUBLIC_PATH.test(pathname)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return;
  }
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(ROOT_DIR, rel));

  // Prevent path traversal outside the project root
  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

/* ── API routing ── */
async function handleApi(req, res, pathname) {
  const segs = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [resource, key] = segs;

  try {
    /* health check */
    if (resource === 'health') {
      return sendJSON(res, 200, { ok: true });
    }

    /* login / PIN / logout — reachable without a session */
    if (resource === 'auth') {
      return await Auth.handleAuth(req, res, key, { sendJSON, readBody });
    }

    /* every other endpoint needs a signed-in session */
    if (!Auth.isConfigured()) {
      return sendJSON(res, 503, { error: 'Login is not set up: set APP_USERNAME and APP_PASSWORD env vars.' });
    }
    if (!(await Auth.authenticate(req, res))) {
      return sendJSON(res, 401, { error: 'Not signed in' });
    }

    /* ── /api/expenses ── */
    if (resource === 'expenses') {
      if (!key) {
        if (req.method === 'GET')    return sendJSON(res, 200, await Store.listExpenses());
        if (req.method === 'DELETE') { await Store.clearExpenses(); return sendJSON(res, 204, null); }
      } else {
        const id = decodeURIComponent(key);
        if (req.method === 'GET') {
          const exp = await Store.getExpense(id);
          return exp ? sendJSON(res, 200, exp) : sendJSON(res, 404, null);
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const body = await readBody(req);
          if (!body || !body.id) return sendJSON(res, 400, { error: 'Expense payload requires an id' });
          return sendJSON(res, 200, await Store.putExpense(body));
        }
        if (req.method === 'DELETE') {
          await Store.deleteExpense(id);
          return sendJSON(res, 204, null);
        }
      }
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }

    /* ── /api/incomes ── */
    if (resource === 'incomes') {
      if (!key) {
        if (req.method === 'GET')    return sendJSON(res, 200, await Store.listIncomes());
        if (req.method === 'DELETE') { await Store.clearIncomes(); return sendJSON(res, 204, null); }
      } else {
        const id = decodeURIComponent(key);
        if (req.method === 'GET') {
          const inc = await Store.getIncome(id);
          return inc ? sendJSON(res, 200, inc) : sendJSON(res, 404, null);
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const body = await readBody(req);
          if (!body || !body.id) return sendJSON(res, 400, { error: 'Income payload requires an id' });
          return sendJSON(res, 200, await Store.putIncome(body));
        }
        if (req.method === 'DELETE') {
          await Store.deleteIncome(id);
          return sendJSON(res, 204, null);
        }
      }
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }

    /* ── /api/meta ── */
    if (resource === 'meta') {
      if (!key) {
        if (req.method === 'DELETE') { await Store.clearMeta(); return sendJSON(res, 204, null); }
      } else {
        const k = decodeURIComponent(key);
        if (req.method === 'GET') {
          const value = await Store.getMeta(k);
          return value === null ? sendJSON(res, 404, null) : sendJSON(res, 200, { key: k, value });
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const body = await readBody(req);
          if (!body || !('value' in body)) return sendJSON(res, 400, { error: 'Meta payload requires a value' });
          await Store.putMeta(k, body.value);
          return sendJSON(res, 200, { key: k, value: body.value });
        }
        if (req.method === 'DELETE') {
          await Store.putMeta(k, null);
          return sendJSON(res, 204, null);
        }
      }
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }

    return sendJSON(res, 404, { error: 'Unknown API resource' });
  } catch (err) {
    sendJSON(res, 500, { error: err.message || 'Internal server error' });
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURI(url.pathname);

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname);
  } else {
    serveStatic(req, res, pathname);
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`₹xpense running at http://localhost:${PORT}`);
    console.log(process.env.TURSO_URL ? 'Data stored in Turso' : 'Data stored locally in server/data/rxpense.sqlite');
    if (!Auth.isConfigured()) console.warn('⚠ APP_USERNAME / APP_PASSWORD are not set — the app will refuse all logins.');
  });
}

module.exports = { handleApi };
