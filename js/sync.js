// Sync with the "Project HMW" Google Apps Script (server/Code.gs), which keeps
// the shared data and documents in a folder in your Google Drive.
//
// Protocol: the device sends every item it changed since its last sync, the
// server merges (newest `updatedAt` wins, under a lock), and answers with all
// items stored since the server revision the device last saw.

import * as store from './store.js';
import { kvGet, kvSet, fileGet, fileSet } from './db.js';
import { emitter } from './emitter.js';
import { nowIso, debounce } from './utils.js';
import { t } from './i18n.js';

export const syncChanged = emitter();
export const sync = {
  state: 'off',     // 'off' | 'idle' | 'syncing' | 'error' | 'offline'
  lastSync: null,   // ISO time of last successful sync
  error: '',
  folderUrl: '',
  outdated: false,  // the Apps Script is older than this app needs (some data doesn't sync yet)
};

/** Script version this app needs. 2 = accepts any collection (links, …). */
export const SERVER_NEEDED = 2;

let cfg = null;            // { url, key, rev, cursor, folderUrl, lastSync }
let running = null;        // promise of the sync in progress
let again = false;         // another sync requested while one was running
let transport = defaultTransport;
let listening = false;     // triggers (edits, foreground, timer) registered

const set = (patch) => { Object.assign(sync, patch); syncChanged.emit(); };
const save = () => kvSet('sync', cfg);

export const isConnected = () => !!cfg;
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
  set({ state: 'idle', lastSync: cfg.lastSync || null, folderUrl: cfg.folderUrl || '' });
  if (!auto || listening || !triggersEnabled) return;
  listening = true;
  store.localChanged.on(syncSoon);
  globalThis.document?.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  globalThis.addEventListener?.('online', () => syncNow());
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
  cfg = { url, key, rev: 0, cursor: '', folderUrl: ping.folderUrl || '', lastSync: null };
  await save();
  set({ state: 'idle', folderUrl: cfg.folderUrl, error: '' });
  await syncNow({ first: true, serverHasData: ping.items > 0 });
  if (!wasConnected) init({ auto: true }).catch(() => {});
  return ping;
}

export async function disconnect() {
  cfg = null;
  await kvSet('sync', null);
  set({ state: 'off', lastSync: null, error: '', folderUrl: '', outdated: false });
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
    let res = await call({ op: 'sync', since: cfg.rev, changes: store.changesSince(cfg.cursor) });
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
    cfg.cursor = cursor;
    cfg.lastSync = nowIso();
    await save();

    await uploadPendingDocuments();
    set({ state: 'idle', lastSync: cfg.lastSync, error: '', outdated });
  } catch (e) {
    const offline = globalThis.navigator && navigator.onLine === false;
    set({ state: offline ? 'offline' : 'error', error: String(e?.message || e) });
  }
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
  if (/fetch|network|load failed/i.test(m)) return t('sync.errNetwork');
  return t('sync.errOther', { m });
}
