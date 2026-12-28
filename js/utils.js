/* ═══════════════════════════════════
   js/utils.js — Utility Functions
   ═══════════════════════════════════ */

/** Format number as Indian Rupees */
const fmt = n =>
  '₹' + Number(n).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

/** Generate a unique ID */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

/**
 * Format a Date as YYYY-MM-DD using its LOCAL year/month/day.
 * `Date#toISOString()` converts to UTC first, which silently shifts
 * the date by ±1 day for any timezone offset from UTC — the root
 * cause of the calendar/period navigation landing on the wrong
 * day or month. This keeps everything in the viewer's local time.
 */
const toLocalISODate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Today as YYYY-MM-DD (local time) */
const today = () => toLocalISODate(new Date());

/** YYYY-MM-DD → YYYY-MM */
const toYM = d => d.slice(0, 7);

/** YYYY-MM-DD → YYYY */
const toYear = d => d.slice(0, 4);

/** Days in a YYYY-MM string */
const daysInMonth = ym => {
  const [y, m] = ym.split('-');
  return new Date(+y, +m, 0).getDate();
};

/** Filter expenses by a date prefix (date, YYYY-MM, or YYYY) */
const expsIn = (arr, prefix) => arr.filter(e => e.date.startsWith(prefix));

/** Sum amounts */
const sumAmt = arr => arr.reduce((s, e) => s + Number(e.amount), 0);

/** Build category totals: [{ id, amt }] sorted desc */
function catBreakdown(exps) {
  const tot = {};
  exps.forEach(e => { tot[e.category] = (tot[e.category] || 0) + Number(e.amount); });
  return Object.entries(tot)
    .map(([id, amt]) => ({ id, amt }))
    .sort((a, b) => b.amt - a.amt);
}

/** Show toast notification */
function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.borderColor = type === 'error' ? 'var(--danger)' : 'var(--acc)';
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2600);
}

/** Download a file */
function downloadFile(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Populate a <select> with categories */
function populateCatSelect(elId, { includeAll = false, preserve = true } = {}) {
  const el = document.getElementById(elId);
  if (!el) return;
  const prev = preserve ? el.value : '';
  el.innerHTML = includeAll ? '<option value="">All Categories</option>' : '';
  AppState.categories.forEach(c => {
    const o = document.createElement('option');
    o.value = c.id; o.textContent = c.name;
    el.appendChild(o);
  });
  if (prev) el.value = prev;
}

/** Render a category bar list into a container element */
function renderCatList(breakdown, total, elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!breakdown.length) {
    el.innerHTML = '<div class="empty"><p>No data yet</p></div>';
    return;
  }
  el.innerHTML = breakdown.slice(0, 7).map(({ id, amt }) => {
    const c   = AppState.getCat(id);
    const pct = total > 0 ? (amt / total) * 100 : 0;
    return `
      <div class="crow">
        <div class="crow-top">
          <div class="cn">
            <div class="cn-dot" style="background:${c.color}"></div>
            ${c.name}
          </div>
          <div class="ca">${fmt(amt)}</div>
        </div>
        <div class="cb-bg">
          <div class="cb-fill" style="width:${pct}%;background:${c.color}"></div>
        </div>
      </div>`;
  }).join('');
}

/** Render a single expense item row HTML */
function expenseItemHTML(e, { showDate = false } = {}) {
  const c  = AppState.getCat(e.category);
  const d  = new Date(e.date + 'T00:00:00');
  const ds = showDate
    ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `
    <div class="ei">
      <div class="ei-ico" style="--cat:${c.color}">${(c.name || '?').trim().charAt(0).toUpperCase()}</div>
      <div class="ei-info">
        <div class="ei-name">${e.note}</div>
        <div class="ei-meta">${c.name} · ${ds}${e.extra ? ' · ' + e.extra : ''}</div>
      </div>
      <div class="ei-amt">${fmt(e.amount)}</div>
      <div class="ei-acts">
        <button class="ei-act-btn" onclick="Expenses.openEdit('${e.id}')">✎</button>
        <button class="ei-act-btn del" onclick="Expenses.delete('${e.id}')">✕</button>
      </div>
    </div>`;
}

/** Chart axis style shared config */
const ChartDefaults = {
  tick: { color: '#5f667c', font: { family: "'Plus Jakarta Sans', sans-serif", size: 10, weight: 600 } },
  grid: { color: 'rgba(255,255,255,0.04)' },
  border: { color: 'transparent' },
  axStyle() {
    return { ticks: this.tick, grid: this.grid, border: this.border };
  },
  legend: {
    display: true,
    labels: {
      color: '#8e93a8',
      font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
      boxWidth: 10, padding: 8,
    },
  },
  tooltipFmtY: ctx => ' ' + fmt(ctx.parsed.y),
  tooltipFmtX: ctx => ' ' + fmt(ctx.parsed.x),
  tooltipFmtR: ctx => ' ' + fmt(ctx.parsed),
};

/** Destroy an existing Chart.js instance */
const _charts = {};
function destroyChart(key) {
  if (_charts[key]) { _charts[key].destroy(); delete _charts[key]; }
}
function registerChart(key, instance) {
  destroyChart(key);
  _charts[key] = instance;
}

/**
 * Run an async action while showing a busy state on the clicked button.
 * Disables the button (blocks double-submits), swaps its label for a
 * spinner + loading text, and restores it when the action settles.
 */
async function withBusy(btn, fn, loadingText = 'Saving…') {
  if (!btn || btn.disabled) return;
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('is-busy');
  btn.setAttribute('aria-busy', 'true');
  btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>${loadingText}`;
  try {
    await fn();
  } catch (err) {
    console.error(err);
    toast(err.message || 'Could not save. Please try again.', 'error');
  } finally {
    btn.disabled = false;
    btn.classList.remove('is-busy');
    btn.removeAttribute('aria-busy');
    btn.innerHTML = original;
  }
}
