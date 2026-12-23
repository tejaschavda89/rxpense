/* ═══════════════════════════════════════
   js/views/day.js — Day View
   ═══════════════════════════════════════ */

const DayView = {
  render() {
    const mo       = toYM(AppState.currentPeriod);
    const [yr, mo2] = mo.split('-').map(Number);
    document.getElementById('dv-month-lbl').textContent =
      new Date(yr, mo2 - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    this._renderCalendar(mo, yr, mo2);
    this._showDayPanel(AppState.selectedDay);
    this._render30DayTrend();
  },

  _renderCalendar(mo, yr, mo2) {
    const numDays  = daysInMonth(mo);
    const firstDow = new Date(yr, mo2 - 1, 1).getDay();
    const moExps   = expsIn(AppState.expenses, mo);
    const byDay    = {};
    moExps.forEach(e => { const d = e.date.slice(8, 10); byDay[d] = (byDay[d] || 0) + Number(e.amount); });
    const maxSpend = Math.max(...Object.values(byDay), 1);

    let html = '';
    for (let i = 0; i < firstDow; i++) html += `<div class="cal-cell pad"></div>`;
    for (let d = 1; d <= numDays; d++) {
      const ds       = String(d).padStart(2, '0');
      const fullDate = `${mo}-${ds}`;
      const amt      = byDay[ds] || 0;
      const intensity = amt > 0 ? Math.max(0.1, amt / maxSpend) : 0;
      const bg        = amt > 0 ? `rgba(74,222,128,${(intensity * 0.75).toFixed(2)})` : '';
      const bclr      = amt > 0 ? `rgba(74,222,128,${(0.2 + intensity * 0.5).toFixed(2)})` : '';
      const isToday   = fullDate === today();
      const isSel     = fullDate === AppState.selectedDay;

      html += `<div
        class="cal-cell${amt > 0 ? ' has' : ''}${isToday ? ' today' : ''}${isSel ? ' sel' : ''}"
        style="${bg ? `background:${bg};` : ''}${bclr ? `border-color:${bclr};` : ''}"
        onclick="DayView.selectDay('${fullDate}')"
        title="${fullDate}: ${amt > 0 ? fmt(amt) : 'No expenses'}"
      >${d}</div>`;
    }
    document.getElementById('dv-cal').innerHTML = html;
  },

  selectDay(date) {
    AppState.selectedDay = date;
    // Update calendar selection visually
    document.querySelectorAll('.cal-cell').forEach(el => {
      el.classList.remove('sel');
      if (el.title && el.title.startsWith(date)) el.classList.add('sel');
    });
    this._showDayPanel(date);
  },

  _showDayPanel(date) {
    const exps  = expsIn(AppState.expenses, date).sort((a, b) => b.amount - a.amount);
    const spent = sumAmt(exps);
    const d     = new Date(date + 'T00:00:00');

    document.getElementById('dv-panel-date').textContent =
      d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('dv-spent').textContent = fmt(spent);
    document.getElementById('dv-txn').textContent   = exps.length;

    renderCatList(catBreakdown(exps), spent, 'dv-cats');

    const list = document.getElementById('dv-list');
    list.innerHTML = exps.length
      ? exps.map(e => expenseItemHTML(e)).join('')
      : '<div class="empty"><div class="empty-ico">☀</div><p>No expenses on this day</p></div>';
  },

  _render30DayTrend() {
    const pts = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = toLocalISODate(d);
      pts.push({ date: ds, amt: sumAmt(expsIn(AppState.expenses, ds)) });
    }

    destroyChart('dv-trend');
    registerChart('dv-trend', new Chart(
      document.getElementById('ch-dv-trend').getContext('2d'), {
        type: 'line',
        data: {
          labels: pts.map(p => {
            const d = new Date(p.date + 'T00:00:00');
            return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
          }),
          datasets: [{
            data: pts.map(p => p.amt),
            borderColor: 'rgba(74,222,128,0.8)',
            backgroundColor: 'rgba(74,222,128,0.07)',
            fill: true, tension: 0.4, pointRadius: 2, borderWidth: 2,
            pointBackgroundColor: 'rgba(74,222,128,0.8)',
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
