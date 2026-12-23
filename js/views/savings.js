/* ═══════════════════════════════════════
   js/views/savings.js — Savings View
   ═══════════════════════════════════════ */

const SavingsView = {
  render() {
    const yr     = AppState.currentPeriod.slice(0, 4);
    const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    const moData = MONTHS.map((_, i) => {
      const mo     = `${yr}-${String(i + 1).padStart(2, '0')}`;
      const income = AppState.getMonthIncome(mo);
      const spent  = sumAmt(expsIn(AppState.expenses, mo));
      const saved  = income - spent;
      const rate   = income > 0 ? (saved / income) * 100 : 0;
      return { mo, label: MONTHS[i], income, spent, saved, rate };
    });

    // Only months with actual recorded data (expenses or income entries)
    const activeMonths = moData.filter(m =>
      m.spent > 0 || AppState.incomeEntries.some(e => e.ym === m.mo));

    const totalIncome = activeMonths.reduce((s, m) => s + m.income, 0);
    const totalSpent  = activeMonths.reduce((s, m) => s + m.spent,  0);
    const totalSaved  = totalIncome - totalSpent;
    const avgSaved    = activeMonths.length ? totalSaved / activeMonths.length : 0;
    const savingsRate = totalIncome > 0 ? (totalSaved / totalIncome * 100) : 0;

    document.getElementById('sv-income').textContent = fmt(totalIncome);
    document.getElementById('sv-spent').textContent  = fmt(totalSpent);
    document.getElementById('sv-saved').textContent  = fmt(totalSaved);
    document.getElementById('sv-saved').style.color  = totalSaved >= 0 ? 'var(--acc2)' : 'var(--danger)';
    document.getElementById('sv-rate').textContent   = savingsRate.toFixed(1) + '%';

    const rateSub = document.getElementById('sv-rate-sub');
    rateSub.textContent = `avg ${fmt(avgSaved)}/mo`;
    rateSub.style.color = avgSaved >= 0 ? 'var(--txt3)' : 'var(--danger)';

    this._renderAllTime();
    this._renderChart(moData, MONTHS);
    this._renderTable(moData);
  },

  _renderAllTime() {
    const todayYM = today().slice(0, 7);

    // Only months where expenses were actually recorded, up to today
    const allYMs = [...new Set(AppState.expenses.map(e => e.ym))]
      .filter(ym => ym <= todayYM).sort();

    let atIncome = 0, atSpent = 0;
    allYMs.forEach(ym => {
      atIncome += AppState.getMonthIncome(ym);
      atSpent  += sumAmt(expsIn(AppState.expenses, ym));
    });
    const atSaved = atIncome - atSpent;
    const n       = allYMs.length;
    const atAvg   = n ? atSaved / n : 0;

    document.getElementById('sv-at-saved').textContent  = fmt(atSaved);
    document.getElementById('sv-at-saved').style.color  = atSaved >= 0 ? 'var(--acc)' : 'var(--danger)';
    document.getElementById('sv-at-income').textContent = fmt(atIncome);
    document.getElementById('sv-at-spent').textContent  = fmt(atSpent);
    document.getElementById('sv-at-avg').textContent    = fmt(atAvg);
    document.getElementById('sv-at-avg').style.color    = atAvg >= 0 ? 'var(--warn)' : 'var(--danger)';
    document.getElementById('sv-at-months').textContent = `${n} month${n !== 1 ? 's' : ''} tracked`;
  },

  _renderChart(moData, MONTHS) {
    destroyChart('sv-chart');
    const incomes  = moData.map(m => m.income);
    const spents   = moData.map(m => m.spent);
    const savings  = moData.map(m => m.saved);

    registerChart('sv-chart', new Chart(
      document.getElementById('ch-sv-chart').getContext('2d'), {
        type: 'bar',
        data: {
          labels: MONTHS,
          datasets: [
            {
              label: 'Income',
              data: incomes,
              backgroundColor: 'rgba(96,165,250,0.45)',
              borderRadius: 4,
              order: 2,
            },
            {
              label: 'Expenses',
              data: spents,
              backgroundColor: 'rgba(248,113,113,0.7)',
              borderRadius: 4,
              order: 2,
            },
            {
              label: 'Saved',
              data: savings,
              type: 'line',
              borderColor: 'rgba(74,222,128,0.9)',
              backgroundColor: 'rgba(74,222,128,0.08)',
              fill: true,
              tension: 0.35,
              pointRadius: 4,
              borderWidth: 2,
              pointBackgroundColor: savings.map(v => v >= 0 ? 'rgba(74,222,128,0.9)' : 'rgba(248,113,113,0.9)'),
              order: 1,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { ...ChartDefaults.legend, display: true },
            tooltip: { callbacks: { label: ChartDefaults.tooltipFmtY } },
          },
          scales: {
            x: ChartDefaults.axStyle(),
            y: { ...ChartDefaults.axStyle(), beginAtZero: true },
          },
        },
      }
    ));
  },

  _renderTable(moData) {
    const el = document.getElementById('sv-table');
    const rows = moData.filter(m =>
      m.spent > 0 || AppState.incomeEntries.some(e => e.ym === m.mo));

    if (!rows.length) {
      el.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--txt3);padding:24px">No data for this year</td></tr>`;
      return;
    }

    // Cumulative running total within this year's active months
    let running = 0;
    el.innerHTML = rows.map(m => {
      running += m.saved;
      const savedColor   = m.saved   >= 0 ? 'var(--acc2)' : 'var(--danger)';
      const rateColor    = m.rate    >= 0 ? 'var(--acc)'  : 'var(--danger)';
      const runningColor = running   >= 0 ? 'var(--acc)'  : 'var(--danger)';
      return `
        <tr>
          <td style="font-weight:600;color:var(--txt2)">${m.label} ${m.mo.slice(0, 4)}</td>
          <td style="font-family:var(--mono);text-align:right;color:var(--acc2)">${fmt(m.income)}</td>
          <td style="font-family:var(--mono);text-align:right;color:var(--danger)">${fmt(m.spent)}</td>
          <td style="font-family:var(--mono);text-align:right;color:${savedColor}">${fmt(m.saved)}</td>
          <td style="font-family:var(--mono);text-align:right;color:${rateColor}">${m.income > 0 ? m.rate.toFixed(1) + '%' : '—'}</td>
          <td style="font-family:var(--mono);text-align:right;color:${runningColor};font-weight:600">${fmt(running)}</td>
        </tr>`;
    }).join('');
  },
};
