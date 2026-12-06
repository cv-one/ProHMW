/**
 * Project HMW – sync server (Google Apps Script).
 *
 * Runs in YOUR Google account and keeps all project data + documents in a
 * "Project HMW" folder in your Google Drive. Every device (your Mac, your
 * phone, your partner's phone) talks to this script with a shared sync key.
 *
 * Setup (once, ~5 minutes) – see docs/SYNC-SETUP.md:
 *   1. script.google.com → New project → paste this file → Save.
 *   2. Run the function `setup` (allow access when asked). The log shows your sync key.
 *   3. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → Deploy.
 *   4. In the app: Settings → Sync → paste the web app URL and the sync key.
 *   5. Optional, shared Google Calendar: run the function `authorizeCalendar` once
 *      (allow calendar access), then pick the calendar in the app (Settings → Calendar).
 *
 * Photos (version 4) go to "Project HMW/Photos/<date> <folder title>", their small
 * previews to "Project HMW/Photos/_thumbnails".
 *
 * After changing this file: Deploy → Manage deployments → Edit → Version: New version.
 */

var FOLDER_NAME = 'Project HMW';
var DOCS_FOLDER_NAME = 'Documents';
var PHOTOS_FOLDER_NAME = 'Photos';
var THUMBS_FOLDER_NAME = '_thumbnails';
var DATA_FILE_NAME = 'hmw-data.json';
var BACKUP_PREFIX = 'hmw-backup-';
var BACKUPS_TO_KEEP = 14;
var COLLECTIONS = ['trades', 'companies', 'entries', 'todos', 'contacts', 'notes', 'documents', 'links', 'albums', 'photos', 'settings'];
// Drive files that belong to an item: trashed when the item is deleted.
var FILE_FIELDS = { documents: ['driveId'], photos: ['driveId', 'thumbId'] };
var MAX_THUMBS_PER_CALL = 40;
var MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
// Version 2: accepts any collection name, so new kinds of data in the app (like `links`)
// sync without changing this script again. The app warns when the script is older.
// Version 3: optional shared Google Calendar. Todos and appointments marked "in calendar"
// become events there (kept up to date, removed again), and the app can show the
// calendar's other events.
// Version 4: photo folders. Each folder of the app gets a Drive folder under "Photos"
// (renamed and trashed along with it); previews of all photos can be fetched in batches.
var SERVER_VERSION = 4;
var MAX_COLLECTIONS = 40;
var CAL_TAG = 'hmw';            // event tag: id of the app item an event belongs to
var CAL_OPS_PER_SYNC = 25;      // calendar writes per request (the rest follows with the next sync)
var CAL_MAX_DAYS = 400;         // longest range the app may read at once

function isCollectionName_(name) { return /^[a-z][a-zA-Z0-9]{0,30}$/.test(name); }
function collectionsOf_(obj) { return Object.keys(obj || {}).filter(isCollectionName_); }

/* ------------------------------------------------------------------ */
/* Setup & entry points                                                */
/* ------------------------------------------------------------------ */

/** Run once from the editor. Creates the Drive folder and the sync key. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('SYNC_KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('SYNC_KEY', key);
  }
  var folder = getFolder_();
  getDocsFolder_();
  saveData_(loadData_());
  Logger.log('Drive folder: ' + folder.getUrl());
  Logger.log('SYNC KEY (keep it private, paste it into the app): ' + key);
  return key;
}

/** Run once from the editor to allow calendar access (needed for the shared calendar). */
function authorizeCalendar() {
  var names = CalendarApp.getAllCalendars().map(function (c) { return c.getName(); });
  Logger.log('Calendar access OK. Your calendars: ' + names.join(', '));
  return names;
}

/** Run from the editor if the key ever leaked: all devices must reconnect with the new key. */
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('SYNC_KEY');
  return setup();
}

function doGet(e) {
  return json_(handle_((e && e.parameter) || {}));
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad request' }); }
  return json_(handle_(req));
}

