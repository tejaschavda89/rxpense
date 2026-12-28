/* ═══════════════════════════════════
   js/income.js — Income CRUD & List View
   ═══════════════════════════════════ */

const SOURCE_COLORS = {
  Salary:    '#4ade80',
  Bonus:     '#60a5fa',
  Incentive: '#a78bfa',
  Freelance: '#fbbf24',
  Gift:      '#f97316',
  Other:     '#94a3b8',
};

function incomeItemHTML(e) {
  const d     = new Date(e.date + 'T00:00:00');
  const ds    = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
  const color = SOURCE_COLORS[e.source] || '#94a3b8';
  return `
    <div class="ei">
      <div class="ei-dot" style="background:${color}"></div>
      <div class="ei-info">
        <div class="ei-name">${e.source}${e.note ? ' — ' + e.note : ''}</div>
        <div class="ei-meta">${ds}</div>
      </div>
      <div class="ei-amt" style="color:var(--acc2)">${fmt(e.amount)}</div>
      <div class="ei-acts">
        <button class="ei-act-btn" onclick="Income.openEdit('${e.id}')">✎</button>
        <button class="ei-act-btn del" onclick="Income.delete('${e.id}')">✕</button>
      </div>
    </div>`;
}

const Income = {
  async saveFromForm() {
    const amount = parseFloat(document.getElementById('fi-amt').value);
    const date   = document.getElementById('fi-date').value;
    const source = document.getElementById('fi-source').value;
    const note   = document.getElementById('fi-note').value.trim();
    const editId = document.getElementById('fi-eid').value;

    if (!amount || amount <= 0) { toast('Enter a valid amount', 'error'); return; }
    if (!date)  { toast('Select a date', 'error'); return; }

    const inc = {
      id:      editId || uid(),
      amount,
      date,
      ym:      toYM(date),
      year:    toYear(date),
      source,
      note,
      created: Date.now(),
    };

    await DB.put('incomes', inc);

    const idx = AppState.incomeEntries.findIndex(e => e.id === inc.id);
    if (idx > -1) AppState.incomeEntries[idx] = inc;
    else          AppState.incomeEntries.push(inc);

    toast(editId ? 'Income updated ✓' : 'Income saved ✓');
    this.clearForm();
    Nav.go('income-list', document.querySelector('[data-v=income-list]'));
  },

  clearForm() {
    document.getElementById('fi-amt').value    = '';
    document.getElementById('fi-note').value   = '';
    document.getElementById('fi-date').value   = today();
    document.getElementById('fi-source').value = 'Salary';
    document.getElementById('fi-eid').value    = '';
    document.getElementById('fi-form-title').textContent = 'New Income';
  },

  delete(id) {
    const e = AppState.incomeEntries.find(x => x.id === id);
    ConfirmDialog.ask({
      title:   'Delete this income?',
      message: 'It will be removed from your income and all reports.',
      doneTitle:   'Income deleted',
      doneMessage: 'Your income and reports have been updated.',
      item: e && {
        name:        e.note ? `${e.source} — ${e.note}` : e.source,
        color:       SOURCE_COLORS[e.source] || '#94a3b8',
        meta:        fmtDate(e.date),
        amount:      fmt(e.amount),
        amountColor: 'var(--acc2)',
      },
      action: async () => {
        await DB.delete('incomes', id);
        AppState.incomeEntries = AppState.incomeEntries.filter(x => x.id !== id);
        Views.refresh();
      },
    });
  },

  openEdit(id) {
    const e = AppState.incomeEntries.find(x => x.id === id);
    if (!e) return;
    document.getElementById('mi-id').value     = e.id;
    document.getElementById('mi-amt').value    = e.amount;
    document.getElementById('mi-date').value   = e.date;
    document.getElementById('mi-source').value = e.source;
    document.getElementById('mi-note').value   = e.note || '';
    Modal.open('income-modal');
  },

  async saveFromModal() {
    const id  = document.getElementById('mi-id').value;
    const date = document.getElementById('mi-date').value;
    const inc = {
      id,
      amount:  parseFloat(document.getElementById('mi-amt').value),
      date,
      ym:      toYM(date),
      year:    toYear(date),
      source:  document.getElementById('mi-source').value,
      note:    document.getElementById('mi-note').value.trim(),
      created: Date.now(),
    };
    await DB.put('incomes', inc);
    const idx = AppState.incomeEntries.findIndex(e => e.id === id);
    if (idx > -1) AppState.incomeEntries[idx] = inc;
    Modal.close('income-modal');
    toast('Updated ✓');
    Views.refresh();
  },
};

const IncomeListView = {
  render() {
    this._applyFilters();
  },

  _applyFilters() {
    let list   = [...AppState.incomeEntries];
    const search = (document.getElementById('il-search').value || '').toLowerCase();
    const source = document.getElementById('il-source').value;
    const from   = document.getElementById('il-from').value;
    const to     = document.getElementById('il-to').value;

    if (search) list = list.filter(e => (e.note || '').toLowerCase().includes(search) || e.source.toLowerCase().includes(search));
    if (source) list = list.filter(e => e.source === source);
    if (from)   list = list.filter(e => e.date >= from);
    if (to)     list = list.filter(e => e.date <= to);

    list.sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);

    const total = list.reduce((s, e) => s + Number(e.amount), 0);
    document.getElementById('il-count').textContent =
      `${list.length} entr${list.length !== 1 ? 'ies' : 'y'} · Total: ${fmt(total)}`;

    const el = document.getElementById('il-list');
    el.innerHTML = list.length
      ? list.map(e => incomeItemHTML(e)).join('')
      : '<div class="empty"><div class="empty-ico">💰</div><p>No income entries yet</p></div>';
  },
};
