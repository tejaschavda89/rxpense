/* ═══════════════════════════════════════
   js/views/year.js — Year View
   ═══════════════════════════════════════ */

const YearView = {
  render() {
    const yr       = AppState.currentPeriod.slice(0, 4);
    const yearExps = AppState.expenses.filter(e => e.date.startsWith(yr));
    const spent    = sumAmt(yearExps);
    const MONTHS   = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    const moData = MONTHS.map((_, i) => {
      const mo  = `${yr}-${String(i + 1).padStart(2, '0')}`;
      return {
        mo,
        spent:  sumAmt(expsIn(AppState.expenses, mo)),
        income: AppState.getMonthIncome(mo),
        txn:    expsIn(AppState.expenses, mo).length,
      };
    });

    const totalIncome = moData.reduce((s, m) => s + m.income, 0);

    // Stat cards
    document.getElementById('yv-income').textContent = fmt(totalIncome);
    document.getElementById('yv-spent').textContent  = fmt(spent);
    document.getElementById('yv-saved').textContent  = fmt(totalIncome - spent);
    document.getElementById('yv-txn').textContent    = yearExps.length;

    this._renderMonthlyBar(moData, MONTHS);
    this._renderCatBar(yearExps);
    this._renderMonthCards(moData, MONTHS);
    this._renderYoY(yr);
    this._renderCumulative(moData, MONTHS);
  },

  _renderMonthlyBar(moData, MONTHS) {
    destroyChart('yv-monthly');
    registerChart('yv-monthly', new Chart(
      document.getElementById('ch-yv-monthly').getContext('2d'), {
        type: 'bar',
        data: {
          labels: MONTHS,
          datasets: [
            { label: 'Spent',  data: moData.map(m => m.spent),  backgroundColor: 'rgba(248,113,113,0.7)', borderRadius: 4 },
            { label: 'Income', data: moData.map(m => m.income), backgroundColor: 'rgba(96,165,250,0.35)', borderRadius: 4 },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { ...ChartDefaults.legend, display: true }, tooltip: { callbacks: { label: ChartDefaults.tooltipFmtY } } },
          scales: { x: ChartDefaults.axStyle(), y: { ...ChartDefaults.axStyle(), beginAtZero: true } },
        },
      }
    ));
  },

  _renderCatBar(yearExps) {
    const bd = catBreakdown(yearExps).slice(0, 7);
    destroyChart('yv-cat');
    if (!bd.length) return;
    registerChart('yv-cat', new Chart(
      document.getElementById('ch-yv-cat').getContext('2d'), {
        type: 'bar',
        data: {
          labels:   bd.map(({ id }) => AppState.getCat(id).name),
          datasets: [{ data: bd.map(({ amt }) => amt), backgroundColor: bd.map(({ id }) => AppState.getCat(id).color + 'cc'), borderRadius: 4 }],
        },
        options: {
          indexAxis: 'y',
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: ChartDefaults.tooltipFmtX } } },
          scales: { x: { ...ChartDefaults.axStyle(), beginAtZero: true }, y: ChartDefaults.axStyle() },
        },
      }
    ));
  },

  _renderMonthCards(moData, MONTHS) {
    const maxSpent = Math.max(...moData.map(m => m.spent), 1);
    document.getElementById('yv-month-grid').innerHTML = moData.map((m, i) => {
      const pct = (m.spent / maxSpent) * 100;
      return `
        <div class="mo-card" onclick="YearView.drillMonth('${m.mo}')">
          <div class="mo-name">${MONTHS[i]}</div>
          <div class="mo-amt">${fmt(m.spent)}</div>
          <div class="mo-bar-bg"><div class="mo-bar-fill" style="width:${pct}%;background:var(--danger)"></div></div>
          <div class="mo-txn">${m.txn} txn${m.txn !== 1 ? 's' : ''}</div>
        </div>`;
    }).join('');
  },

  drillMonth(mo) {
    AppState.currentPeriod = mo + '-01';
    Nav.go('month', document.querySelector('[data-v=month]'));
  },

  _renderYoY(yr) {
    const thisYr = +yr;
    const years  = [thisYr - 3, thisYr - 2, thisYr - 1, thisYr].map(String);
    const data   = years.map(y => sumAmt(AppState.expenses.filter(e => e.date.startsWith(y))));

    destroyChart('yv-yoy');
    registerChart('yv-yoy', new Chart(
      document.getElementById('ch-yv-yoy').getContext('2d'), {
        type: 'line',
        data: {
          labels: years,
          datasets: [{
            label: 'Annual Spending',
            data,
            borderColor: 'rgba(167,139,250,0.9)',
            backgroundColor: 'rgba(167,139,250,0.08)',
            fill: true, tension: 0.4, pointRadius: 6, borderWidth: 2,
            pointBackgroundColor: 'rgba(167,139,250,0.9)',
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

  _renderCumulative(moData, MONTHS) {
    let cum = 0;
    const cumData = moData.map(m => { cum += m.spent; return cum; });
    destroyChart('yv-cum');
    registerChart('yv-cum', new Chart(
      document.getElementById('ch-yv-cum').getContext('2d'), {
        type: 'line',
        data: {
          labels: MONTHS,
          datasets: [{
            label: 'Cumulative Spending',
            data: cumData,
            borderColor: 'rgba(251,191,36,0.8)',
            backgroundColor: 'rgba(251,191,36,0.07)',
            fill: true, tension: 0.4, pointRadius: 3, borderWidth: 2,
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
};
