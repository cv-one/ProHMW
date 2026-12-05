# Roadmap

## ✅ Phase 1: app on each device (v0.1)

Trades, companies, activity log, waiting list, todos, contacts, documents, notes, sharing,
English/German, dark/light, offline, installable, export/import, update banner.

## ✅ Phase 2: Google Drive sync (v0.2)

A Google Apps Script in your own account (`server/Code.gs`) keeps the data and documents in a
`Project HMW` Drive folder. Devices sync with it using a private sync key, and your partner connects
with an e-mailed link. Setup: [SYNC-SETUP.md](SYNC-SETUP.md).

*Why not "Sign in with Google" in the browser?* Browser sign-in tokens expire every hour and can
only be renewed with a popup, so you'd re-authorise several times a day on the phone. With the narrow
Drive permission, a shared folder also does not give your partner's app access to the files inside
it. The script avoids both problems.

## Phase 3: comfort features

- Optional automatic phone/e-mail lookup from a company website, via a tiny free helper service
  (Cloudflare Worker), because browsers can't read other websites directly.
- Reminders: a notification when a waiting item becomes overdue or a todo is due.
- Documents available offline on the phone (cached copies of Drive files).

## Phase 4: ideas

- Budget overview per trade with payments (deposit, partial, final invoice).
- Floor plan with pins (where which socket, tile, lamp goes).
- Optional Android app wrapper (Trusted Web Activity) if a "real" APK is ever needed. It would still
  load the hosted app, so updates stay automatic.
