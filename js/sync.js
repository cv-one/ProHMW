// Sync with the "Project HMW" Google Apps Script (server/Code.gs), which keeps
// the shared data and documents in a folder in your Google Drive.
//
// Protocol: the device sends every item it changed since its last sync, the
// server merges (newest `updatedAt` wins, under a lock), and answers with all
// items stored since the server revision the device last saw.

import * as store from './store.js';
import { kvGet, kvSet, fileGet, fileSet, fileDel } from './db.js';
import { emitter } from './emitter.js';
import { nowIso, debounce } from './utils.js';
import { photoCacheMode } from './prefs.js';
import { t } from './i18n.js';

export const syncChanged = emitter();
export const sync = {
  state: 'off',     // 'off' | 'idle' | 'syncing' | 'error' | 'offline'
  lastSync: null,   // ISO time of last successful sync
  error: '',
  folderUrl: '',
  outdated: false,  // the Apps Script is older than this app needs (some data doesn't sync yet)
  version: 0,       // version of the Apps Script (0 = unknown yet)
  calendar: null,   // shared Google Calendar chosen in the script: { id, name, pending, error }
  uploading: 0,     // photos still to upload in the sync that is running
};

/** Script version this app needs. 2 = accepts any collection (links, …). */
export const SERVER_NEEDED = 2;
/** Script version needed for the shared Google Calendar (optional feature). */
export const CALENDAR_NEEDED = 3;
/** Script version needed to share photos (folders in Drive, batched previews). */
export const PHOTOS_NEEDED = 4;

let cfg = null;            // { url, key, rev, cursor, folderUrl, lastSync }
let running = null;        // promise of the sync in progress
let again = false;         // another sync requested while one was running
let transport = defaultTransport;
let listening = false;     // triggers (edits, foreground, timer) registered

const set = (patch) => { Object.assign(sync, patch); syncChanged.emit(); };
const save = () => kvSet('sync', cfg);

export const isConnected = () => !!cfg;
/** For tests: the stored sync state of this device. */
export const configForTests = () => cfg;
/** Resolves once no sync is running (including one queued while another ran). */
export async function settled() { while (running) await running.catch(() => {}); }
export const config = () => (cfg ? { url: cfg.url, key: cfg.key } : null);

let triggersEnabled = true;

/** For tests: replace the network layer and don't start background timers. */
export function setTransport(fn, { triggers = false } = {}) { transport = fn || defaultTransport; triggersEnabled = triggers; }

async function defaultTransport(url, body) {
  // text/plain keeps this a "simple" request: Apps Script can't answer CORS preflights.
  const res = await fetch(url, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
  const text = await res.text();
  try { return JSON.parse(text); }
  catch { throw new Error('bad-response'); } // usually: deployment not set to "Anyone"
}

async function call(body, conf = cfg) {
  const res = await transport(conf.url, { ...body, key: conf.key });
  if (!res || !res.ok) throw new Error(res?.error || 'error');
  return res;
}

/* ---------------- lifecycle ---------------- */

export async function init({ auto = true } = {}) {
  cfg = (await kvGet('sync')) || null;
  if (!cfg) { set({ state: 'off' }); return; }
  set({ state: 'idle', lastSync: cfg.lastSync || null, folderUrl: cfg.folderUrl || '', version: cfg.version || 0, calendar: cfg.calendar || null });
  if (!auto || listening || !triggersEnabled) return;
  listening = true;
  store.localChanged.on(syncSoon);
  globalThis.document?.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  globalThis.addEventListener?.('online', () => syncNow());
  // Back to the app window (desktop windows stay "visible", and timers pause while the Mac sleeps).
  globalThis.addEventListener?.('focus', () => { if (!cfg?.lastSync || Date.now() - Date.parse(cfg.lastSync) > 15 * 60 * 1000) syncNow(); });
  setInterval(() => { if (!globalThis.document?.hidden) syncNow(); }, 90 * 1000);
  syncNow();
}

const syncSoon = debounce(() => syncNow(), 2500);

/** Check URL + key, then connect this device and do the first sync. */
export async function connect(url, key) {
  url = String(url || '').trim();
  key = String(key || '').trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) throw new Error('bad-url');
  const probe = { url, key };
  const ping = await call({ op: 'ping' }, probe);
  const wasConnected = !!cfg;
  cfg = { url, key, rev: 0, cursor: '', folderUrl: ping.folderUrl || '', lastSync: null, version: ping.version || 1, calendar: ping.calendar || null };
  await save();
  set({ state: 'idle', folderUrl: cfg.folderUrl, error: '', version: cfg.version, calendar: cfg.calendar });
  await syncNow({ first: true, serverHasData: ping.items > 0 });
  if (!wasConnected) init({ auto: true }).catch(() => {});
  return ping;
}

export async function disconnect() {
  cfg = null;
  await kvSet('sync', null);
  set({ state: 'off', lastSync: null, error: '', folderUrl: '', outdated: false, version: 0, calendar: null });
  eventCache.clear();
}

