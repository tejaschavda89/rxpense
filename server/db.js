/* ═══════════════════════════════════════════
   server/db.js — SQLite storage layer (local file DB)

   Uses Node's built-in `node:sqlite` (no external
   dependencies, no native build step). The database
   file lives at server/data/rxpense.sqlite and
   persists across restarts.
   ═══════════════════════════════════════════ */

const path = require('node:path');
const fs   = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE  = path.join(DATA_DIR, 'rxpense.sqlite');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);

// WAL mode lets concurrent reads/writes from the same process coexist
// without "database is locked" errors under load.
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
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
`);

const stmts = {
  allExpenses:    db.prepare('SELECT * FROM expenses ORDER BY date DESC, created DESC'),
  getExpense:     db.prepare('SELECT * FROM expenses WHERE id = ?'),
  upsertExpense:  db.prepare(`
    INSERT INTO expenses (id, amount, date, ym, year, category, note, extra, created)
    VALUES (@id, @amount, @date, @ym, @year, @category, @note, @extra, @created)
    ON CONFLICT(id) DO UPDATE SET
      amount=@amount, date=@date, ym=@ym, year=@year,
      category=@category, note=@note, extra=@extra, created=@created
  `),
  deleteExpense:  db.prepare('DELETE FROM expenses WHERE id = ?'),
  clearExpenses:  db.prepare('DELETE FROM expenses'),

  allIncomes:   db.prepare('SELECT * FROM incomes ORDER BY date DESC, created DESC'),
  getIncome:    db.prepare('SELECT * FROM incomes WHERE id = ?'),
  upsertIncome: db.prepare(`
    INSERT INTO incomes (id, amount, date, ym, year, source, note, created)
    VALUES (@id, @amount, @date, @ym, @year, @source, @note, @created)
    ON CONFLICT(id) DO UPDATE SET
      amount=@amount, date=@date, ym=@ym, year=@year,
      source=@source, note=@note, created=@created
  `),
  deleteIncome:  db.prepare('DELETE FROM incomes WHERE id = ?'),
  clearIncomes:  db.prepare('DELETE FROM incomes'),

  getMeta:    db.prepare('SELECT * FROM meta WHERE key = ?'),
  upsertMeta: db.prepare(`
    INSERT INTO meta (key, value) VALUES (@key, @value)
    ON CONFLICT(key) DO UPDATE SET value=@value
  `),
  clearMeta: db.prepare('DELETE FROM meta'),
};

const Store = {
  /* ── Expenses ── */
  listExpenses() {
    return stmts.allExpenses.all().map(rowToExpense);
  },
  getExpense(id) {
    const row = stmts.getExpense.get(id);
    return row ? rowToExpense(row) : null;
  },
  putExpense(exp) {
    stmts.upsertExpense.run({
      id:       exp.id,
      amount:   Number(exp.amount),
      date:     exp.date,
      ym:       exp.ym,
      year:     String(exp.year),
      category: exp.category,
      note:     exp.note,
      extra:    exp.extra || '',
      created:  Number(exp.created) || Date.now(),
    });
    return this.getExpense(exp.id);
  },
  deleteExpense(id) {
    stmts.deleteExpense.run(id);
  },
  clearExpenses() {
    stmts.clearExpenses.run();
  },

  /* ── Incomes ── */
  listIncomes() {
    return stmts.allIncomes.all().map(rowToIncome);
  },
  getIncome(id) {
    const row = stmts.getIncome.get(id);
    return row ? rowToIncome(row) : null;
  },
  putIncome(inc) {
    stmts.upsertIncome.run({
      id:      inc.id,
      amount:  Number(inc.amount),
      date:    inc.date,
      ym:      inc.ym,
      year:    String(inc.year),
      source:  inc.source || 'Other',
      note:    inc.note || '',
      created: Number(inc.created) || Date.now(),
    });
    return this.getIncome(inc.id);
  },
  deleteIncome(id) {
    stmts.deleteIncome.run(id);
  },
  clearIncomes() {
    stmts.clearIncomes.run();
  },

  /* ── Meta (income, categories, settings) ── */
  getMeta(key) {
    const row = stmts.getMeta.get(key);
    return row ? JSON.parse(row.value) : null;
  },
  putMeta(key, value) {
    stmts.upsertMeta.run({ key, value: JSON.stringify(value) });
    return value;
  },
  clearMeta() {
    stmts.clearMeta.run();
  },
};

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

module.exports = Store;