function handle_(req) {
  try {
    if (!checkKey_(req.key)) return { ok: false, error: 'unauthorized' };
    switch (req.op) {
      case 'ping': {
        var data = loadData_();
        return { ok: true, rev: data.rev, items: countItems_(data), folderUrl: getFolder_().getUrl(), version: SERVER_VERSION, calendar: calendarBrief_() };
      }
      case 'sync': return withLock_(function () { return sync_(req); });
      case 'calendars': return calendars_();
      case 'setCalendar': return withLock_(function () { return setCalendar_(req); });
      case 'events': return events_(req);
      case 'upload': return upload_(req);
      case 'download': return download_(req);
      case 'uploadPhoto': return uploadPhoto_(req);
      case 'thumbs': return thumbs_(req);
      default: return { ok: false, error: 'unknown op' };
    }
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

/* ------------------------------------------------------------------ */
/* Sync: merge item by item, newest `updatedAt` wins                   */
/* ------------------------------------------------------------------ */

/**
 * req.changes = { collection: [item, ...] } – items changed on the device.
 * req.since   = last server revision the device has seen.
 * Returns every item stored after `since`, plus the new revision.
 */
function sync_(req) {
  var data = loadData_();
  var result = applyChanges_(data, req.changes || {});
  var cal = calendarSync_(data);
  if (result.accepted > 0 || (cal && cal.changed)) saveData_(data);
  if (result.accepted > 0) {
    result.trash.forEach(trashDoc_);
    result.albums.forEach(function (a) { try { updateAlbumFolder_(a); } catch (e) {} });
  }
  return { ok: true, version: SERVER_VERSION, rev: data.rev, accepted: result.accepted, changes: changesSince_(data, Number(req.since) || 0), calendar: publicCal_(cal) };
}

/** Pure function (unit-tested): merges incoming items into `data`. */
function applyChanges_(data, changes) {
  var accepted = 0, trash = [], albums = [];
  collectionsOf_(changes).forEach(function (col) {
    var list = changes[col];
    if (!Array.isArray(list)) return;
    if (!data.items[col] && collectionsOf_(data.items).length >= MAX_COLLECTIONS) return;
    var store = data.items[col] || (data.items[col] = {});
    list.forEach(function (item) {
      if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 64) return;
      var cur = store[item.id];
      if (cur && String(item.updatedAt || '') <= String(cur.updatedAt || '')) return;
      var copy = {};
      for (var k in item) if (k !== '_rev') copy[k] = item[k];
      // A deleted item's files go to the Drive trash; the tombstone remembers them.
      (FILE_FIELDS[col] || []).forEach(function (f) {
        if (item.deleted && cur && cur[f]) { if (!cur.deleted) trash.push(cur[f]); copy[f] = cur[f]; }
      });
      if (col === 'albums') albums.push(copy);
      data.rev += 1;
      copy._rev = data.rev;
      store[item.id] = copy;
      accepted += 1;
    });
  });
  return { accepted: accepted, trash: trash, albums: albums };
}

/** Pure function (unit-tested): all items stored after revision `since`. */
function changesSince_(data, since) {
  var out = {};
  collectionsOf_(data.items).forEach(function (col) {
    var store = data.items[col] || {};
    var list = [];
    for (var id in store) if ((store[id]._rev || 0) > since) list.push(store[id]);
    if (list.length) out[col] = list;
  });
  return out;
}

function countItems_(data) {
  var n = 0;
  collectionsOf_(data.items).forEach(function (col) {
    var store = data.items[col] || {};
    for (var id in store) if (!store[id].deleted) n += 1;
  });
  return n;
}

/* ------------------------------------------------------------------ */
/* Shared Google Calendar (optional)                                   */
/* ------------------------------------------------------------------ */

function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function isTime_(s) { return /^\d{2}:\d{2}$/.test(String(s || '')); }
function calId_() { return PropertiesService.getScriptProperties().getProperty('CAL_ID') || ''; }

/**
 * Pure function (unit-tested): the calendar event an app item should have, or null.
 * Todos with a due date (until done) and appointments, if marked `cal`.
 */
function eventFor_(col, x, items) {
  if (!x || x.deleted || !x.cal) return null;
  var c = x.companyId && items.companies ? items.companies[x.companyId] : null;
  if (c && c.deleted) c = null;
  var person = null;
  if (c && x.personId) (c.people || []).forEach(function (p) { if (p && p.id === x.personId) person = p; });
  var lines = [];
  if (c) lines.push(c.name);
  if (person) lines.push(person.name + (person.phone ? ' · ' + person.phone : ''));
  else if (c && c.phones && c.phones[0]) lines.push(c.phones[0]);
  if (x.notes) lines.push('', String(x.notes));
  lines.push('', '— Project HMW');
  var description = lines.join('\n').replace(/^\n+/, '');
  if (col === 'todos') {
    if (x.done || !isDate_(x.due)) return null;
    return { title: (c ? c.name + ': ' : '') + (x.title || ''), date: x.due, time: isTime_(x.time) ? x.time : '', minutes: 15, location: '', description: description };
  }
  if (col === 'entries') {
    if (x.type !== 'appointment' || !isDate_(x.date)) return null;
    var minutes = Number(x.durationMin) > 0 ? Number(x.durationMin) : 60;
    return { title: c ? c.name + (x.title ? ': ' + x.title : '') : (x.title || ''), date: x.date, time: isTime_(x.time) ? x.time : '', minutes: minutes, location: (c && c.address) || '', description: description };
  }
  return null;
}

/** Pure function (unit-tested): events to create/update (want) or delete (want: null). */
function planCalendar_(data) {
  var map = (data.calendar && data.calendar.events) || {};
  var ops = [], seen = {};
  ['todos', 'entries'].forEach(function (col) {
    var store = data.items[col] || {};
    for (var id in store) {
      var want = eventFor_(col, store[id], data.items);
      if (!want) continue;
      seen[id] = true;
      var h = JSON.stringify(want);
      if (!map[id] || map[id].h !== h) ops.push({ id: id, want: want, h: h });
    }
  });
  for (var id in map) if (!seen[id]) ops.push({ id: id, want: null });
  return ops;
}

/** Brings the calendar in line with the data (at most `limit` writes). Remembers event ids in data.calendar. */
function applyCalendar_(data, cal, limit) {
  if (!data.calendar || data.calendar.cal !== cal.getId()) data.calendar = { cal: cal.getId(), events: {} };
  var map = data.calendar.events, tz = cal.getTimeZone();
  var ops = planCalendar_(data), i = 0, changed = false, errors = [];
  for (; i < ops.length && i < limit; i++) {
    var op = ops[i], cur = map[op.id];
    try {
      var ev = cur && cur.e ? cal.getEventById(cur.e) : null;
      if (!op.want) { if (ev) ev.deleteEvent(); delete map[op.id]; }
      else { ev = writeEvent_(cal, ev, op.want, tz, op.id); map[op.id] = { e: ev.getId(), h: op.h }; }
      changed = true;
    } catch (e) { errors.push(String((e && e.message) || e)); }
  }
  return { changed: changed, pending: ops.length - i, errors: errors };
}

function writeEvent_(cal, ev, w, tz, id) {
  var start, end;
  if (w.time) { start = Utilities.parseDate(w.date + ' ' + w.time, tz, 'yyyy-MM-dd HH:mm'); end = new Date(start.getTime() + w.minutes * 60000); }
  else start = Utilities.parseDate(w.date + ' 12:00', tz, 'yyyy-MM-dd HH:mm'); // noon: the same day in every time zone nearby
  if (!ev) {
    ev = w.time ? cal.createEvent(w.title, start, end) : cal.createAllDayEvent(w.title, start);
    ev.setTag(CAL_TAG, id);
  } else {
    ev.setTitle(w.title);
    if (w.time) ev.setTime(start, end); else ev.setAllDayDate(start);
  }
  ev.setDescription(w.description);
  ev.setLocation(w.location);
  return ev;
}

/** Runs during every sync when a calendar is chosen. Never makes the sync itself fail. */
function calendarSync_(data) {
  var id = calId_();
  if (!id) return null;
  var info = { id: id, name: '', pending: 0, error: '', changed: false };
  try {
    var cal = CalendarApp.getCalendarById(id);
    if (!cal) { info.error = 'calendar not found'; return info; }
    info.name = cal.getName();
    var r = applyCalendar_(data, cal, CAL_OPS_PER_SYNC);
    info.changed = r.changed; info.pending = r.pending; info.error = r.errors[0] || '';
  } catch (e) { info.error = String((e && e.message) || e); }
  return info;
}

function publicCal_(info) { return info ? { id: info.id, name: info.name, pending: info.pending, error: info.error } : null; }

function calendarBrief_() {
  var id = calId_();
  if (!id) return null;
  try { var cal = CalendarApp.getCalendarById(id); return { id: id, name: cal ? cal.getName() : '', error: cal ? '' : 'calendar not found' }; }
  catch (e) { return { id: id, name: '', error: String((e && e.message) || e) }; }
}

/** Calendars this Google account can see, to pick the shared one. */
function calendars_() {
  var list = CalendarApp.getAllCalendars().map(function (c) {
    return { id: c.getId(), name: c.getName(), owned: c.isOwnedByMe() };
  });
  return { ok: true, current: calId_(), calendars: list };
}

/** Choose the shared calendar (id '' = stop). Existing app events in another calendar stay there. */
function setCalendar_(req) {
  var props = PropertiesService.getScriptProperties();
  var id = String(req.id || '');
  if (!id) { props.deleteProperty('CAL_ID'); return { ok: true, calendar: null }; }
  if (!CalendarApp.getCalendarById(id)) return { ok: false, error: 'calendar not found' };
  props.setProperty('CAL_ID', id);
  var data = loadData_();
  var cal = calendarSync_(data);
  if (cal && cal.changed) saveData_(data);
  return { ok: true, version: SERVER_VERSION, calendar: publicCal_(cal) };
}

/** Events of the shared calendar between two days (inclusive), for the app's calendar page. */
function events_(req) {
  var id = calId_();
  if (!id) return { ok: true, calendar: null, events: [] };
  if (!isDate_(req.from) || !isDate_(req.to)) return { ok: false, error: 'bad range' };
  var cal = CalendarApp.getCalendarById(id);
  if (!cal) return { ok: false, error: 'calendar not found' };
  var tz = cal.getTimeZone(), scriptTz = Session.getScriptTimeZone();
  var from = Utilities.parseDate(req.from + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
  var to = new Date(Utilities.parseDate(req.to + ' 00:00', tz, 'yyyy-MM-dd HH:mm').getTime() + 86400000);
  if (to - from > CAL_MAX_DAYS * 86400000 || to <= from) return { ok: false, error: 'bad range' };
  var list = cal.getEvents(from, to).slice(0, 1000).map(function (ev) {
    var allDay = ev.isAllDayEvent();
    return {
      id: ev.getId(), title: ev.getTitle(), allDay: allDay,
      start: allDay ? Utilities.formatDate(ev.getAllDayStartDate(), scriptTz, 'yyyy-MM-dd') : ev.getStartTime().toISOString(),
      end: allDay ? Utilities.formatDate(ev.getAllDayEndDate(), scriptTz, 'yyyy-MM-dd') : ev.getEndTime().toISOString(),
      location: ev.getLocation() || '', description: String(ev.getDescription() || '').slice(0, 1000),
      item: ev.getTag(CAL_TAG) || '', url: eventUrl_(ev.getId(), id),
    };
  });
  return { ok: true, calendar: { id: id, name: cal.getName() }, events: list };
}

function eventUrl_(eventId, calId) {
  var eid = Utilities.base64EncodeWebSafe(String(eventId).split('@')[0] + ' ' + calId).replace(/=+$/, '');
  return 'https://calendar.google.com/calendar/event?eid=' + eid;
}

/* ------------------------------------------------------------------ */
/* Documents                                                           */
/* ------------------------------------------------------------------ */

function upload_(req) {
  if (!req.data || !req.name) return { ok: false, error: 'missing file' };
  var bytes = Utilities.base64Decode(req.data);
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'file too large' };
  var blob = Utilities.newBlob(bytes, req.mime || 'application/octet-stream', String(req.name).slice(0, 200));
  var file = getDocsFolder_().createFile(blob);
  file.setDescription('Project HMW document ' + (req.docId || ''));
  return { ok: true, driveId: file.getId(), url: file.getUrl() };
}

function download_(req) {
  var file = docFile_(req.driveId);
  if (!file) return { ok: false, error: 'not found' };
  var blob = file.getBlob();
  return { ok: true, name: file.getName(), mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function trashDoc_(driveId) {
  var file = docFile_(driveId);
  if (file) file.setTrashed(true);
}

/**
 * Only our own files can be read or deleted with the sync key: those in the
 * Documents folder, the photo previews, and photos in a folder inside "Photos".
 */
function docFile_(driveId) {
  if (!driveId) return null;
  var file;
  try { file = DriveApp.getFileById(String(driveId)); } catch (e) { return null; }
  var docsId = getDocsFolder_().getId(), photosId = getPhotosFolder_().getId(), thumbsId = getThumbsFolder_().getId();
  var parents = file.getParents();
  while (parents.hasNext()) {
    var p = parents.next(), id = p.getId();
    if (id === docsId || id === thumbsId) return file;
    var up = p.getParents();
    while (up.hasNext()) if (up.next().getId() === photosId) return file;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Photos (version 4)                                                  */
/* ------------------------------------------------------------------ */

/** Name of a photo folder in Drive: "2026-12-06 Bathroom demolition" (the app sends the same). */
function albumFolderName_(a) {
  var name = ((a.date ? a.date + ' ' : '') + String(a.title || 'Album')).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return name.slice(0, 120) || 'Album';
}

/** The Drive folder of an app photo folder; created on first use when `name` is given. */
function albumFolder_(albumId, name) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(albumId || ''))) return null;
  var props = PropertiesService.getScriptProperties();
  var key = 'ALBUM_' + albumId;
  var find = function () {
    var id = props.getProperty(key);
    if (!id) return null;
    try { var f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
  };
  var folder = find();
  if (folder || !name) return folder;
  return withLock_(function () {
    var again = find(); // another device may just have created it
    if (again) return again;
    var created = getPhotosFolder_().createFolder(String(name).slice(0, 120));
    created.setDescription('Project HMW photo folder ' + albumId);
    props.setProperty(key, created.getId());
    return created;
  });
}

/** Keeps the Drive folder in step with the app: renamed with it, trashed with it. */
function updateAlbumFolder_(album) {
  var folder = albumFolder_(album.id);
  if (!folder) return;
  if (album.deleted) {
    folder.setTrashed(true);
    PropertiesService.getScriptProperties().deleteProperty('ALBUM_' + album.id);
    return;
  }
  var name = albumFolderName_(album);
  if (folder.getName() !== name) folder.setName(name);
}

function uploadPhoto_(req) {
  if (!req.data || !req.name || !req.photoId) return { ok: false, error: 'missing file' };
  var folder = albumFolder_(req.albumId, req.folder || albumFolderName_({}));
  if (!folder) return { ok: false, error: 'bad folder' };
  var bytes = Utilities.base64Decode(req.data);
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'file too large' };
  var file = folder.createFile(Utilities.newBlob(bytes, req.mime || 'image/jpeg', String(req.name).slice(0, 200)));
  file.setDescription('Project HMW photo ' + req.photoId);
  var thumbId = '';
  if (req.thumb) {
    var tb = Utilities.base64Decode(req.thumb);
    if (tb.length <= 2 * 1024 * 1024) {
      var thumb = getThumbsFolder_().createFile(Utilities.newBlob(tb, req.thumbMime || 'image/jpeg', String(req.photoId)));
      thumbId = thumb.getId();
    }
  }
  return { ok: true, driveId: file.getId(), thumbId: thumbId, url: file.getUrl() };
}

/** Several previews at once: { files: { driveId: { mime, data } } } (unknown ids are left out). */
function thumbs_(req) {
  var ids = Array.isArray(req.ids) ? req.ids.slice(0, MAX_THUMBS_PER_CALL) : [];
  var out = {};
  ids.forEach(function (id) {
    var file = docFile_(id);
    if (!file) return;
    var blob = file.getBlob();
    out[id] = { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
  });
  return { ok: true, files: out };
}

/* ------------------------------------------------------------------ */
/* Storage helpers                                                     */
/* ------------------------------------------------------------------ */

function getFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

function getDocsFolder_() {
  var parent = getFolder_();
  var it = parent.getFoldersByName(DOCS_FOLDER_NAME);
  return it.hasNext() ? it.next() : parent.createFolder(DOCS_FOLDER_NAME);
}

function getPhotosFolder_() {
  var parent = getFolder_();
  var it = parent.getFoldersByName(PHOTOS_FOLDER_NAME);
  return it.hasNext() ? it.next() : parent.createFolder(PHOTOS_FOLDER_NAME);
}

function getThumbsFolder_() {
  var parent = getPhotosFolder_();
  var it = parent.getFoldersByName(THUMBS_FOLDER_NAME);
  return it.hasNext() ? it.next() : parent.createFolder(THUMBS_FOLDER_NAME);
}

function dataFile_() {
  var folder = getFolder_();
  var it = folder.getFilesByName(DATA_FILE_NAME);
  return it.hasNext() ? it.next() : folder.createFile(DATA_FILE_NAME, JSON.stringify(emptyData_()), 'application/json');
}

function emptyData_() {
  var items = {};
  COLLECTIONS.forEach(function (c) { items[c] = {}; });
  return { schema: 1, rev: 0, items: items };
}

function loadData_() {
  var text = dataFile_().getBlob().getDataAsString('UTF-8');
  var data;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  if (!data || !data.items) data = emptyData_();
  COLLECTIONS.forEach(function (c) { data.items[c] = data.items[c] || {}; });
  data.rev = Number(data.rev) || 0;
  return data;
}

function saveData_(data) {
  var text = JSON.stringify(data);
  dataFile_().setContent(text);
  backup_(text);
}

/** One backup per day in the folder; older than BACKUPS_TO_KEEP days are trashed. */
function backup_(text) {
  var folder = getFolder_();
  var today = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
  var name = BACKUP_PREFIX + today + '.json';
  var it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text); else folder.createFile(name, text, 'application/json');
  var all = [], files = folder.getFiles();
  while (files.hasNext()) { var f = files.next(); if (f.getName().indexOf(BACKUP_PREFIX) === 0) all.push(f); }
  all.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  all.slice(BACKUPS_TO_KEEP).forEach(function (f) { f.setTrashed(true); });
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function checkKey_(key) {
  var expected = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!expected || typeof key !== 'string' || key.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
