/**
 * migrate-to-turso.js
 * Reads all data from local rxpense.sqlite and pushes it to Turso.
 *
 * Usage:
 *   TURSO_URL="libsql://rxpense-xxxx.turso.io" \
 *   TURSO_TOKEN="eyJ..." \
 *   node migrate-to-turso.js
 */

const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createClient } = require('@libsql/client');

const TURSO_URL   = process.env.TURSO_URL;
const TURSO_TOKEN = process.env.TURSO_TOKEN;

if (!TURSO_URL || !TURSO_TOKEN) {
  console.error('❌  Set TURSO_URL and TURSO_TOKEN environment variables first.');
  process.exit(1);
}

if (TURSO_URL.startsWith('libsql://') && TURSO_TOKEN.startsWith('libsql://')) {
  console.error('❌  TURSO_TOKEN looks like a URL, not a token. Get the auth token from your Turso dashboard.');
  process.exit(1);
}

const DB_FILE = path.join(__dirname, 'server', 'data', 'rxpense.sqlite');
const local   = new DatabaseSync(DB_FILE);
const turso   = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN });

async function run() {
  console.log('📂  Reading local database:', DB_FILE);

  const expenses = local.prepare('SELECT * FROM expenses').all();
  const incomes  = local.prepare('SELECT * FROM incomes').all();
  const meta     = local.prepare('SELECT * FROM meta').all();

  console.log(`   ${expenses.length} expenses, ${incomes.length} incomes, ${meta.length} meta rows`);

  // ── Create tables in Turso ──────────────────────────────────────────────
  console.log('\n🏗   Creating tables in Turso...');
  await turso.executeMultiple(`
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

  // ── Insert expenses in batches ──────────────────────────────────────────
  console.log('\n💸  Migrating expenses...');
  let done = 0;
  for (const e of expenses) {
    await turso.execute({
      sql: `INSERT OR REPLACE INTO expenses (id, amount, date, ym, year, category, note, extra, created)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [e.id, e.amount, e.date, e.ym, e.year, e.category, e.note, e.extra || '', e.created],
    });
    done++;
    if (done % 50 === 0) process.stdout.write(`   ${done}/${expenses.length}\r`);
  }
  console.log(`   ✅  ${done} expenses migrated`);

  // ── Insert incomes ──────────────────────────────────────────────────────
  console.log('\n💰  Migrating incomes...');
  for (const inc of incomes) {
    await turso.execute({
      sql: `INSERT OR REPLACE INTO incomes (id, amount, date, ym, year, source, note, created)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [inc.id, inc.amount, inc.date, inc.ym, inc.year, inc.source || 'Other', inc.note || '', inc.created],
    });
  }
  console.log(`   ✅  ${incomes.length} income entries migrated`);

  // ── Insert meta ─────────────────────────────────────────────────────────
  console.log('\n⚙️   Migrating meta (settings)...');
  for (const m of meta) {
    await turso.execute({
      sql:  `INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)`,
      args: [m.key, m.value],
    });
  }
  console.log(`   ✅  ${meta.length} meta rows migrated`);

  // ── Verify ───────────────────────────────────────────────────────────────
  console.log('\n🔍  Verifying counts in Turso...');
  const [te, ti, tm] = await Promise.all([
    turso.execute('SELECT COUNT(*) as n FROM expenses'),
    turso.execute('SELECT COUNT(*) as n FROM incomes'),
    turso.execute('SELECT COUNT(*) as n FROM meta'),
  ]);
  console.log(`   expenses : ${te.rows[0].n}`);
  console.log(`   incomes  : ${ti.rows[0].n}`);
  console.log(`   meta     : ${tm.rows[0].n}`);

  console.log('\n✅  Migration complete! All data is in Turso.');
  console.log('\nNext step: update server/db.js to use Turso.');
}

run().catch(err => {
  console.error('\n❌  Migration failed:', err.message);
  process.exit(1);
});
