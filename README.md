# Project HMW

Planning app for the apartment renovation: trades (planning & advice, bathroom, kitchen, walls, electrical, floors …),
the companies for each trade, everything that happened with them (inquiries, calls, site visits,
offers, orders), what we're still **waiting for**, todos for both of us, contacts, documents and notes.

- **One app for Mac and Android.** It's an installable web app (PWA), so the same code runs on both
  and new features show up everywhere at once.
- **Works offline.** Data is stored on the device, and changes save immediately.
- **English / Deutsch**, dark and light theme, a VS Code-style layout on the desktop and bottom
  navigation on the phone.
- **No build step, no dependencies to update.** Plain JavaScript modules plus one vendored 13 KB
  UI library ([Preact](https://preactjs.com) + [htm](https://github.com/developit/htm)).

## Features

| Area | What it does |
|---|---|
| Overview | Key numbers (waiting, todos, offers, awarded trades, budget), trade cards, waiting list, next appointments, todos |
| Trades | Companies per trade, **offer comparison** (lowest offer marked), budget vs. committed amount, todos, notes, documents |
| Companies | Contact details (tap to call or mail, open the website), **several contact people** (role, phone, e-mail), status pipeline (new → contacted → site visit → offer → hired / declined), **activity log** |
| Activity log | Who you spoke with; inquiry, call, e-mail, appointment (into Google Calendar or as an .ics file), offer (amount, valid until, PDF), follow-up, order, declined, note |
| Waiting | Every open request across all companies. Overdue ones come first. One click closes it, logs a follow-up or logs the reply |
| Todos | Quick add, assign to me / partner / both, due date + optional time with quick picks, grouped (overdue, today, next 7 days …), linked to a company and its contact person, add to Google Calendar, share. Companies have a "Todo" button for follow-ups |
| Contacts | People (property management, architect …) plus all companies, A–Z, searchable |
| Documents | Upload once (drag & drop on the Mac), link to a trade, company or General entry or keep them internal, **tags**, **document date** (the day it was added; change it to the date in the document, or read it from PDF / photo metadata), filter by tag, period and source, sort by date or name, group by trade, tag, type or month |
| Photos | **Photo folders** per room or construction phase with title, date, description, tags, trades and companies (shown on their pages). Add photos from the phone gallery or by drag & drop; they are shrunk to 3200 px (WebP where the browser can write it, else JPEG, location data removed) with a small preview. Viewer with swipe, zoom (double-click/-tap, pinch, ⌘ + scroll), captions, cover and **tags per photo** (e.g. room); "All photos" view across folders, filtered by photo tag. Photos are **mirrored on each device** in the background after every sync (all / full photos on Wi-Fi only / previews only, per device). Select several photos to **send them as JPG** via the share menu (mail, WhatsApp). Shared via Drive folders `Photos/<date> <title>` (script v4) |
| General | Everything about the flat that isn't the renovation: property management, insurance, energy & internet, authorities, bank … with contract/policy numbers (tap to copy) and their own documents |
| Links | Useful websites with tags, tag filter, sorting (A–Z, newest, website) and grouping (tag, trade) |
| Tags | Select several documents or links and tag them at once; rename or delete a tag everywhere |
| Notes | Free text with autosave, optionally per trade, pin important ones |
| Calendar | Month view and list of every date in the app (todos, appointments, deadlines, activity log). Optional **shared Google Calendar** (script v3): todos and appointments you tick go into it and stay up to date; its other events show too. Filters: only in the app / app + calendar / other calendar events, and by kind |
| Share | Any todo, note, entry or company: e-mail it to your partner, use Android's share menu (WhatsApp, Gmail …), or copy it |
| Phone/e-mail finder | Paste a company's contact page and the app picks out the phone numbers and e-mail addresses |
| Search | ⌘K / Ctrl+K: jump to anything or run a command |

## Run it locally

```sh
cd ProHMW
python3 -m http.server 8000
# open http://localhost:8000
```

## Install it as an app

**Mac (Chrome or Edge):** open the app's address, then click the install icon in the address bar
(or ⋮ → *Cast, save and share* → *Install page as app*). It opens in its own window with a Dock icon.
**Mac (Safari):** *File → Add to Dock*.

**Android (Pixel):** open the address in Chrome, then ⋮ → *Add to home screen* → *Install*.

Updates install themselves: when a new version is online, the app shows *"New version available"*
with the release notes, and you tap *Update now*.

## Where the data lives

Every device keeps a full copy in the browser (IndexedDB), so the app works offline and opens instantly.

With **Google Drive sync** (*Settings → Google Drive sync*), a small Google Apps Script in your own
Google account ([server/Code.gs](server/Code.gs)) stores everything in a `Project HMW` folder in your
Drive: `hmw-data.json`, a `Documents/` folder, a `Photos/` folder (one sub-folder per photo folder) and a daily backup. All devices sync with it,
including your partner's phone, which you connect with a link. Setup:
[docs/SYNC-SETUP.md](docs/SYNC-SETUP.md).

*Settings → Data & backup* also has **Export** (a JSON file) and **Import / merge**.

## Release a new version

1. Make the change (and add or adjust tests in `tests/`).
2. Run `./scripts/test.sh`.
3. Add an entry at the **top** of `version.js` with a new version number and short notes in English
   and German.
4. Commit and push to `main`. GitHub Actions runs the tests and publishes to GitHub Pages.

Installed apps pick up the new version the next time they open or come back to the foreground.

## One-time GitHub setup

1. Create the repository and push this folder.
2. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
3. The app is then at `https://<your-user>.github.io/<repo>/`.

GitHub Pages is free for public repositories. The code contains no personal data or secrets, and
your project data never goes into the repo. For a private repository, GitHub Pages needs a paid plan;
Cloudflare Pages (free) is the alternative.

## Project structure

```
index.html              app shell
version.js              version + release notes (single source of truth)
sw.js                   service worker: offline cache + update detection
manifest.webmanifest    install metadata (name, icons)
css/app.css             all styles; colour tokens for dark/light at the top
js/
  main.js               start-up, layout, routing, keyboard shortcuts, updates
  store.js              data store: CRUD, queries, merge/import/export
  model.js              entry types, statuses, default trades
  i18n.js               translations [English, German] + date/money formatting
  utils.js              helpers (dates, phone/e-mail finder, calendar files …)
  sync.js               Google Drive sync (talks to server/Code.gs)
  db.js / prefs.js      IndexedDB wrapper / per-device preferences
  router.js / ui.js     #/routes / dialogs, toasts, palette state
  icons.js              inline SVG icons
  components/           layout (activity bar, explorer, tabs, status bar), forms, palette
  views/                one file per page
  vendor/preact-htm.js  UI library (Preact 10 + htm 3.1.1, unmodified)
server/Code.gs          sync server (Google Apps Script, runs in your Google account)
tests/                  unit tests, sync tests (server against a fake Drive), "every module loads"
scripts/test.sh         runs the tests (Node, or macOS' built-in JavaScriptCore)
```

## Common changes

- **New kind of data (collection):** add it to `COLLECTIONS` in `js/store.js`. The sync script
  (version 2 and later) accepts any collection name, so `server/Code.gs` needs no change.
- **New text:** add a key to `js/i18n.js` with both languages: `'my.key': ['English', 'Deutsch']`.
  The tests fail if a key is missing or unused.
- **New log entry type:** add it to `ENTRY_TYPES` in `js/model.js`, plus `entry.<id>` and
  `entry.titlePh.<id>` in `i18n.js`.
- **New trade icon:** add an SVG path to `js/icons.js` and its name to `TRADE_ICONS` in `js/model.js`.
- **New page:** add a file in `js/views/`, a `case` in `View()` in `js/main.js`, and a label in
  `routeInfo()` in `js/components/layout.js`.