/* ---------------- sync ---------------- */

export function syncNow(opts = {}) {
  if (!cfg) return Promise.resolve();
  if (running) { again = true; return running; }
  running = run(opts).finally(() => {
    running = null;
    if (again) { again = false; syncNow(); }
  });
  return running;
}

async function run({ first = false, serverHasData = false } = {}) {
  if (globalThis.navigator && navigator.onLine === false) { set({ state: 'offline' }); return; }
  set({ state: 'syncing' });
  try {
    if (first && serverHasData) {
      // Joining an existing project: take the server's data first, and match this
      // device's default trades to the server's (so they aren't duplicated).
      const pulled = await call({ op: 'sync', since: 0, changes: {} });
      store.adoptRemoteTrades(pulled.changes.trades || []);
      store.applyRemote(pulled.changes);
      cfg.rev = pulled.rev;
    }

    const cursor = nowIso(); // anything edited from now on goes with the next sync
    // An older app version skipped kinds of data it didn't know yet (e.g. photo folders) but
    // still moved on: after an update that brings new kinds, fetch everything once.
    const newKinds = store.COLLECTIONS.some((c) => !(cfg.known || []).includes(c));
    let res = await call({ op: 'sync', since: newKinds ? 0 : cfg.rev, changes: store.changesSince(cfg.cursor) });
    store.applyRemote(res.changes);
    const outdated = (res.version || 1) < SERVER_NEEDED;
    if (outdated) cfg.fullPush = true; // an old script drops what it doesn't know: send it again later
    else if (cfg.fullPush) {
      // The script was updated: send everything once (the server keeps what it already has).
      res = await call({ op: 'sync', since: res.rev, changes: store.changesSince('') });
      store.applyRemote(res.changes);
      cfg.fullPush = false;
    }
    cfg.rev = res.rev;
    cfg.known = [...store.COLLECTIONS];
    cfg.cursor = cursor;
    cfg.lastSync = nowIso();
    cfg.version = res.version || 1;
    cfg.calendar = cfg.version >= CALENDAR_NEEDED ? res.calendar || null : null;
    await save();

    await uploadPendingDocuments();
    await uploadPendingPhotos();
    set({ state: 'idle', lastSync: cfg.lastSync, error: '', outdated, version: cfg.version, calendar: cfg.calendar });
    // The script writes a limited number of calendar events per sync: continue soon.
    if (cfg.calendar?.pending > 0 && triggersEnabled) setTimeout(() => syncNow(), 4000);
  } catch (e) {
    const offline = globalThis.navigator && navigator.onLine === false;
    set({ state: offline ? 'offline' : 'error', error: String(e?.message || e), uploading: 0 });
  }
}

/* ---------------- shared Google Calendar ---------------- */

/** True when the script can use a calendar (version 3+). */
export const calendarAvailable = () => !!cfg && sync.version >= CALENDAR_NEEDED;
/** True when a shared calendar is chosen: items marked `cal` go there. */
export const calendarOn = () => !!(cfg && sync.calendar?.id);

/** Calendars the script's Google account can see: [{ id, name, owned }]. */
export async function listCalendars() {
  const res = await call({ op: 'calendars' });
  return { current: res.current || '', calendars: res.calendars || [] };
}

/** Choose the shared calendar ('' = stop using one), then sync. */
export async function setCalendar(id) {
  const res = await call({ op: 'setCalendar', id: id || '' });
  cfg.calendar = res.calendar || null;
  await save();
  eventCache.clear();
  set({ calendar: cfg.calendar });
  syncNow();
  return cfg.calendar;
}

// Events of the shared calendar, per range; kept for offline viewing.
const eventCache = new Map(); // 'from|to' → { at, events }
const EVENT_TTL = 60 * 1000;

/** Cached events for a range (or null), without asking the server. */
export async function cachedEvents(from, to) {
  const k = from + '|' + to;
  if (!eventCache.has(k)) { const saved = await kvGet('calEvents').catch(() => null); if (saved?.[k]) eventCache.set(k, saved[k]); }
  return eventCache.get(k)?.events || null;
}

/** Events of the shared calendar between two days (inclusive). Asks the server at most once a minute per range. */
export async function fetchEvents(from, to, { force = false } = {}) {
  if (!calendarOn()) return [];
  const k = from + '|' + to;
  const hit = eventCache.get(k);
  if (hit && !force && Date.now() - hit.at < EVENT_TTL) return hit.events;
  const res = await call({ op: 'events', from, to });
  const entry = { at: Date.now(), events: res.events || [] };
  eventCache.set(k, entry);
  const keep = Object.fromEntries([...eventCache].slice(-6));
  kvSet('calEvents', keep).catch(() => {});
  return entry.events;
}

/* ---------------- documents ---------------- */

const MAX_UPLOAD = 25 * 1024 * 1024;

