// Tiny IndexedDB wrapper: one key/value store for app data and one for
// uploaded document files (blobs). Falls back to localStorage for the
// key/value part if IndexedDB is unavailable (e.g. some private modes).

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) return reject(new Error('no indexedDB'));
      const req = indexedDB.open('hmw', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('kv');
        db.createObjectStore('files');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function kvGet(key) {
  try { return await run('kv', 'readonly', (s) => s.get(key)); }
  catch { const v = localStorage.getItem('hmw.kv.' + key); return v ? JSON.parse(v) : undefined; }
}

export async function kvSet(key, value) {
  try { await run('kv', 'readwrite', (s) => s.put(value, key)); }
  catch { localStorage.setItem('hmw.kv.' + key, JSON.stringify(value)); }
}

export const fileGet = (id) => run('files', 'readonly', (s) => s.get(id));
export const fileSet = (id, blob) => run('files', 'readwrite', (s) => s.put(blob, id));
export const fileDel = (id) => run('files', 'readwrite', (s) => s.delete(id));
export const fileClear = () => run('files', 'readwrite', (s) => s.clear());
/** Several files in one transaction (much faster than one by one); undefined where missing. */
export async function fileGetMany(keys) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readonly');
    const s = tx.objectStore('files');
    const out = new Array(keys.length);
    keys.forEach((k, i) => { const r = s.get(k); r.onsuccess = () => { out[i] = r.result; }; });
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
/** Keys of every stored file (document ids, photo ids and 't:<id>' previews). */
export const fileKeys = () => run('files', 'readonly', (s) => s.getAllKeys());
