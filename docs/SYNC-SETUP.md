# Set up Google Drive sync (once, about 5 minutes)

A small script runs in **your** Google account and keeps all Project HMW data and documents in a
folder called **Project HMW** in your Google Drive. Your Mac, your phone and your partner's phone
all sync through it. Nobody else (not GitHub, not the app's website) ever sees the data.

## 1. Create the script

1. Open <https://script.google.com> (signed in with your Google account) → **New project**.
2. Rename it (top left) to **Project HMW Sync**.
3. Delete the example code and paste the contents of [`server/Code.gs`](../server/Code.gs).
   In the app: *Settings → Google Drive sync → Copy script*.
4. Click 💾 **Save**.

## 2. Run `setup` once

1. In the toolbar, choose the function **setup** and click **▶ Run**.
2. Google asks for permission. Choose your account → *Advanced* → *Go to Project HMW Sync (unsafe)*
   → **Allow**. ("Unsafe" only means Google hasn't reviewed your own private script.)
3. The *Execution log* shows a line with **SYNC KEY**. Copy that key.
4. A **Project HMW** folder now exists in your Google Drive.

## 3. Deploy it as a web app

1. **Deploy → New deployment** → click ⚙ next to *Select type* → **Web app**.
2. *Execute as:* **Me** · *Who has access:* **Anyone** → **Deploy**.
3. Copy the **Web app URL** (it ends in `/exec`).

"Anyone" is needed so the app can reach the script without a Google sign-in on every device.
The sync key protects it: without the key the script answers nothing.

## 4. Connect the app

- **Mac:** *Settings → Google Drive sync* → paste the URL and the key → **Connect**.
  Data already in the app is uploaded.
- **Your phone and your partner's phone:** *Settings → Google Drive sync → Send link by e-mail*
  (or *Copy link*). Open the link on the phone in Chrome → **Connect** → Chrome menu ⋮ →
  *Add to home screen* → *Install*.

## Good to know

- **Offline:** changes are saved on the device and synced when you're back online.
- **Conflicts:** if the same item is edited on two devices, the newer edit wins. Different items
  never overwrite each other.
- **Backups:** the folder keeps one `hmw-backup-YYYY-MM-DD.json` per day (last 14 days).
- **Documents** are uploaded to `Project HMW/Documents` (up to 25 MB each) and downloaded on a
  device the first time you open them.
- **If the key ever leaks:** in the script editor run **resetKey**, then reconnect each device with
  the new key.
- **After an update of `Code.gs`:** paste the new code → *Deploy → Manage deployments* → ✏️ Edit →
  *Version: New version* → *Deploy*. The URL stays the same.

## Optional: shared Google Calendar (script version 3)

1. Update the script as above, but before deploying choose the function **authorizeCalendar** at the
   top of the editor, click **Run** and allow calendar access. Then deploy a new version.
2. In Google Calendar create a calendar (e.g. "Project HMW") and share it with your partner with
   "Make changes to events".
3. In the app: *Settings → Shared Google Calendar → Load my calendars*, pick it.

Todos and appointments with the "shared calendar" box ticked are then created, updated and removed
there by the script (up to 25 per sync; the rest follows within seconds). The calendar page in the
app also shows the calendar's other events. Events stay in the calendar if you stop using it.

## Photo folders (script version 4)

Photos are shared once the script is version 4: copy the script again, replace the code, save, and
deploy a new version (no new permission needed). Each photo folder of the app then gets a folder
`Project HMW/Photos/<date> <title>` in Drive; it is renamed and trashed together with the folder in
the app. Small previews go to `Photos/_thumbnails`. Until the update, photos stay on the device where
they were added; everything else keeps syncing.