async function uploadPendingDocuments() {
  for (const doc of store.list('documents').filter((d) => !d.driveId && !d.tooLarge)) {
    const blob = await fileGet(doc.id).catch(() => null);
    if (!blob) continue; // file lives on another device; it will upload it
    if (blob.size > MAX_UPLOAD) { store.update('documents', doc.id, { tooLarge: true }); continue; }
    const res = await call({ op: 'upload', docId: doc.id, name: doc.name, mime: doc.mime || blob.type, data: await blobToBase64(blob) });
    store.update('documents', doc.id, { driveId: res.driveId });
  }
}

/** Get a document's file: from this device, or download it from Drive once and keep it. */
export async function getDocumentBlob(doc) {
  const local = await fileGet(doc.id).catch(() => null);
  if (local) return local;
  if (!cfg || !doc.driveId) return null;
  const res = await call({ op: 'download', driveId: doc.driveId });
  const blob = base64ToBlob(res.data, res.mime || doc.mime);
  await fileSet(doc.id, blob).catch(() => {});
  return blob;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: type || 'application/octet-stream' });
}

/* ---------------- photos ---------------- */

/** True when photos are shared through Drive (connected, script version 4+). */
export const photosShared = () => !!cfg && (cfg.version || 0) >= PHOTOS_NEEDED;

/** Photos added on this device that are not in Drive yet. */
export const photosToUpload = () => store.list('photos').filter((p) => !p.driveId && !p.tooLarge);

async function uploadPendingPhotos() {
  if (!photosShared()) return;
  const pending = photosToUpload();
  for (let i = 0; i < pending.length; i++) {
    const p = store.get('photos', pending[i].id);
    const album = p && store.get('albums', p.albumId);
    if (!p || p.driveId || !album) continue;
    const blob = await fileGet(p.id).catch(() => null);
    if (!blob) continue; // added on another device: that one uploads it
    if (blob.size > MAX_UPLOAD) { store.update('photos', p.id, { tooLarge: true }); continue; }
    set({ uploading: pending.length - i });
    const thumb = await fileGet(store.thumbKey(p.id)).catch(() => null);
    const res = await call({
      op: 'uploadPhoto', photoId: p.id, albumId: album.id, folder: store.albumFolderName(album),
      name: p.name, mime: blob.type || p.mime, data: await blobToBase64(blob),
      thumb: thumb ? await blobToBase64(thumb) : '', thumbMime: thumb?.type || '',
    });
    store.update('photos', p.id, { driveId: res.driveId, thumbId: res.thumbId || '' });
    // "Previews only" on this device: the photo itself is in Drive now and loads when opened.
    if (photoCacheMode() === 'thumbs') fileDel(p.id).catch(() => {});
  }
  set({ uploading: 0 });
}

/** Files from Drive (previews or photos), several per request: { driveId: Blob }. */
export async function fetchFiles(driveIds) {
  if (!photosShared() || !driveIds.length) return {};
  const res = await call({ op: 'thumbs', ids: driveIds });
  const out = {};
  for (const [id, f] of Object.entries(res.files || {})) out[id] = base64ToBlob(f.data, f.mime);
  return out;
}

/**
 * A photo in full size: from this device, else from Drive (then kept here, unless this device
 * keeps previews only). `download: false`: only if it is on this device already.
 */
export async function getPhotoBlob(photo, { download = true } = {}) {
  const local = await fileGet(photo.id).catch(() => null);
  if (local || !download) return local || null;
  if (!cfg || !photo.driveId) return null;
  const res = await call({ op: 'download', driveId: photo.driveId });
  const blob = base64ToBlob(res.data, res.mime || photo.mime);
  if (photoCacheMode() !== 'thumbs') await fileSet(photo.id, blob).catch(() => {});
  return blob;
}

/* ---------------- invite link ---------------- */

/** Link that connects another device in one tap (contains the key: share privately). */
export function inviteLink() {
  if (!cfg) return '';
  const base = location.href.split('#')[0];
  return `${base}#/connect?u=${encodeURIComponent(cfg.url)}&k=${encodeURIComponent(cfg.key)}`;
}

export function parseInvite(hash) {
  const m = /^#\/connect\?(.*)$/.exec(hash || '');
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const url = q.get('u'), key = q.get('k');
  return url && key ? { url, key } : null;
}

/** Turn a sync error into a sentence for the user. */
export function errorText(e) {
  const m = String(e?.message || e || '');
  if (m === 'bad-url') return t('sync.errUrl');
  if (m === 'unauthorized') return t('sync.errKey');
  if (m === 'bad-response') return t('sync.errDeploy');
  if (m === 'calendar not found') return t('cal.errNotFound');
  if (/permission|authoriz|berechtigung/i.test(m)) return t('cal.errAuth');
  if (/fetch|network|load failed/i.test(m)) return t('sync.errNetwork');
  return t('sync.errOther', { m });
}
