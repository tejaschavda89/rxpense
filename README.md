# ₹xpense — Personal Finance Dashboard

A fully local expense tracker with day/month/year analytics.
Data is stored in a **local SQLite database** served by a small Node.js
backend on your machine — nothing is sent anywhere, no account, no cloud,
no paid services. Visible from any browser/device on your machine (or LAN)
that can reach the server.

---

## 📁 Project Structure

```
rxpense/
│
├── index.html                  ← App shell (served by the local backend)
├── package.json                ← `npm start` → launches the local server
├── migrate-to-turso.js         ← One-time script to migrate data to Turso cloud
├── vercel.json                 ← Routes /api/* to the serverless function on Vercel
├── api/
│   └── index.js                ← Vercel serverless entry (reuses server/server.js)
│
├── server/
│   ├── server.js               ← Local HTTP server (static files + REST API)
│   ├── auth.js                 ← Login, PIN unlock, signed session cookies
│   ├── db.js                   ← SQLite storage layer (node:sqlite, zero deps)
│   └── data/                   ← rxpense.sqlite lives here (created on first run)
│
├── css/
│   ├── base.css                ← Variables, reset, layout (sidebar, topbar, shell)
│   └── components.css          ← UI components (cards, forms, modals, charts, lists)
│
├── js/
│   ├── db.js                   ← API client (talks to the local backend over fetch)
│   ├── auth.js                 ← Lock screen, PIN unlock, Settings → Security
│   ├── state.js                ← App state, defaults, load/save helpers
│   ├── utils.js                ← Formatting, DOM helpers, chart config
│   ├── expenses.js             ← Expense CRUD (add, edit, delete)
│   ├── app.js                  ← Navigation, Modal manager, app init
│   │
│   └── views/
│       ├── dashboard.js        ← Dashboard view (stats, donut, daily bar)
│       ├── day.js              ← Day view (calendar heatmap, day panel, 30-day trend)
│       ├── month.js            ← Month view (daily bar, category donut, weeks, top expenses)
│       ├── year.js             ← Year view (12-month bar, category bar, month cards, YoY, cumulative)
│       ├── allExpenses.js      ← All expenses list with search/filter/sort/date-range + total amount
│       ├── savings.js          ← Savings view (all-time card, monthly breakdown, cumulative column)
│       └── settings.js         ← Settings (income, salary revisions, categories, export/import/clear)
│
└── README.md
```

---

## 🚀 How to Use

1. **Start the local server** (requires [Node.js](https://nodejs.org) ≥ 22.5):
   ```bash
   npm start
   ```
   This launches a small Node HTTP server on **http://localhost:5174** that
   serves the app and reads/writes a local SQLite file at
   `server/data/rxpense.sqlite`.
2. **Open http://localhost:5174** in Chrome/Firefox/Edge — from this machine
   or any other device on the same network.
3. Go to **Settings → Income** and set your monthly income first.
4. Click **Add Expense** or the **＋ Add** button to log expenses.
5. Navigate with the **‹ ›** arrows in the top bar to shift day/month/year.

Data now lives in one shared SQLite file rather than per-browser storage, so
opening the app from a different browser or device shows the same data —
as long as it can reach the server.

---

## 🔒 Login & PIN

The app (and every `/api/*` endpoint) requires signing in.

- **Username & password** come from environment variables. Without them
  the server refuses every request:
  - `APP_USERNAME`: your login name
  - `APP_PASSWORD`: a long, unique password
  - `SESSION_SECRET` (optional): signing key for login cookies. If unset, a
    random one is generated and stored in the database.
- **PIN for quick unlock:** after signing in, go to **Settings → Security**
  and set a 4–6 digit PIN. On any device where you've signed in with your
  password in the last 30 days, you can then unlock with just the PIN.
- **Auto-lock:** the screen locks after 15 minutes of inactivity, and the
  server session expires after 30 minutes without requests. Use **🔒 Lock**
  in the sidebar to lock right away.
- **Brute-force protection:** 5 wrong passwords lock sign-in for 15
  minutes. 5 wrong PINs sign out every device, after which you need the
  password again.
- **Sign out all devices** (Settings → Security) revokes every session and
  trusted device at once.

Run locally: copy `.env.example` to `.env`, fill in the values, then run
`npm start`. It loads `.env` automatically, and git ignores that file.

---

## 📊 Views

| View | Description |
|------|-------------|
| **Dashboard** | Monthly snapshot — budget, recent expenses, category split, daily bar |
| **Day View** | Calendar heatmap with color intensity by spend. Click any day for details. 30-day trend line. |
| **Month View** | Daily bar chart, category donut, week-by-week table, top expenses, searchable list |
| **Year View** | 12-month bar (spent vs income), category totals, month cards, year-over-year, cumulative line |
| **All Expenses** | Full history with search, category filter, sort, date-range filter, and **filtered total amount** |
| **Savings** | All-time savings card (till today), monthly breakdown table with **cumulative column** |
| **Settings** | Set income, manage **salary revisions** (appraisals), categories, export CSV/JSON, import backup |

---

## 💰 Salary Revisions (Appraisals)

You can manage salary changes over time without losing history:

- Go to **Settings → Salary Revisions**
- Enter the year, month, and **increment amount** (e.g. ₹10,000 hike)
- From that month onward, income = default salary + revision increment
- Multiple revisions are supported — only the latest applicable one is used
- Income entries (bonus, freelance, etc.) are always added on top

Example: Default ₹98,000 + ₹10,000 revision from Aug 2026 → ₹1,08,000/mo from August onward.

---

## 💾 Data Storage

- Stored in a **local SQLite database** (`server/data/rxpense.sqlite`),
  written to disk by the bundled Node server — survives app/browser restarts
  and is shared across every browser/device that points at it
- No account, no cloud, no paid services, no internet required for storage
  (fonts/charts still load from a CDN)
- **Export JSON** regularly as backup
- Import JSON to restore or migrate to another machine

### Moving to Turso (cloud-hosted SQLite)

Run `migrate-to-turso.js` to push all data to Turso without losing anything:

```bash
TURSO_URL="libsql://your-db.turso.io" \
TURSO_TOKEN="eyJ..." \
node migrate-to-turso.js
```

`server/db.js` automatically uses Turso whenever `TURSO_URL` is set, and the
local file otherwise — the REST contract and entire frontend stay unchanged.

### Deploying to Vercel

Vercel doesn't run `npm start`; `/api/*` is served by `api/index.js`
(routed via `vercel.json`), which reuses the same handler as the local server.
Set `TURSO_URL`, `TURSO_TOKEN`, `APP_USERNAME` and `APP_PASSWORD` in
**Vercel → Project → Settings → Environment Variables**, then redeploy.

---

## ⌨️ Quick Tips

- The **‹ ›** arrows in the top-bar shift the period depending on current view
- In **Day View**, click any calendar cell to see that day's expenses
- In **Year View**, click a month card to jump to that Month View
- Modal can be closed with the **✕** button, **Cancel** button, or clicking outside it
- Savings view only shows months where expenses were actually recorded (no phantom months)
- All Expenses total updates live as you filter/search

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla HTML5 + CSS3 + JavaScript (ES2020) |
| Charts | Chart.js 4.4 (CDN) |
| Backend | Node.js `http` server, zero npm dependencies (`server/server.js`) |
| Storage | SQLite via Node's built-in `node:sqlite` (`server/db.js`) — local file, free & open-source |
| Cloud (optional) | Turso via `@libsql/client` — drop-in replacement for `server/db.js` |
| Fonts | Plus Jakarta Sans + JetBrains Mono (Google Fonts) |
