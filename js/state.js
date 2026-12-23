/* ═══════════════════════════════════
   js/state.js — Application State
   ═══════════════════════════════════ */

/**
 * Local YYYY-MM-DD formatter, duplicated from utils.js `toLocalISODate`
 * because state.js loads before utils.js and this runs at module-eval
 * time. Date#toISOString() is UTC and shifts the date for any non-UTC
 * timezone — using it here was the source of the calendar's wrong
 * starting date.
 */
const _localISODate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DEFAULT_CATEGORIES = [
  { id: 'food',       name: 'Food & Dining',    color: '#f97316' },
  { id: 'transport',  name: 'Transport',          color: '#60a5fa' },
  { id: 'shopping',   name: 'Shopping',           color: '#e879f9' },
  { id: 'health',     name: 'Health & Medical',   color: '#34d399' },
  { id: 'bills',      name: 'Bills & Utilities',  color: '#fbbf24' },
  { id: 'entertain',  name: 'Entertainment',      color: '#a78bfa' },
  { id: 'education',  name: 'Education',          color: '#38bdf8' },
  { id: 'groceries',  name: 'Groceries',          color: '#2dd4bf' },
  { id: 'other',      name: 'Other',              color: '#94a3b8' },
];

const AppState = {
  expenses:      [],   // { id, amount, date, ym, year, category, note, extra, created }
  incomeEntries: [],   // { id, amount, date, ym, year, source, note, created }
  income:        {},   // { 'default': 50000, 'YYYY-MM': 60000 } — fallback when no entries
  categories:    [],
  activeView:    'dashboard',
  // Initialised with the LOCAL date (not toISOString, which is UTC and
  // can land on the wrong day); init() re-syncs this to today() on load.
  selectedDay:   _localISODate(new Date()),   // YYYY-MM-DD
  currentPeriod: _localISODate(new Date()),   // anchor date for nav

  // Derived helpers
  getMonthIncome(ym) {
    const defaultBase = this.income['default'] || 0;

    // Find latest applicable revision — stored as INCREMENT on top of default
    const revisions = (this.income.revisions || [])
      .filter(r => r.from <= ym)
      .sort((a, b) => b.from.localeCompare(a.from));
    const increment = revisions.length ? revisions[0].amount : 0;

    const entriesSum = this.incomeEntries
      .filter(e => e.ym === ym)
      .reduce((s, e) => s + Number(e.amount), 0);
    return defaultBase + increment + entriesSum;
  },
  getCat(id) {
    return this.categories.find(c => c.id === id) || { name: id, color: '#888' };
  },
};

async function loadState() {
  AppState.expenses      = (await DB.getAll('expenses')) || [];
  AppState.incomeEntries = (await DB.getAll('incomes'))  || [];
  const income = await DB.loadMeta('income');
  const cats   = await DB.loadMeta('categories');
  AppState.income     = income || {};
  AppState.categories = (cats && cats.length) ? cats : DEFAULT_CATEGORIES.slice();
}

async function saveCategories() {
  await DB.saveMeta('categories', AppState.categories);
}

async function saveIncomeMeta() {
  await DB.saveMeta('income', AppState.income);
}

