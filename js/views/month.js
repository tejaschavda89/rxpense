/* ═══════════════════════════════════════
   js/views/month.js — Month View
   ═══════════════════════════════════════ */

const MonthView = {
  render() {
    const mo     = toYM(AppState.currentPeriod);
    const allExp = expsIn(AppState.expenses, mo);
    const income = AppState.getMonthIncome(mo);
    const spent  = sumAmt(allExp);
    const saved  = income - spent;

    document.getElementById('mv-income').textContent = fmt(income);
    document.getElementById('mv-spent').textContent  = fmt(spent);
    document.getElementById('mv-saved').textContent  = fmt(saved);
    document.getElementById('mv-txn').textContent    = allExp.length;

    this._renderDailyBar(allExp, mo);
    this._renderCatDonut(allExp);
    this._renderWeekSummary(allExp, spent);
    this._renderTopExpenses(allExp);
    this._renderFilteredList(allExp);

    populateCatSelect('mv-cat-filter', { includeAll: true });
  },

  _renderDailyBar(exps, mo) {
    const numDays = daysInMonth(mo);
    const byDay   = {};
    exps.forEach(e => { const d = +e.date.slice(8, 10); byDay[d] = (byDay[d] || 0) + Number(e.amount); });
    const labels  = Array.from({ length: numDays }, (_, i) => i + 1);
    const data    = labels.map(d => byDay[d] || 0);

    destroyChart('mv-daily');
    registerChart('mv-daily', new Chart(
      document.getElementById('ch-mv-daily').getContext('2d'), {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            data,
            backgroundColor: data.map(v => v > 0 ? 'rgba(96,165,250,0.7)' : 'rgba(255,255,255,0.04)'),
            borderRadius: 3, borderSkipped: false,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: ChartDefaults.tooltipFmtY } } },
          scales: { x: ChartDefaults.axStyle(), y: { ...ChartDefaults.axStyle(), beginAtZero: true } },
        },
      }
    ));
  },

  _renderCatDonut(exps) {
    const bd = catBreakdown(exps);
    destroyChart('mv-cat');
    if (!bd.length) return;
    registerChart('mv-cat', new Chart(
      document.getElementById('ch-mv-cat').getContext('2d'), {
        type: 'doughnut',
        data: {
          labels:   bd.map(({ id }) => AppState.getCat(id).name),
          datasets: [{
            data:            bd.map(({ amt }) => amt),
            backgroundColor: bd.map(({ id }) => AppState.getCat(id).color),
            borderColor: '#0f1014', borderWidth: 2,
          }],
        },
        options: {
          cutout: '58%',
          plugins: {
            legend:  { ...ChartDefaults.legend, position: 'right' },
            tooltip: { callbacks: { label: ChartDefaults.tooltipFmtR } },
          },
        },
      }
    ));
  },

  _renderWeekSummary(exps, totalSpent) {
    const weeks = [[], [], [], [], []]; // up to 5 weeks
    exps.forEach(e => {
      const d = +e.date.slice(8, 10);
      const w = Math.min(Math.floor((d - 1) / 7), 4);
      weeks[w].push(e);
    });
    const used = weeks.filter(w => w.length > 0);
    const el   = document.getElementById('mv-weeks');
    el.innerHTML = used.map((w, i) => {
      const s   = sumAmt(w);
      const pct = totalSpent > 0 ? (s / totalSpent * 100) : 0;
      return `
        <tr>
          <td style="font-weight:600;color:var(--txt2)">Week ${i + 1}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px">
              <div class="cb-bg" style="flex:1"><div class="cb-fill" style="width:${pct}%;background:var(--acc2)"></div></div>
              <span style="font-family:var(--mono);font-size:0.75rem;flex-shrink:0">${pct.toFixed(1)}%</span>
            </div>
          </td>
          <td style="font-family:var(--mono);text-align:right">${fmt(s)}</td>
          <td style="color:var(--txt3);text-align:right">${w.length} txn</td>
        </tr>`;
    }).join('') || `<tr><td colspan="4" style="text-align:center;color:var(--txt3);padding:20px">No data</td></tr>`;
  },

  _renderTopExpenses(exps) {
    const top = [...exps].sort((a, b) => b.amount - a.amount).slice(0, 6);
    const el  = document.getElementById('mv-top');
    el.innerHTML = top.length
      ? top.map(e => expenseItemHTML(e)).join('')
      : '<div class="empty"><p>No data</p></div>';
  },

  _renderFilteredList(allExp) {
    const search = (document.getElementById('mv-search').value || '').toLowerCase();
    const catF   = document.getElementById('mv-cat-filter').value;
    let list     = allExp;
    if (search) list = list.filter(e => e.note.toLowerCase().includes(search) || AppState.getCat(e.category).name.toLowerCase().includes(search));
    if (catF)   list = list.filter(e => e.category === catF);
    list = [...list].sort((a, b) => b.date.localeCompare(a.date));
    const el = document.getElementById('mv-list');
    el.innerHTML = list.length
      ? list.map(e => expenseItemHTML(e)).join('')
      : '<div class="empty"><div class="empty-ico">🧾</div><p>No expenses found</p></div>';
  },
};
