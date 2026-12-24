// Clicking a date field's calendar icon, or anywhere else in the field,
// must open the date picker. Runs in real Chrome against every date field
// in index.html, with the app's own CSS and js/datepicker.js.
//   npm test                         (CHROME_PATH=... to point at another Chrome)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const chrome = process.env.CHROME_PATH
  || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// The real date inputs from index.html, minus inline handlers that need the whole app.
const fields = readFileSync(root + 'index.html', 'utf8')
  .match(/<input type="date"[^>]*>/g)
  .map(tag => tag.replace(/\son\w+="[^"]*"/g, ''));
const ids = fields.map(tag => tag.match(/id="([^"]+)"/)[1]);

const page$ = `<!DOCTYPE html><html><head>
  <link rel="stylesheet" href="${pathToFileURL(root + 'css/base.css')}">
  <link rel="stylesheet" href="${pathToFileURL(root + 'css/components.css')}">
  </head><body style="padding:24px">
  ${fields.map(f => `<p style="width:260px">${f}</p>`).join('\n')}
  <script src="${pathToFileURL(root + 'js/datepicker.js')}"></script>
  </body></html>`;

let browser, page;
const skip = existsSync(chrome) ? false : `Chrome not found at ${chrome} (set CHROME_PATH)`;

before(async () => {
  if (skip) return;
  browser = await puppeteer.launch({
    executablePath: chrome, headless: !process.env.HEADFUL,
  });
  page = await browser.newPage();
  await page.goto('file://' + root + 'index.html'); // a file:// origin so the local CSS/JS load
  await page.setContent(page$, { waitUntil: 'load' });
  await page.bringToFront();
});
after(() => browser?.close());

const pause = ms => new Promise(r => setTimeout(r, ms));

async function closePicker() {
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  await pause(150);
}

// Click the field at its icon (right edge) or its text (left side); report if the picker opened.
async function clickOpens(id, where) {
  await closePicker();
  const r = await page.$eval('#' + id, el => {
    el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(where === 'icon' ? r.x + r.w - 20 : r.x + 25, r.y + r.h / 2);
  await pause(300);
  const open = await page.$eval('#' + id, el => el.matches(':open'));
  await closePicker();
  return open;
}

test('index.html has date fields to test', { skip }, () => {
  assert.ok(ids.length >= 8, `found ${ids.length}: ${ids}`);
});

for (const value of ['', '2026-12-24']) {
  const label = value ? 'with a date' : 'empty';
  for (const id of ids) {
    test(`#${id} (${label}): clicking the calendar icon opens the picker`, { skip }, async () => {
      await page.$eval('#' + id, (el, v) => { el.value = v; }, value);
      assert.equal(await clickOpens(id, 'icon'), true);
    });
    test(`#${id} (${label}): clicking the field's text opens the picker`, { skip }, async () => {
      await page.$eval('#' + id, (el, v) => { el.value = v; }, value);
      assert.equal(await clickOpens(id, 'text'), true);
      assert.equal(await page.$eval('#' + id, el => el.value), value, 'value unchanged');
    });
  }
}

test('each click opens the picker exactly once (the icon does not toggle it shut)', { skip }, async () => {
  for (const id of ids) {
    await closePicker();
    const calls = await page.$eval('#' + id, el => {
      let n = 0;
      const real = el.showPicker;
      el.showPicker = function () { n++; return real.call(this); };
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      el.showPicker = real;
      return { n, defaultPrevented: ev.defaultPrevented };
    });
    assert.deepEqual(calls, { n: 1, defaultPrevented: true }, `#${id}`);
  }
  await closePicker();
});

test('typing a date with the keyboard still works and fires change', { skip }, async () => {
  for (const id of ids) {
    await closePicker();
    await page.$eval('#' + id, el => {
      el.value = '';
      el.dataset.changes = '0';
      el.addEventListener('change', () => { el.dataset.changes++; });
    });
    // Type 15 March 2026 in the day/month/year order this browser's locale shows.
    const digits = await page.evaluate(() => new Intl.DateTimeFormat(navigator.language)
      .formatToParts(new Date(2026, 2, 15))
      .map(p => ({ day: '15', month: '03', year: '2026' })[p.type] || '').join(''));
    await page.focus('#' + id);
    await page.keyboard.type(digits);
    const got = await page.$eval('#' + id, el => ({ value: el.value, changed: el.dataset.changes > 0 }));
    assert.deepEqual(got, { value: '2026-03-15', changed: true }, `#${id}`);
  }
});

test('other inputs are left alone', { skip }, async () => {
  const prevented = await page.evaluate(() => {
    const t = document.body.appendChild(document.createElement('input'));
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    t.dispatchEvent(ev);
    t.remove();
    return ev.defaultPrevented;
  });
  assert.equal(prevented, false);
});
