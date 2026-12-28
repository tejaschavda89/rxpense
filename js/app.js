/* ═══════════════════════════════════
   js/app.js — Navigation & App Init
   ═══════════════════════════════════ */

/* ── PERIOD MODES ── */
const PERIOD_MODE = {
  dashboard:    'month',
  day:          'day',
  month:        'month',
  year:         'year',
  expenses:     'all',
  add:          'none',
  settings:     'none',
  'income-add':  'none',
  'income-list': 'all',
  savings:       'year',
};

const PAGE_TITLES = {
  dashboard:    'Dashboard',
  day:          'Day View',
  month:        'Month View',
  year:         'Year View',
  expenses:     'All Expenses',
  add:          'Add Expense',
  settings:     'Settings',
  'income-add':  'Add Income',
  'income-list': 'All Income',
  savings:       'Savings',
};

/* ══ NAVIGATION ══ */
const Nav = {
  go(viewName, btn) {
    // Hide all views
    document.querySelectorAll('.view').forEach(v => v.classList.remove('act'));
    document.getElementById('view-' + viewName).classList.add('act');

    // Highlight every nav entry for this view (sidebar + phone tab bar)
    document.querySelectorAll('.nb, .tab').forEach(b => b.classList.remove('act'));
    document.querySelectorAll(`.nb[data-v="${viewName}"], .tab[data-v="${viewName}"]`)
      .forEach(b => b.classList.add('act'));
    this.toggleDrawer(false);

    AppState.activeView = viewName;
    document.getElementById('page-title').textContent = PAGE_TITLES[viewName];

    // Period nav visibility
    const mode = PERIOD_MODE[viewName];
    // Views without a period ('none') or showing everything ('all') have nothing to shift
    document.getElementById('period-nav').style.display = (mode === 'none' || mode === 'all') ? 'none' : 'flex';
    this._updatePeriodLabel();

    // Render the view
    Views.render(viewName);

    // Add view setup
    if (viewName === 'add') {
      populateCatSelect('f-cat');
      const fd = document.getElementById('f-date');
      if (!fd.value) fd.value = today();
    }
    if (viewName === 'income-add') {
      const fd = document.getElementById('fi-date');
      if (!fd.value) fd.value = today();
    }
  },

  /** Phone layout: open/close the slide-out menu */
  toggleDrawer(open) {
    document.querySelector('.app').classList.toggle('nav-open', open);
  },

  shiftPeriod(delta) {
    const mode = PERIOD_MODE[AppState.activeView];
    const p    = AppState.currentPeriod;
    const [yr, mo, dy] = p.split('-').map(Number);

    if (mode === 'day') {
      const d = new Date(yr, mo - 1, dy + delta);
      AppState.currentPeriod = toLocalISODate(d);
    } else if (mode === 'month') {
      const d = new Date(yr, mo - 1 + delta, 1);
      AppState.currentPeriod = toLocalISODate(d).slice(0, 7) + '-01';
    } else if (mode === 'year') {
      AppState.currentPeriod = (yr + delta) + '-01-01';
    }

    this._updatePeriodLabel();
    Views.render(AppState.activeView);
  },

  _updatePeriodLabel() {
    const mode = PERIOD_MODE[AppState.activeView];
    const p    = AppState.currentPeriod;
    let lbl    = '';

    if (mode === 'day') {
      const d = new Date(p + 'T00:00:00');
      lbl = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    } else if (mode === 'month') {
      const [y, m] = p.split('-');
      lbl = new Date(+y, +m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    } else if (mode === 'year') {
      lbl = p.slice(0, 4);
    }

    document.getElementById('period-lbl').textContent = lbl;
  },
};

/* ══ VIEWS DISPATCHER ══ */
const Views = {
  render(name) {
    if (name === 'dashboard')   DashboardView.render();
    if (name === 'day')         DayView.render();
    if (name === 'month')       MonthView.render();
    if (name === 'year')        YearView.render();
    if (name === 'expenses')    AllExpensesView.render();
    if (name === 'settings')    SettingsView.render();
    if (name === 'income-list') IncomeListView.render();
    if (name === 'savings')     SavingsView.render();
  },

  /** Re-render whatever is currently active */
  refresh() {
    this.render(AppState.activeView);
  },
};

/* ══ MODAL MANAGER ══ */
const Modal = {
  open(id) {
    const ov = document.getElementById(id);
    if (ov) ov.classList.add('open');
  },

  close(id) {
    const ov = document.getElementById(id);
    if (ov) ov.classList.remove('open');
  },

  /** Close when clicking the dark overlay backdrop (not the modal box itself) */
  handleOverlayClick(event, id) {
    // Only close if the click target IS the overlay div, not a child element
    if (event.target === event.currentTarget) {
      this.close(id);
    }
  },
};

/* ══ UI HELPERS ══ */
const UI = {
  updateSidebarStats() {
    const total  = AppState.expenses.length;
    const months = [...new Set(AppState.expenses.map(e => e.ym))].length;
    document.getElementById('sb-stats').textContent = `${total} expenses · ${months} months`;
  },
};

/* ══ BOOT OVERLAY ══ */
const Boot = {
  greeting() {
    const h = new Date().getHours();
    return h < 5 ? 'Hello, night owl' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  },
  showLoading() {
    document.getElementById('boot-ov').classList.remove('hide');
    document.getElementById('boot-card').classList.remove('is-error');
    document.getElementById('boot-retry').style.display = 'none';
    document.getElementById('boot-title').textContent = this.greeting();
    document.getElementById('boot-msg').textContent   = 'Getting your money overview ready…';
    this.step(0);
  },
  /** Mark step `n` as in progress and every earlier step as done. */
  step(n) {
    document.querySelectorAll('#boot-steps li').forEach((li, i) => {
      li.classList.toggle('done',   i < n);
      li.classList.toggle('active', i === n);
    });
  },
  showError(message) {
    document.getElementById('boot-ov').classList.remove('hide');
    document.getElementById('boot-card').classList.add('is-error');
    document.getElementById('boot-retry').style.display = '';
    document.getElementById('boot-title').textContent = 'Can’t connect right now';
    document.getElementById('boot-msg').textContent   = message;
  },
  hide() {
    this.step(3);
    document.getElementById('boot-ov').classList.add('hide');
  },
};

/* ══ INIT ══ */
async function init() {
  Boot.showLoading();
  document.getElementById('sb-stats').textContent = 'Loading…';

  try {
    await DB.init();
    await Auth.ensure();
    Boot.step(1);
    await loadState();
    Boot.step(2);
  } catch (err) {
    Boot.showError(err.message || 'Please check your internet connection and try again.');
    document.getElementById('sb-stats').textContent = 'Offline';
    return;
  }

  // Set default current period to today
  AppState.currentPeriod = today();
  AppState.selectedDay   = today();

  // Populate selects
  populateCatSelect('f-cat');

  // Start on dashboard
  Nav.go('dashboard', document.querySelector('[data-v=dashboard]'));
  UI.updateSidebarStats();
  Boot.hide();
}

init();
