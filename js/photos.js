// Photos: shrunk on import (3200 px on the long side, WebP where the browser can
// write it, else JPEG), with a small preview for the grids. Re-encoding also drops
// the location data a phone writes into its photos. Photos from other devices are
// mirrored onto this one in the background after each sync (all of them, on Wi-Fi only,
// or previews only: Settings), several per request; the synced data is the index of
// what exists, so Drive is never scanned. Photos are shared as JPG.
import * as store from './store.js';
import { fileGetMany, fileSet, fileDel, fileKeys } from './db.js';
import { emitter } from './emitter.js';
import { uid } from './utils.js';
import { photoCacheMode } from './prefs.js';
import { fetchFiles, getPhotoBlob, photosShared, syncChanged, sync } from './sync.js';

export const PHOTO_MAX = 3200;   // ≈ 7–8 MP: zoom into details, ~0.6–1 MB per photo
export const THUMB_MAX = 640;    // previews: sharp in a grid cell on phones and Retina screens
const PHOTO_QUALITY = 0.84, THUMB_QUALITY = 0.72;

/** Fired when previews arrive (grids re-render). */
export const photosChanged = emitter();

/** Size that fits into `max` on the long side, never larger than the original. */
export function fitSize(w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/**
 * When a photo was taken, from its EXIF data ("2026:12:06 14:30:05"): 'YYYY-MM-DDTHH:MM', or ''.
 * Takes the earliest plausible date, like the document date guess.
 */
export function photoTakenAt(text) {
  const found = [...String(text || '').matchAll(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):\d{2}/g)]
    .filter((m) => +m[1] >= 1990 && +m[1] <= 2100 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 && +m[4] <= 23 && +m[5] <= 59)
    .map((m) => `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`)
    .sort();
  return found[0] || '';
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i;
export const isImageFile = (f) => /^image\//.test(f?.type || '') || IMAGE_EXT.test(f?.name || '');

async function takenAt(file) {
  try {
    const head = new TextDecoder('latin1').decode(await file.slice(0, 128 * 1024).arrayBuffer());
    const exif = photoTakenAt(head);
    if (exif) return exif;
  } catch { /* no EXIF */ }
  if (!file.lastModified) return '';
  const d = new Date(file.lastModified);
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

/** Decodes an image file, upright (browsers apply the EXIF rotation). */
async function decode(file) {
  if (globalThis.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* try an <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Draws `src` at w×h and encodes it: WebP if the browser writes WebP (Chrome, Android), else JPEG. */
async function encode(src, w, h, quality, type = 'image/webp') {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  let blob = await toBlob(canvas, type, quality);
  if (!blob || blob.type !== type) blob = await toBlob(canvas, 'image/jpeg', quality);
  return { blob, canvas };
}

/** Shrinks a photo and makes its preview: { full, thumb, w, h, taken }. */
export async function preparePhoto(file) {
  const taken = await takenAt(file);
  const src = await decode(file);
  const W = src.width || src.naturalWidth, H = src.height || src.naturalHeight;
  if (!W || !H) throw new Error('unreadable');
  const size = fitSize(W, H, PHOTO_MAX);
  const { blob: full, canvas } = await encode(src, size.w, size.h, PHOTO_QUALITY);
  src.close?.();
  const ts = fitSize(size.w, size.h, THUMB_MAX);
  const { blob: thumb } = await encode(canvas, ts.w, ts.h, THUMB_QUALITY);
  canvas.width = canvas.height = 0; // free the memory right away (phones)
  return { full, thumb, w: size.w, h: size.h, taken };
}

const baseName = (name) => String(name || 'photo').replace(/\.[^.]+$/, '') || 'photo';

/**
 * Adds image files to a photo folder, one after another. `onProgress(done, total)`.
 * Returns { added, failed } (failed = files the browser cannot read, e.g. HEIC in Chrome).
 */
export async function addPhotos(albumId, files, onProgress = () => {}) {
  const images = files.filter(isImageFile);
  let added = 0, failed = files.length - images.length;
  onProgress(0, images.length);
  for (let i = 0; i < images.length; i++) {
    const file = images[i];
    try {
      const p = await preparePhoto(file);
      const id = uid();
      const ext = p.full.type === 'image/webp' ? '.webp' : '.jpg';
      await fileSet(id, p.full);
      await fileSet(store.thumbKey(id), p.thumb);
      urls.set(id, URL.createObjectURL(p.thumb));
      store.create('photos', {
        id, albumId, name: baseName(file.name) + ext, mime: p.full.type, size: p.full.size,
        w: p.w, h: p.h, taken: p.taken, caption: '', driveId: '', thumbId: '',
      });
      added++;
    } catch (e) {
      console.warn('photo', file.name, e);
      failed++;
    }
    onProgress(i + 1, images.length);
  }
  return { added, failed };
}

/* ---------------- previews for display ---------------- */

const urls = new Map();     // photo id → object URL of its preview
const missing = new Map();  // photo id → what was known when its preview couldn't be found
// Look again once a sync brings the preview's Drive id, or sharing gets turned on.
const known = (p) => (p.thumbId || '') + (photosShared() ? '' : '?');
let queue = new Map();      // photo id → photo, waiting to be loaded
let loading = false;

/** URL of a photo's preview, or null while it loads (photosChanged fires when it's there). */
export function thumbUrl(photo) {
  if (!photo) return null;
  if (urls.has(photo.id)) return urls.get(photo.id);
  if (missing.get(photo.id) !== known(photo) && !queue.has(photo.id)) { queue.set(photo.id, photo); setTimeout(loadQueued, 0); }
  return null;
}

async function loadQueued() {
  if (loading || !queue.size) return;
  loading = true;
  const batch = [...queue.values()];
  queue = new Map();
  try {
    const remote = [];
    const blobs = await fileGetMany(batch.map((p) => store.thumbKey(p.id))).catch(() => []);
    batch.forEach((p, i) => {
      if (blobs[i]) urls.set(p.id, URL.createObjectURL(blobs[i]));
      else if (p.thumbId && photosShared()) remote.push(p);
      else missing.set(p.id, known(p));
    });
    if (batch.length > remote.length) photosChanged.emit();
    for (let i = 0; i < remote.length; i += 30) {
      const part = remote.slice(i, i + 30);
      let got = {};
      try { got = await fetchFiles(part.map((p) => p.thumbId)); } catch (e) { console.warn('previews', e); }
      for (const p of part) {
        const blob = got[p.thumbId];
        if (!blob) { missing.set(p.id, known(p)); continue; }
        urls.set(p.id, URL.createObjectURL(blob));
        fileSet(store.thumbKey(p.id), blob).catch(() => {});
      }
      photosChanged.emit();
    }
  } finally {
    loading = false;
    if (queue.size) loadQueued();
  }
}

/**
 * Gets every preview stored on this device ready in memory (one read, shortly after start),
 * so photo grids show at once instead of filling in one by one.
 */
export async function warmPreviews() {
  const todo = store.list('photos').filter((p) => !urls.has(p.id));
  if (!todo.length) return;
  const blobs = await fileGetMany(todo.map((p) => store.thumbKey(p.id))).catch(() => []);
  let n = 0;
  todo.forEach((p, i) => { if (blobs[i] && !urls.has(p.id)) { urls.set(p.id, URL.createObjectURL(blobs[i])); n++; } });
  if (n) photosChanged.emit();
}

/* ---------------- full size, for the viewer ---------------- */

const full = new Map(); // photo id → object URL (the last few only)
const FULL_KEEP = 8;

/** URL of the full photo (downloads it if needed, unless `download: false`), or null if it isn't available. */
export async function fullUrl(photo, { download = true } = {}) {
  if (full.has(photo.id)) return full.get(photo.id);
  const blob = await getPhotoBlob(photo, { download });
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  full.set(photo.id, url);
  while (full.size > FULL_KEEP) {
    const [oldId, oldUrl] = full.entries().next().value;
    URL.revokeObjectURL(oldUrl);
    full.delete(oldId);
  }
  return url;
}

/* ---------------- mirror: keep the photos on this device ---------------- */

/** Progress of the background download: { running, done, total }. */
export const mirror = { running: false, done: 0, total: 0 };
let mirrorAgain = false;
const FULL_PER_REQUEST = 4;

/** True when this device should download full photos now (setting, and Wi-Fi if asked). */
export function mirrorsFullPhotos() {
  const mode = photoCacheMode();
  if (mode === 'thumbs') return false;
  const c = globalThis.navigator?.connection;
  return mode === 'all' || !(c && (c.saveData || c.type === 'cellular'));
}

/**
 * Brings this device in line with the synced list of photos: downloads missing previews and
 * (if wanted) full photos, newest first, and frees files of photos deleted elsewhere.
 */
export async function mirrorPhotos() {
  if (mirror.running) { mirrorAgain = true; return; }
  if (!photosShared() || globalThis.navigator?.onLine === false) return;
  Object.assign(mirror, { running: true, done: 0, total: 0 });
  try {
    const keys = new Set(await fileKeys().catch(() => []));
    await tidyLocalFiles(keys);
    const photos = store.list('photos').filter((p) => p.driveId && store.get('albums', p.albumId))
      .sort((a, b) => (b.taken || b.createdAt || '').localeCompare(a.taken || a.createdAt || ''));
    const thumbs = photos.filter((p) => p.thumbId && !keys.has(store.thumbKey(p.id)));
    for (let i = 0; i < thumbs.length; i += 30) {
      const part = thumbs.slice(i, i + 30);
      const got = await fetchFiles(part.map((p) => p.thumbId));
      for (const p of part) {
        const blob = got[p.thumbId];
        if (!blob) continue;
        await fileSet(store.thumbKey(p.id), blob).catch(() => {});
        if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(blob));
        missing.delete(p.id);
      }
      photosChanged.emit();
    }
    if (!mirrorsFullPhotos()) return;
    const todo = photos.filter((p) => !keys.has(p.id));
    mirror.total = todo.length;
    for (let i = 0; i < todo.length; i += FULL_PER_REQUEST) {
      if (!photosShared() || !mirrorsFullPhotos() || globalThis.navigator?.onLine === false) break;
      const part = todo.slice(i, i + FULL_PER_REQUEST);
      const got = await fetchFiles(part.map((p) => p.driveId));
      for (const p of part) if (got[p.driveId] && store.get('photos', p.id)) await fileSet(p.id, got[p.driveId]).catch(() => {});
      mirror.done = Math.min(todo.length, i + part.length);
      photosChanged.emit();
    }
  } catch (e) {
    console.warn('photo mirror', e);
  } finally {
    Object.assign(mirror, { running: false, done: 0, total: 0 });
    photosChanged.emit();
    if (mirrorAgain) { mirrorAgain = false; setTimeout(mirrorPhotos, 1000); }
  }
}

/** Frees files of photos and documents that were deleted (here or on another device). */
async function tidyLocalFiles(keys) {
  const st = store.getState();
  for (const k of keys) {
    const id = String(k).startsWith('t:') ? String(k).slice(2) : String(k);
    if (st.photos[id]?.deleted || st.documents[id]?.deleted) { await fileDel(k).catch(() => {}); keys.delete(k); }
  }
}

/** What this device holds: { photos (full ones here), total, bytes (all app storage, if known) }. */
export async function localPhotoStats() {
  const keys = new Set(await fileKeys().catch(() => []));
  const photos = store.list('photos');
  const est = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
  return { photos: photos.filter((p) => keys.has(p.id)).length, total: photos.length, bytes: est?.usage || 0 };
}

// After every sync (and when the phone gets on Wi-Fi), mirror in the background.
let lastSync = null;
syncChanged.on(() => {
  if (sync.state === 'idle' && sync.lastSync && sync.lastSync !== lastSync) { lastSync = sync.lastSync; setTimeout(mirrorPhotos, 1500); }
});
globalThis.navigator?.connection?.addEventListener?.('change', () => setTimeout(mirrorPhotos, 1500));

/* ---------------- share as JPG ---------------- */

export const SHARE_SIZES = { large: PHOTO_MAX, medium: 1600 };

/** A photo as a JPG file (for e-mail, WhatsApp, …), at most `max` pixels on the long side. */
export async function photoAsJpeg(photo, max = PHOTO_MAX, name = '') {
  const blob = await getPhotoBlob(photo);
  if (!blob) return null;
  const src = await decode(blob);
  const W = src.width || src.naturalWidth, H = src.height || src.naturalHeight;
  const size = fitSize(W, H, max);
  const { blob: jpg, canvas } = await encode(src, size.w, size.h, 0.88, 'image/jpeg');
  src.close?.();
  canvas.width = canvas.height = 0;
  return new File([jpg], (name || baseName(photo.name)) + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
}
