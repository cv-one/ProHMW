// Photos: shrunk on import (3200 px on the long side, WebP where the browser can
// write it, else JPEG), with a small preview for the grids. Re-encoding also drops
// the location data a phone writes into its photos. Previews of photos from other
// devices come from Drive in batches and are kept on this device.
import * as store from './store.js';
import { fileGet, fileSet } from './db.js';
import { emitter } from './emitter.js';
import { uid } from './utils.js';
import { fetchThumbs, getPhotoBlob, photosShared } from './sync.js';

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
async function encode(src, w, h, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  let blob = await toBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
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
    for (const p of batch) {
      const blob = await fileGet(store.thumbKey(p.id)).catch(() => null);
      if (blob) urls.set(p.id, URL.createObjectURL(blob));
      else if (p.thumbId && photosShared()) remote.push(p);
      else missing.set(p.id, known(p));
    }
    if (batch.length > remote.length) photosChanged.emit();
    for (let i = 0; i < remote.length; i += 30) {
      const part = remote.slice(i, i + 30);
      let got = {};
      try { got = await fetchThumbs(part.map((p) => p.thumbId)); } catch (e) { console.warn('previews', e); }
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

/* ---------------- full size, for the viewer ---------------- */

const full = new Map(); // photo id → object URL (the last few only)
const FULL_KEEP = 8;

/** URL of the full photo (downloads it if needed), or null if it isn't available. */
export async function fullUrl(photo) {
  if (full.has(photo.id)) return full.get(photo.id);
  const blob = await getPhotoBlob(photo);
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
