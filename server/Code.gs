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
 *
 * After changing this file: Deploy → Manage deployments → Edit → Version: New version.
 */

var FOLDER_NAME = 'Project HMW';
var DOCS_FOLDER_NAME = 'Documents';
var DATA_FILE_NAME = 'hmw-data.json';
var BACKUP_PREFIX = 'hmw-backup-';
var BACKUPS_TO_KEEP = 14;
var COLLECTIONS = ['trades', 'companies', 'entries', 'todos', 'contacts', 'notes', 'documents', 'links', 'settings'];
var MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
// Version 2: accepts any collection name, so new kinds of data in the app (like `links`)
// sync without changing this script again. The app warns when the script is older.
var SERVER_VERSION = 2;
var MAX_COLLECTIONS = 40;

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
        return { ok: true, rev: data.rev, items: countItems_(data), folderUrl: getFolder_().getUrl(), version: SERVER_VERSION };
      }
      case 'sync': return withLock_(function () { return sync_(req); });
      case 'upload': return upload_(req);
      case 'download': return download_(req);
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
  if (result.accepted > 0) {
    saveData_(data);
    result.trash.forEach(trashDoc_);
  }
  return { ok: true, version: SERVER_VERSION, rev: data.rev, accepted: result.accepted, changes: changesSince_(data, Number(req.since) || 0) };
}

/** Pure function (unit-tested): merges incoming items into `data`. */
function applyChanges_(data, changes) {
  var accepted = 0, trash = [];
  collectionsOf_(changes).forEach(function (col) {
    var list = changes[col];
    if (!Array.isArray(list)) return;
    if (!data.items[col] && collectionsOf_(data.items).length >= MAX_COLLECTIONS) return;
    var store = data.items[col] || (data.items[col] = {});
    list.forEach(function (item) {
      if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 64) return;
      var cur = store[item.id];
      if (cur && String(item.updatedAt || '') <= String(cur.updatedAt || '')) return;
      if (col === 'documents' && item.deleted && cur && cur.driveId) trash.push(cur.driveId);
      var copy = {};
      for (var k in item) if (k !== '_rev') copy[k] = item[k];
      if (col === 'documents' && item.deleted && cur && cur.driveId) copy.driveId = cur.driveId;
      data.rev += 1;
      copy._rev = data.rev;
      store[item.id] = copy;
      accepted += 1;
    });
  });
  return { accepted: accepted, trash: trash };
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

/** Only files inside our Documents folder can be read or deleted with the sync key. */
function docFile_(driveId) {
  if (!driveId) return null;
  var file;
  try { file = DriveApp.getFileById(String(driveId)); } catch (e) { return null; }
  var docsId = getDocsFolder_().getId();
  var parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === docsId) return file;
  return null;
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
