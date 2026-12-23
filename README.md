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
│
├── server/
│   ├── server.js               ← Local HTTP server (static files + REST API)
│   ├── db.js                   ← SQLite storage layer (node:sqlite, zero deps)
│   └── data/                   ← rxpense.sqlite lives here (created on first run)
│
├── css/
│   ├── base.css                ← Variables, reset, layout (sidebar, topbar, shell)
│   └── components.css          ← UI components (cards, forms, modals, charts, lists)
│
├── js/
│   ├── db.js                   ← API client (talks to the local backend over fetch)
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
│       ├── allExpenses.js      ← All expenses list with search/filter/sort/date-range
│       └── settings.js         ← Settings (income, categories, export/import/clear)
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

## 📊 Views

| View | Description |
|------|-------------|
| **Dashboard** | Monthly snapshot — budget, recent expenses, category split, daily bar |
| **Day View** | Calendar heatmap with color intensity by spend. Click any day for details. 30-day trend line. |
| **Month View** | Daily bar chart, category donut, week-by-week table, top expenses, searchable list |
| **Year View** | 12-month bar (spent vs income), category totals, month cards, year-over-year, cumulative line |
| **All Expenses** | Full history with search, category filter, sort, and date-range filter |
| **Settings** | Set income, manage categories, export CSV/JSON, import backup, clear data |

---

## 💾 Data Storage

- Stored in a **local SQLite database** (`server/data/rxpense.sqlite`),
  written to disk by the bundled Node server — survives app/browser restarts
  and is shared across every browser/device that points at it
- No account, no cloud, no paid services, no internet required for storage
  (fonts/charts still load from a CDN)
- **Export JSON** regularly as backup
- Import JSON to restore or migrate to another machine

### Adding a cloud database later

The frontend never talks to SQLite directly — `js/db.js` is a thin REST
client that calls `/api/expenses` and `/api/meta/:key` on the local server,
and `server/db.js` is the only file that knows about SQLite. To move to a
hosted database later, swap the implementation inside `server/db.js` (and
point `server/server.js` at it) — the REST contract and the entire frontend
stay unchanged.

---

## ⌨️ Quick Tips

- The **‹ ›** arrows in the top-bar shift the period depending on current view
- In **Day View**, click any calendar cell to see that day's expenses
- In **Year View**, click a month card to jump to that Month View
- Modal can be closed with the **✕** button, **Cancel** button, or clicking outside it

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla HTML5 + CSS3 + JavaScript (ES2020) |
| Charts | Chart.js 4.4 (CDN) |
| Backend | Node.js `http` server, zero npm dependencies (`server/server.js`) |
| Storage | SQLite via Node's built-in `node:sqlite` (`server/db.js`) — local file, free & open-source |
| Fonts | Plus Jakarta Sans + JetBrains Mono (Google Fonts) |
