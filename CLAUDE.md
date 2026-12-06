# Project HMW: notes for AI-assisted changes

Renovation planning PWA. Plain ES modules, **no build step**. Same code serves Mac and Android.

## Rules
- Don't add a bundler, framework or npm dependency without being asked. UI = Preact + htm from `js/vendor/preact-htm.js` (`html\`...\``).
- Every user-visible text goes through `t('key')` and needs **both** languages in `js/i18n.js` (`[en, de]`). The tests fail on missing or unused keys.
- Data changes only through `js/store.js` (`create/update/remove/addEntry/...`). Items keep `updatedAt` and are deleted as tombstones (`deleted: true`). That's what makes merging/sync work, so never hard-delete from `state`.
- Per-device settings (language, theme, layout) go in `js/prefs.js`. Shared data (names, e-mails, project) goes in `store.settings`.
- Styling: tokens at the top of `css/app.css`. Phone layout is the `@media (max-width: 760px)` block at the end.
- New kind of data: add it to `COLLECTIONS` in `js/store.js`; the sync script (v2+) accepts any collection name, so `Code.gs` needs no change. If the client ever needs a newer script, raise `SERVER_VERSION` (Code.gs) and `SERVER_NEEDED` (sync.js): the app then shows update steps and re-sends everything once the script is updated. Optional script features use their own minimum instead (e.g. `CALENDAR_NEEDED = 3` for the shared Google Calendar, `PHOTOS_NEEDED = 4` for photo folders), so an older script keeps syncing.
- Sync: `js/sync.js` ⇄ `server/Code.gs` (Apps Script, deployed by the user). Protocol and merge rules are covered by `tests/sync.test.js`. After changing `Code.gs`, the user must create a **new deployment version** in the Apps Script editor; keep it backwards-compatible.
- Release: new entry at the top of `version.js` (en + de notes). If you add a file that must work offline on first launch, add it to `CORE` in `sw.js`.

## Check
- `./scripts/test.sh`: unit tests + every module loads (Node, or macOS JavaScriptCore).
- Manual: `python3 -m http.server 8000` → http://localhost:8000. Try it at phone width as well.
