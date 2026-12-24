/* ═══════════════════════════════════
   js/datepicker.js — Open the date picker on any click in a date field
   ═══════════════════════════════════ */

// Chrome/Edge only open the native picker from the small calendar icon.
// Open it from anywhere in the field, through one opener only: the icon's
// own default action runs after this listener and would toggle the picker
// shut again, so it is cancelled and showPicker() opens it for every click.
document.addEventListener('click', e => {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.type !== 'date') return;
  if (input.disabled || input.readOnly || typeof input.showPicker !== 'function') return;
  e.preventDefault();
  try { input.showPicker(); } catch (_) { /* not allowed here: keep the field usable */ }
});
