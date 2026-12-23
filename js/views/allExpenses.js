/* ═══════════════════════════════════════════
   js/views/allExpenses.js — All Expenses View
   ═══════════════════════════════════════════ */

const AllExpensesView = {
  render() {
    populateCatSelect('ae-cat', { includeAll: true });
    this._applyFilters();
  },

  _applyFilters() {
    const search = (document.getElementById('ae-search').value || '').toLowerCase();
    const catF   = document.getElementById('ae-cat').value;
    const sort   = document.getElementById('ae-sort').value;
    const from   = document.getElementById('ae-from').value;
    const to     = document.getElementById('ae-to').value;

    let exps = [...AppState.expenses];
    if (search) exps = exps.filter(e =>
      e.note.toLowerCase().includes(search) ||
      AppState.getCat(e.category).name.toLowerCase().includes(search));
    if (catF) exps = exps.filter(e => e.category === catF);
    if (from) exps = exps.filter(e => e.date >= from);
    if (to)   exps = exps.filter(e => e.date <= to);

    exps = exps.sort((a, b) => {
      if (sort === 'date-d')  return b.date.localeCompare(a.date);
      if (sort === 'date-a')  return a.date.localeCompare(b.date);
      if (sort === 'amt-d')   return b.amount - a.amount;
      if (sort === 'amt-a')   return a.amount - b.amount;
      return 0;
    });

    const total = sumAmt(exps);
    document.getElementById('ae-count').innerHTML =
      `${exps.length} expense${exps.length !== 1 ? 's' : ''} &nbsp;·&nbsp; Total: <span style="color:var(--danger);font-family:var(--mono);font-weight:700">${fmt(total)}</span>`;

    const el = document.getElementById('ae-list');
    el.innerHTML = exps.length
      ? exps.map(e => expenseItemHTML(e, { showDate: true })).join('')
      : '<div class="empty"><div class="empty-ico">🧾</div><p>No expenses found</p></div>';
  },
};
