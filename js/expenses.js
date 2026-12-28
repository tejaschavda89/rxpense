/* ═══════════════════════════════════
   js/expenses.js — Expense CRUD
   ═══════════════════════════════════ */

const Expenses = {

  /** Save new or updated expense from the Add form */
  async saveFromForm() {
    const amount   = parseFloat(document.getElementById('f-amt').value);
    const date     = document.getElementById('f-date').value;
    const category = document.getElementById('f-cat').value;
    const note     = document.getElementById('f-note').value.trim();
    const extra    = document.getElementById('f-extra').value.trim();
    const editId   = document.getElementById('f-eid').value;

    if (!amount || amount <= 0) { toast('Enter a valid amount', 'error'); return; }
    if (!date)  { toast('Select a date', 'error'); return; }
    if (!note)  { toast('Enter a title', 'error'); return; }

    const exp = {
      id:       editId || uid(),
      amount,
      date,
      ym:       toYM(date),
      year:     toYear(date),
      category,
      note,
      extra,
      created:  Date.now(),
    };

    await DB.put('expenses', exp);

    const idx = AppState.expenses.findIndex(e => e.id === exp.id);
    if (idx > -1) AppState.expenses[idx] = exp;
    else          AppState.expenses.push(exp);

    toast(editId ? 'Expense updated ✓' : 'Expense saved ✓');
    this.clearForm();
    Nav.go('expenses', document.querySelector('[data-v=expenses]'));
    UI.updateSidebarStats();
  },

  clearForm() {
    ['f-amt', 'f-note', 'f-extra'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('f-date').value  = today();
    document.getElementById('f-eid').value   = '';
    document.getElementById('f-form-title').textContent = 'New Expense';
  },

  delete(id) {
    const e = AppState.expenses.find(x => x.id === id);
    const c = e ? AppState.getCat(e.category) : null;
    ConfirmDialog.ask({
      title:   'Delete this expense?',
      message: 'It will be removed from your expenses and all reports.',
      doneTitle:   'Expense deleted',
      doneMessage: 'Your expenses and reports have been updated.',
      item: e && {
        name:   e.note,
        color:  c.color,
        icon:   (c.name || '?').trim().charAt(0).toUpperCase(),
        meta:   `${c.name} · ${fmtDate(e.date)}`,
        amount: fmt(e.amount),
      },
      action: async () => {
        await DB.delete('expenses', id);
        AppState.expenses = AppState.expenses.filter(x => x.id !== id);
        Views.refresh();
        UI.updateSidebarStats();
      },
    });
  },

  openEdit(id) {
    const e = AppState.expenses.find(x => x.id === id);
    if (!e) return;
    populateCatSelect('m-cat');
    document.getElementById('m-id').value    = e.id;
    document.getElementById('m-amt').value   = e.amount;
    document.getElementById('m-date').value  = e.date;
    document.getElementById('m-cat').value   = e.category;
    document.getElementById('m-note').value  = e.note;
    document.getElementById('m-extra').value = e.extra || '';
    Modal.open('edit-modal');
  },

  async saveFromModal() {
    const id  = document.getElementById('m-id').value;
    const exp = {
      id,
      amount:   parseFloat(document.getElementById('m-amt').value),
      date:     document.getElementById('m-date').value,
      ym:       toYM(document.getElementById('m-date').value),
      year:     toYear(document.getElementById('m-date').value),
      category: document.getElementById('m-cat').value,
      note:     document.getElementById('m-note').value.trim(),
      extra:    document.getElementById('m-extra').value.trim(),
      created:  Date.now(),
    };
    await DB.put('expenses', exp);
    const idx = AppState.expenses.findIndex(e => e.id === id);
    if (idx > -1) AppState.expenses[idx] = exp;
    Modal.close('edit-modal');
    toast('Updated ✓');
    Views.refresh();
  },
};
