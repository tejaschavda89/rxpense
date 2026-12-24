/* ═══════════════════════════════════════
   js/views/settings.js — Settings View
   ═══════════════════════════════════════ */

const SettingsView = {
  render() {
    const inc = AppState.income['default'] || 0;
    document.getElementById('si-amt').value = inc || '';
    document.getElementById('si-cur').textContent = fmt(inc);
    this._renderCats();
    this._renderDataStats();
    this._initRevisionSelects();
    this._renderRevisions();
    Auth.renderSettings();
  },

  async saveIncome() {
    const v = parseFloat(document.getElementById('si-amt').value);
    if (!v || v <= 0) { toast('Enter a valid income amount', 'error'); return; }
    AppState.income['default'] = v;
    await saveIncomeMeta();
    document.getElementById('si-cur').textContent = fmt(v);
    toast('Income saved ✓');
  },

  _renderRevisions() {
    const el   = document.getElementById('si-rev-list');
    const revs = (AppState.income.revisions || [])
      .slice()
      .sort((a, b) => b.from.localeCompare(a.from));
    if (!revs.length) {
      el.innerHTML = `<div style="font-size:0.73rem;color:var(--txt3)">No revisions yet — add one above to reflect salary changes.</div>`;
      return;
    }
    el.innerHTML = revs.map(r => `
      <div style="display:flex;align-items:center;justify-content:space-between;
                  padding:7px 10px;border-radius:8px;background:var(--bg3);
                  border:1px solid var(--bdr);margin-bottom:6px">
        <div>
          <span style="font-size:0.78rem;color:var(--txt2);font-weight:600">From ${r.from}</span>
          <span style="font-family:var(--mono);color:var(--acc2);margin-left:12px">+${fmt(r.amount)}</span>
          <span style="font-size:0.71rem;color:var(--txt3);margin-left:8px">= ${fmt((AppState.income['default']||0) + r.amount)}/mo</span>
        </div>
        <button onclick="SettingsView.removeRevision('${r.from}')"
                style="background:none;border:none;color:var(--txt3);cursor:pointer;font-size:0.7rem">✕ Remove</button>
      </div>`).join('');
  },

  _initRevisionSelects() {
    const yearEl = document.getElementById('si-rev-year');
    if (!yearEl || yearEl.options.length) return; // already populated
    const curYear = new Date().getFullYear();
    for (let y = curYear - 2; y <= curYear + 3; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      if (y === curYear) opt.selected = true;
      yearEl.appendChild(opt);
    }
    // Pre-select current month
    const curMo = String(new Date().getMonth() + 1).padStart(2, '0');
    document.getElementById('si-rev-month').value = curMo;
  },

  async saveRevision() {
    const year   = document.getElementById('si-rev-year').value;
    const month  = document.getElementById('si-rev-month').value;
    const amtEl  = document.getElementById('si-rev-amt');
    const from   = `${year}-${month}`;               // 'YYYY-MM'
    const amount = parseFloat(amtEl.value);
    if (!amount || amount <= 0) { toast('Enter valid salary amount', 'error'); return; }

    if (!AppState.income.revisions) AppState.income.revisions = [];
    AppState.income.revisions = AppState.income.revisions.filter(r => r.from !== from);
    AppState.income.revisions.push({ from, amount });
    await saveIncomeMeta();
    amtEl.value = '';
    this._renderRevisions();
    Views.refresh();
    toast('Salary revision saved ✓');
  },

  async removeRevision(from) {
    if (!confirm(`Remove salary revision from ${from}?`)) return;
    AppState.income.revisions = (AppState.income.revisions || []).filter(r => r.from !== from);
    await saveIncomeMeta();
    this._renderRevisions();
    Views.refresh();
    toast('Revision removed');
  },

  _renderCats() {
    document.getElementById('sc-list').innerHTML = AppState.categories.map(c => `
      <div style="display:inline-flex;align-items:center;gap:5px;
                  background:var(--bg3);border:1px solid var(--bdr);
                  padding:5px 10px;border-radius:16px;font-size:0.74rem">
        <div style="width:7px;height:7px;border-radius:50%;background:${c.color};flex-shrink:0"></div>
        ${c.name}
        ${DEFAULT_CATEGORIES.find(d => d.id === c.id) ? '' :
          `<button onclick="SettingsView.removeCat('${c.id}')"
            style="background:none;border:none;color:var(--txt3);cursor:pointer;
                   font-size:0.65rem;margin-left:3px;line-height:1;">✕</button>`}
      </div>`).join('');
  },

  async addCat() {
    const name  = document.getElementById('sc-name').value.trim();
    const color = document.getElementById('sc-color').value;
    if (!name) { toast('Enter a category name', 'error'); return; }
    const id = name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') + '_' + Date.now().toString(36);
    AppState.categories.push({ id, name, color });
    await saveCategories();
    this._renderCats();
    populateCatSelect('f-cat');
    document.getElementById('sc-name').value = '';
    toast('Category added ✓');
  },

  async removeCat(id) {
    if (AppState.expenses.some(e => e.category === id)) {
      toast('Category has expenses — cannot remove', 'error'); return;
    }
    AppState.categories = AppState.categories.filter(c => c.id !== id);
    await saveCategories();
    this._renderCats();
  },

  _renderDataStats() {
    const months = [...new Set(AppState.expenses.map(e => e.ym))].length;
    const years  = [...new Set(AppState.expenses.map(e => e.year))].length;
    document.getElementById('ds-info').textContent =
      `${AppState.expenses.length} expenses · ${months} months · ${years} years · Stored in IndexedDB (your browser only)`;
  },

  exportCSV() {
    const rows = [['ID', 'Date', 'Amount', 'Category', 'Title', 'Notes']];
    AppState.expenses.forEach(e =>
      rows.push([e.id, e.date, e.amount, AppState.getCat(e.category).name, `"${e.note}"`, `"${e.extra || ''}"`]));
    downloadFile('rxpense_expenses.csv', rows.map(r => r.join(',')).join('\n'), 'text/csv');
    toast('CSV exported ✓');
  },

  exportJSON() {
    const data = {
      expenses:      AppState.expenses,
      incomeEntries: AppState.incomeEntries,
      income:        AppState.income,
      categories:    AppState.categories,
      exported:      new Date().toISOString(),
    };
    downloadFile('rxpense_backup.json', JSON.stringify(data, null, 2), 'application/json');
    toast('JSON backup exported ✓');
  },

  triggerImport() {
    document.getElementById('import-file').click();
  },

  async handleImport(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data.expenses) { toast('Invalid backup file', 'error'); return; }
        if (!confirm(`Import ${data.expenses.length} expenses? Duplicates will be skipped.`)) return;

        const existIds = new Set(AppState.expenses.map(x => x.id));
        let added = 0;
        for (const exp of data.expenses) {
          if (!existIds.has(exp.id)) {
            // Ensure ym/year fields exist
            if (!exp.ym)   exp.ym   = toYM(exp.date);
            if (!exp.year) exp.year = toYear(exp.date);
            await DB.put('expenses', exp);
            AppState.expenses.push(exp);
            added++;
          }
        }
        if (data.incomeEntries) {
          const existIncIds = new Set(AppState.incomeEntries.map(x => x.id));
          for (const inc of data.incomeEntries) {
            if (!existIncIds.has(inc.id)) {
              if (!inc.ym)   inc.ym   = toYM(inc.date);
              if (!inc.year) inc.year = toYear(inc.date);
              await DB.put('incomes', inc);
              AppState.incomeEntries.push(inc);
            }
          }
        }
        if (data.income) {
          Object.assign(AppState.income, data.income);
          await saveIncomeMeta();
        }
        if (data.categories) {
          const existCats = new Set(AppState.categories.map(c => c.id));
          for (const c of data.categories) if (!existCats.has(c.id)) AppState.categories.push(c);
          await saveCategories();
        }
        this.render();
        UI.updateSidebarStats();
        toast(`Imported ${added} new expense${added !== 1 ? 's' : ''} ✓`);
      } catch (err) {
        toast('Failed to parse backup file', 'error');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  },

  async clearAll() {
    if (!confirm('Delete ALL data permanently? This cannot be undone.')) return;
    await DB.clear('expenses');
    await DB.clear('incomes');
    await DB.clear('meta');
    AppState.expenses      = [];
    AppState.incomeEntries = [];
    AppState.income        = {};
    AppState.categories    = DEFAULT_CATEGORIES.slice();
    await saveCategories();
    this.render();
    UI.updateSidebarStats();
    toast('All data cleared');
  },
};
