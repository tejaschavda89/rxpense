/* ═══════════════════════════════════════════
   server/db.js — SQLite storage layer

   With TURSO_URL set (e.g. on Vercel) data lives in
   Turso; otherwise in the local file
   server/data/rxpense.sqlite via `node:sqlite`.
   ═══════════════════════════════════════════ */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS expenses (
    id        TEXT PRIMARY KEY,
    amount    REAL    NOT NULL,
    date      TEXT    NOT NULL,
    ym        TEXT    NOT NULL,
    year      TEXT    NOT NULL,
    category  TEXT    NOT NULL,
    note      TEXT    NOT NULL,
    extra     TEXT    DEFAULT '',
    created   INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
  CREATE INDEX IF NOT EXISTS idx_expenses_ym   ON expenses(ym);
  CREATE INDEX IF NOT EXISTS idx_expenses_year ON expenses(year);

  CREATE TABLE IF NOT EXISTS incomes (
    id       TEXT PRIMARY KEY,
    amount   REAL    NOT NULL,
    date     TEXT    NOT NULL,
    ym       TEXT    NOT NULL,
    year     TEXT    NOT NULL,
    source   TEXT    NOT NULL DEFAULT 'Other',
    note     TEXT    NOT NULL DEFAULT '',
    created  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_incomes_date ON incomes(date);
  CREATE INDEX IF NOT EXISTS idx_incomes_ym   ON incomes(ym);

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Login state (signing secret, PIN hash, failed-attempt counters).
  -- Kept apart from meta so it is never exposed or wiped through /api/meta.
  CREATE TABLE IF NOT EXISTS auth (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

function expenseParams(exp) {
  return {
    id:       exp.id,
    amount:   Number(exp.amount),
    date:     exp.date,
    ym:       exp.ym,
    year:     String(exp.year),
    category: exp.category,
    note:     exp.note,
    extra:    exp.extra || '',
    created:  Number(exp.created) || Date.now(),
  };
}

function incomeParams(inc) {
  return {
    id:      inc.id,
    amount:  Number(inc.amount),
    date:    inc.date,
    ym:      inc.ym,
    year:    String(inc.year),
    source:  inc.source || 'Other',
    note:    inc.note || '',
    created: Number(inc.created) || Date.now(),
  };
}

const SQL = {
  allExpenses:   'SELECT * FROM expenses ORDER BY date DESC, created DESC',
  getExpense:    'SELECT * FROM expenses WHERE id = ?',
  upsertExpense: `
    INSERT INTO expenses (id, amount, date, ym, year, category, note, extra, created)
    VALUES (@id, @amount, @date, @ym, @year, @category, @note, @extra, @created)
    ON CONFLICT(id) DO UPDATE SET
      amount=@amount, date=@date, ym=@ym, year=@year,
      category=@category, note=@note, extra=@extra, created=@created
  `,
  deleteExpense: 'DELETE FROM expenses WHERE id = ?',
  clearExpenses: 'DELETE FROM expenses',

  allIncomes:   'SELECT * FROM incomes ORDER BY date DESC, created DESC',
  getIncome:    'SELECT * FROM incomes WHERE id = ?',
  upsertIncome: `
    INSERT INTO incomes (id, amount, date, ym, year, source, note, created)
    VALUES (@id, @amount, @date, @ym, @year, @source, @note, @created)
    ON CONFLICT(id) DO UPDATE SET
      amount=@amount, date=@date, ym=@ym, year=@year,
      source=@source, note=@note, created=@created
  `,
  deleteIncome: 'DELETE FROM incomes WHERE id = ?',
  clearIncomes: 'DELETE FROM incomes',

  getMeta:    'SELECT * FROM meta WHERE key = ?',
  upsertMeta: `
    INSERT INTO meta (key, value) VALUES (@key, @value)
    ON CONFLICT(key) DO UPDATE SET value=@value
  `,
  clearMeta: 'DELETE FROM meta',

  getAuth:    'SELECT * FROM auth WHERE key = ?',
  upsertAuth: `
    INSERT INTO auth (key, value) VALUES (@key, @value)
    ON CONFLICT(key) DO UPDATE SET value=@value
  `,
  insertAuthIfAbsent: `
    INSERT INTO auth (key, value) VALUES (@key, @value)
    ON CONFLICT(key) DO NOTHING
  `,
};

/* ── Turso (cloud) store — used when TURSO_URL is set, e.g. on Vercel ── */
function createTursoStore() {
  // Talks to Turso's HTTP API with built-in fetch, so nothing has to be npm-installed on Vercel.
  const endpoint = process.env.TURSO_URL.trim().replace(/^libsql:\/\//, 'https://').replace(/\/$/, '') + '/v2/pipeline';
  const token = process.env.TURSO_TOKEN.trim();

  const encode = (v) => {
    if (v === null || v === undefined) return { type: 'null' };
    if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
    return { type: 'text', value: String(v) };
  };
  const decode = (c) => (c.type === 'integer' ? Number(c.value) : c.type === 'null' ? null : c.value);

  async function pipeline(request) {
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [request, { type: 'close' }] }),
    });
    if (!r.ok) throw new Error(`Turso HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const result = (await r.json()).results[0];
    if (result.type === 'error') throw new Error(`Turso: ${result.error.message}`);
    return result.response;
  }

  // Lazy so a bad URL/token surfaces as a request error instead of crashing the function at load.
  let ready = null;

  // Turns "@name" placeholders into numbered "?N" so positional args work (names may repeat).
  function bind(sql, params) {
    const order = [];
    const text = sql.replace(/@(\w+)/g, (_, name) => {
      if (!order.includes(name)) order.push(name);
      return '?' + (order.indexOf(name) + 1);
    });
    return { sql: text, args: order.map((n) => params[n]) };
  }

  async function run(sql, args = []) {
    if (!ready) ready = pipeline({ type: 'sequence', sql: SCHEMA }).catch((err) => { ready = null; throw err; });
    await ready;
    const stmt = Array.isArray(args) ? { sql, args } : bind(sql, args);
    const res = await pipeline({ type: 'execute', stmt: { sql: stmt.sql, args: stmt.args.map(encode) } });
    const cols = res.result.cols.map((c) => c.name);
    return { rows: res.result.rows.map((row) => Object.fromEntries(row.map((c, i) => [cols[i], decode(c)]))) };
  }

  return {
    async listExpenses() { return (await run(SQL.allExpenses)).rows.map(rowToExpense); },
    async getExpense(id) {
      const row = (await run(SQL.getExpense, [id])).rows[0];
      return row ? rowToExpense(row) : null;
    },
    async putExpense(exp) {
      await run(SQL.upsertExpense, expenseParams(exp));
      return this.getExpense(exp.id);
    },
    async deleteExpense(id) { await run(SQL.deleteExpense, [id]); },
    async clearExpenses()   { await run(SQL.clearExpenses); },

    async listIncomes() { return (await run(SQL.allIncomes)).rows.map(rowToIncome); },
    async getIncome(id) {
      const row = (await run(SQL.getIncome, [id])).rows[0];
      return row ? rowToIncome(row) : null;
    },
    async putIncome(inc) {
      await run(SQL.upsertIncome, incomeParams(inc));
      return this.getIncome(inc.id);
    },
    async deleteIncome(id) { await run(SQL.deleteIncome, [id]); },
    async clearIncomes()   { await run(SQL.clearIncomes); },

    async getMeta(key) {
      const row = (await run(SQL.getMeta, [key])).rows[0];
      return row ? JSON.parse(row.value) : null;
    },
    async putMeta(key, value) {
      await run(SQL.upsertMeta, { key, value: JSON.stringify(value) });
      return value;
    },
    async clearMeta() { await run(SQL.clearMeta); },

    async getAuth(key) {
      const row = (await run(SQL.getAuth, [key])).rows[0];
      return row ? JSON.parse(row.value) : null;
    },
    async putAuth(key, value) { await run(SQL.upsertAuth, { key, value: JSON.stringify(value) }); },
    async addAuthIfAbsent(key, value) { await run(SQL.insertAuthIfAbsent, { key, value: JSON.stringify(value) }); },
  };
}

/* ── Local file store — server/data/rxpense.sqlite ── */
function createLocalStore() {
  const path = require('node:path');
  const fs   = require('node:fs');
  const { DatabaseSync } = require('node:sqlite');

  const DATA_DIR = path.join(__dirname, 'data');
  const DB_FILE  = path.join(DATA_DIR, 'rxpense.sqlite');
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  const db = new DatabaseSync(DB_FILE);
  // WAL mode lets concurrent reads/writes coexist without "database is locked" errors.
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);

  const stmts = Object.fromEntries(Object.entries(SQL).map(([k, sql]) => [k, db.prepare(sql)]));

  return {
    listExpenses() { return stmts.allExpenses.all().map(rowToExpense); },
    getExpense(id) {
      const row = stmts.getExpense.get(id);
      return row ? rowToExpense(row) : null;
    },
    putExpense(exp) {
      stmts.upsertExpense.run(expenseParams(exp));
      return this.getExpense(exp.id);
    },
    deleteExpense(id) { stmts.deleteExpense.run(id); },
    clearExpenses()   { stmts.clearExpenses.run(); },

    listIncomes() { return stmts.allIncomes.all().map(rowToIncome); },
    getIncome(id) {
      const row = stmts.getIncome.get(id);
      return row ? rowToIncome(row) : null;
    },
    putIncome(inc) {
      stmts.upsertIncome.run(incomeParams(inc));
      return this.getIncome(inc.id);
    },
    deleteIncome(id) { stmts.deleteIncome.run(id); },
    clearIncomes()   { stmts.clearIncomes.run(); },

    getMeta(key) {
      const row = stmts.getMeta.get(key);
      return row ? JSON.parse(row.value) : null;
    },
    putMeta(key, value) {
      stmts.upsertMeta.run({ key, value: JSON.stringify(value) });
      return value;
    },
    clearMeta() { stmts.clearMeta.run(); },

    getAuth(key) {
      const row = stmts.getAuth.get(key);
      return row ? JSON.parse(row.value) : null;
    },
    putAuth(key, value) { stmts.upsertAuth.run({ key, value: JSON.stringify(value) }); },
    addAuthIfAbsent(key, value) { stmts.insertAuthIfAbsent.run({ key, value: JSON.stringify(value) }); },
  };
}

function rowToExpense(row) {
  return {
    id:       row.id,
    amount:   row.amount,
    date:     row.date,
    ym:       row.ym,
    year:     row.year,
    category: row.category,
    note:     row.note,
    extra:    row.extra,
    created:  row.created,
  };
}

function rowToIncome(row) {
  return {
    id:      row.id,
    amount:  row.amount,
    date:    row.date,
    ym:      row.ym,
    year:    row.year,
    source:  row.source,
    note:    row.note,
    created: row.created,
  };
}

module.exports = process.env.TURSO_URL ? createTursoStore() : createLocalStore();
