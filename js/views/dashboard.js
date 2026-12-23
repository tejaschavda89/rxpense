/* ═══════════════════════════════════════
   js/views/dashboard.js — Dashboard View
   ═══════════════════════════════════════ */

const DashboardView = {
  render() {
    const mo     = toYM(AppState.currentPeriod);
    const exps   = expsIn(AppState.expenses, mo);
    const spent  = sumAmt(exps);
    const income = AppState.getMonthIncome(mo);
    const rem    = income - spent;
    const days   = [...new Set(exps.map(e => e.date))].length || 1;
    const avg    = spent / days;
    const pct    = income > 0 ? Math.min((spent / income) * 100, 100) : 0;

    // Stat cards
    document.getElementById('d-income').textContent = fmt(income);
    document.getElementById('d-spent').textContent  = fmt(spent);
    document.getElementById('d-rem').textContent    = fmt(rem);
    document.getElementById('d-avg').textContent    = fmt(avg);
    document.getElementById('d-txn').textContent    = exps.length + ' transactions';
    document.getElementById('d-spent-pct').textContent = income > 0
      ? (spent / income * 100).toFixed(1) + '% of income' : '';

    const remSub = document.getElementById('d-rem-sub');
    remSub.className = 'sc-sub ' + (rem < 0 ? 'd' : rem < income * 0.2 ? 'w' : 'g');
    remSub.textContent = rem < 0 ? 'over budget!' : 'available';

    // Budget bar
    document.getElementById('d-prog-pct').textContent  = pct.toFixed(1) + '% used';
    document.getElementById('d-prog-amt').textContent  = fmt(spent) + ' of ' + fmt(income);
    const pb = document.getElementById('d-prog-fill');
    pb.style.width      = pct + '%';
    pb.style.background = pct > 90 ? 'var(--danger)' : pct > 70 ? 'var(--warn)' : 'var(--acc)';

    // Recent list
    const recent = [...exps].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    const rl     = document.getElementById('d-recent');
    rl.innerHTML = recent.length
      ? recent.map(e => expenseItemHTML(e)).join('')
      : '<div class="empty"><div class="empty-ico">🧾</div><p>No expenses this month</p></div>';

    // Category breakdown
    const bd = catBreakdown(exps);
    renderCatList(bd, spent, 'd-cats');

    // Charts
    this._renderDonut(bd, spent);
    this._renderDailyBar(exps, mo);
  },

  _renderDonut(bd, total) {
    const canvas = document.getElementById('ch-donut');
    destroyChart('d-donut');
    if (!bd.length) return;
    registerChart('d-donut', new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels:   bd.map(({ id }) => AppState.getCat(id).name),
        datasets: [{
          data:            bd.map(({ amt }) => amt),
          backgroundColor: bd.map(({ id }) => AppState.getCat(id).color),
          borderColor:     '#0f1014',
          borderWidth:     2,
          hoverBorderWidth: 3,
        }],
      },
      options: {
        cutout: '62%',
        plugins: {
          legend:  { ...ChartDefaults.legend, position: 'right', labels: { ...ChartDefaults.legend.labels, filter: (_, i) => i < 5 } },
          tooltip: { callbacks: { label: ChartDefaults.tooltipFmtR } },
        },
      },
    }));
  },

  _renderDailyBar(exps, mo) {
    const canvas  = document.getElementById('ch-daily');
    const numDays = daysInMonth(mo);
    const byDay   = {};
    exps.forEach(e => { const d = +e.date.slice(8, 10); byDay[d] = (byDay[d] || 0) + Number(e.amount); });
    const labels  = Array.from({ length: numDays }, (_, i) => i + 1);
    const data    = labels.map(d => byDay[d] || 0);

    destroyChart('d-daily');
    registerChart('d-daily', new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: data.map(v => v > 0 ? 'rgba(74,222,128,0.65)' : 'rgba(255,255,255,0.04)'),
          borderRadius: 3,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ChartDefaults.tooltipFmtY } } },
        scales: { x: ChartDefaults.axStyle(), y: { ...ChartDefaults.axStyle(), beginAtZero: true } },
      },
    }));
  },
};
