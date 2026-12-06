// Photo folders: document the flat, each room and each construction phase.
// A folder has a title, a date, a description, tags, and can be linked to trades
// and companies (e.g. to show a company's progress). Photos are shrunk on import
// (see photos.js) and shared through the Drive folder "Project HMW/Photos".
import { html, useState, useEffect, useRef, useReducer } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtDate } from '../i18n.js';
import * as store from '../store.js';
import { toast, ui, openModal } from '../ui.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { sync, isConnected, photosShared } from '../sync.js';
import { pickFiles, matches, cx, fileSize, isMobile, download } from '../utils.js';
import { ViewHeader, Empty, Btn, Section, Segmented, TradeChip, Dialog, Field, confirmDialog } from '../components/common.js';
import { editAlbum, editPhotoTags } from '../components/forms.js';
import { TagBar, activeTags, editTagsOf } from '../components/tags.js';
import { addPhotos, thumbUrl, fullUrl, photosChanged, mirror, mirrorsFullPhotos, photoAsJpeg, SHARE_SIZES } from '../photos.js';

/** Re-render when previews arrive. */
function usePhotoUpdates() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => photosChanged.on(force), []);
}

const countText = (n) => t('photos.count', { n });
const takenText = (p) => (p.taken ? `${fmtDate(p.taken.slice(0, 10))}${p.taken.length > 10 ? ' ' + p.taken.slice(11, 16) : ''}` : '');

function Thumb({ photo }) {
  const url = thumbUrl(photo);
  return url
    ? html`<img src=${url} alt=${photo.caption || ''} loading="lazy" decoding="async" draggable="false" />`
    : html`<span class="ph-placeholder"><${Icon} name="image" size=${20} /></span>`;
}

/** Card of a folder: cover, title, date, number of photos, links. */
export function AlbumCard({ a, compact }) {
  const n = store.photosOf(a.id).length;
  const cover = store.albumCover(a);
  const companies = (a.companyIds || []).map((id) => store.get('companies', id)).filter(Boolean);
  return html`<a class=${cx('album-card', compact && 'compact')} href=${'#/album/' + a.id}>
    <span class="album-cover">${cover ? html`<${Thumb} photo=${cover} />` : html`<span class="ph-placeholder"><${Icon} name="image" size=${compact ? 20 : 28} /></span>`}</span>
    <span class="album-info">
      <span class="album-title">${a.title}</span>
      <span class="muted small">${[a.date && fmtDate(a.date), countText(n)].filter(Boolean).join(' · ')}</span>
      ${!compact && ((a.tradeIds || []).length > 0 || companies.length > 0 || (a.tags || []).length > 0) && html`<span class="album-links">
        ${(a.tradeIds || []).map((id) => html`<${TradeChip} key=${id} id=${id} link=${false} />`)}
        ${companies.map((c) => html`<span class="chip" key=${c.id}><${Icon} name="building" size=${11} />${c.name}</span>`)}
        ${(a.tags || []).map((tag) => html`<span class="tag-label" key=${tag}>#${tag}</span>`)}
      </span>`}
    </span>
  </a>`;
}

/** "Photos" section on a trade's or a company's page. */
export function AlbumsSection({ tradeId, companyId }) {
  usePhotoUpdates();
  const albums = store.albumsFor({ tradeId, companyId });
  const defaults = tradeId ? { tradeIds: [tradeId] }
    : { companyIds: [companyId], tradeIds: (store.get('companies', companyId)?.tradeIds || []).slice(0, 1) };
  return html`<${Section} title=${t('nav.photos')} count=${albums.length || null}
    actions=${html`<${Btn} small kind="ghost" icon="plus" title=${t('photos.newAlbum')} onClick=${() => editAlbum(null, defaults)} />`}>
    ${albums.length
      ? html`<div class="album-grid compact">${albums.map((a) => html`<${AlbumCard} key=${a.id} a=${a} compact />`)}</div>`
      : html`<p class="muted small pad">${t('photos.noneLinked')}</p>`}
  <//>`;
}

/** Where the photos are: only here, waiting for the script update, uploading, or in Drive. */
function SyncHint({ album }) {
  if (!isConnected()) return html`<p class="hint pad">${t('photos.localOnly')}</p>`;
  if (!photosShared()) return html`<p class="hint pad">${t('photos.scriptOld')} <a href="#/settings">${t('nav.settings')}</a></p>`;
  if (sync.uploading > 0) return html`<p class="hint pad"><${Icon} name="upload" size=${12} /> ${t('photos.uploading', { n: sync.uploading })}</p>`;
  if (mirror.running && mirror.total > 0) return html`<p class="hint pad"><${Icon} name="download" size=${12} /> ${t('photos.mirroring', { i: mirror.done, n: mirror.total })}</p>`;
  const waiting = album ? store.photosOf(album.id).filter((p) => !p.driveId).length : 0;
  if (waiting) return html`<p class="hint pad">${t('photos.waiting', { n: waiting })}</p>`;
  return html`<p class="hint pad">${album ? t('photos.inDrive', { name: store.albumFolderName(album) }) : t('photos.driveHint')}</p>`;
}

/* ---------------- all folders ---------------- */

const MODES = ['albums', 'photos'];
const newestFirst = (a, b) => (b.taken || b.createdAt || '').localeCompare(a.taken || a.createdAt || '');

export function PhotosView() {
  usePhotoUpdates();
  const [q, setQ] = useState('');
  const [trade, setTrade] = useState('all');
  const [tagFilter, setTagFilter] = useState([]);     // folder tags
  const [photoFilter, setPhotoFilter] = useState([]); // photo tags ("all photos")
  const [open, setOpen] = useState(-1);
  const [selected, setSelected] = useState(null); // all-photos mode: null = not selecting
  const mode = MODES.includes(getPrefs().photosMode) ? getPrefs().photosMode : 'albums';
  const all = store.albumsSorted();
  const active = activeTags('albums', tagFilter);
  const trades = store.tradesSorted().filter((tr) => all.some((a) => (a.tradeIds || []).includes(tr.id)));
  const inTrade = (a) => trade === 'all' || (a.tradeIds || []).includes(trade);
  const shown = all.filter((a) => inTrade(a)
    && active.every((tag) => (a.tags || []).includes(tag))
    && matches(q, a.title, a.notes, ...(a.tags || []),
      ...(a.companyIds || []).map((id) => store.get('companies', id)?.name), ...(a.tradeIds || []).map((id) => store.get('trades', id)?.name)));
  // "All photos": every photo across folders, newest first, by photo tag, folder, trade or text.
  const activeP = activeTags('photos', photoFilter);
  const shownPhotos = mode !== 'photos' ? [] : store.list('photos')
    .filter((p) => {
      const a = store.get('albums', p.albumId);
      return a && inTrade(a) && activeP.every((tag) => (p.tags || []).includes(tag))
        && matches(q, p.caption, p.name, ...(p.tags || []), a.title, ...(a.tags || []));
    })
    .sort(newestFirst);
  const newAlbum = () => editAlbum(null, { tradeIds: trade !== 'all' ? [trade] : [], tags: active });
  const subtitle = `${t('photos.albums', { n: all.length })} · ${countText(store.list('photos').length)}`;

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.photos')} icon="image" subtitle=${subtitle}
      actions=${html`${mode === 'photos' && shownPhotos.length > 0 && !selected && html`<${Btn} icon="check" title=${t('tags.select')} label=${isMobile() ? '' : t('tags.select')} onClick=${() => setSelected([])} />`}
        <${Btn} kind="primary" icon="plus" label=${isMobile() ? '' : t('photos.newAlbum')} title=${t('photos.newAlbum')} onClick=${newAlbum} />`} />
    ${all.length > 0 && html`<div class="toolbar">
      <${Segmented} small value=${mode} onChange=${(v) => { setOpen(-1); setSelected(null); setPrefs({ photosMode: v }); }}
        options=${MODES.map((m) => ({ value: m, label: t('photos.mode.' + m), icon: m === 'albums' ? 'docs' : 'grid' }))} />
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      ${trades.length > 0 && html`<${Segmented} small value=${trade} onChange=${setTrade} options=${[{ value: 'all', label: t('common.all') }, ...trades.map((tr) => ({ value: tr.id, label: tr.name }))]} />`}
    </div>`}
    ${mode === 'photos'
      ? html`<${TagBar} col="photos" active=${activeP} onChange=${setPhotoFilter} />`
      : html`<${TagBar} col="albums" active=${active} onChange=${setTagFilter} />`}
    ${mode === 'photos' && selected && html`<${SelectionActions} sel=${selected.filter((x) => store.get('photos', x))} all=${shownPhotos}
      onChange=${setSelected} onDone=${() => setSelected(null)} />`}
    ${all.length === 0
      ? html`<${Empty} icon="image" text=${t('photos.empty')} action=${html`<${Btn} kind="primary" icon="plus" label=${t('photos.newAlbum')} onClick=${newAlbum} />`} />`
      : mode === 'photos'
        ? shownPhotos.length
          ? html`<${PhotoGrid} photos=${shownPhotos} selected=${selected} onToggle=${(pid) => setSelected(selected.includes(pid) ? selected.filter((x) => x !== pid) : [...selected, pid])} onOpen=${setOpen} />`
          : html`<p class="muted pad">${t('photos.noPhotosMatch')}</p>`
        : shown.length
          ? html`<div class="album-grid">${shown.map((a) => html`<${AlbumCard} key=${a.id} a=${a} />`)}</div>`
          : html`<p class="muted pad">${t('photos.noMatch')}</p>`}
    ${all.length > 0 && html`<${SyncHint} />`}
    ${mode === 'photos' && open >= 0 && shownPhotos.length > 0 && html`<${Lightbox} photos=${shownPhotos} index=${Math.min(open, shownPhotos.length - 1)}
      showAlbum onIndex=${setOpen} onClose=${() => setOpen(-1)} />`}
  </div>`;
}

/* ---------------- one folder ---------------- */

export function AlbumView({ id }) {
  usePhotoUpdates();
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total } while preparing photos
  const [open, setOpen] = useState(-1);           // index shown in the viewer
  const [selected, setSelected] = useState(null); // null = not selecting
  const [tagFilter, setTagFilter] = useState([]);
  const a = store.get('albums', id);
  if (!a) return html`<div class="view"><${Empty} icon="image" text=${t('common.notFound')} /></div>`;
  const all = store.photosOf(id);
  const used = new Set(all.flatMap((p) => p.tags || []));
  const activeP = tagFilter.filter((tag) => used.has(tag));
  const photos = all.filter((p) => activeP.every((tag) => (p.tags || []).includes(tag)));

  const add = async (files) => {
    if (!files.length || progress) return;
    setProgress({ done: 0, total: files.length });
    try {
      const res = await addPhotos(id, files, (done, total) => setProgress({ done, total }));
      if (res.added) toast(t('photos.added', { n: res.added }));
      if (res.failed) toast(t('photos.failed', { n: res.failed }));
    } finally { setProgress(null); }
  };
  const pick = async () => add(await pickFiles({ accept: 'image/*' }));
  const onDrop = (e) => { e.preventDefault(); setDrag(false); add([...(e.dataTransfer?.files || [])]); };

  const sel = selected && selected.filter((x) => store.get('photos', x));
  const toggle = (pid) => setSelected(sel.includes(pid) ? sel.filter((x) => x !== pid) : [...sel, pid]);
  const index = Math.min(open, photos.length - 1);
  const companies = (a.companyIds || []).map((x) => store.get('companies', x)).filter(Boolean);
  const subtitle = [a.date && fmtDate(a.date), countText(all.length)].filter(Boolean).join(' · ');

  return html`<div class=${cx('view', drag && 'dragging')} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave=${(e) => e.currentTarget === e.target && setDrag(false)} onDrop=${onDrop}>
    <${ViewHeader} title=${a.title} icon="image" subtitle=${subtitle} actions=${html`
      ${all.length > 0 && !sel && html`<${Btn} icon="check" title=${t('tags.select')} label=${isMobile() ? '' : t('tags.select')} onClick=${() => setSelected([])} />`}
      <${Btn} icon="edit" title=${t('photos.editAlbum')} onClick=${() => editAlbum(a.id)} />
      <${Btn} kind="primary" icon="plus" label=${isMobile() ? '' : t('photos.add')} title=${t('photos.add')} onClick=${pick} disabled=${!!progress} />`} />

    ${(a.notes || (a.tradeIds || []).length > 0 || companies.length > 0 || (a.tags || []).length > 0) && html`<div class="album-meta">
      ${a.notes && html`<p class="album-notes">${a.notes}</p>`}
      <div class="album-links">
        ${(a.tradeIds || []).map((x) => html`<${TradeChip} key=${x} id=${x} />`)}
        ${companies.map((c) => html`<a class="chip" key=${c.id} href=${'#/company/' + c.id}><${Icon} name="building" size=${11} />${c.name}</a>`)}
        ${(a.tags || []).map((tag) => html`<span class="tag-label" key=${tag}>#${tag}</span>`)}
      </div>
    </div>`}

    ${progress && html`<div class="ph-progress" role="status">
      <span class="ph-bar"><span style=${`width:${progress.total ? (100 * progress.done) / progress.total : 0}%`}></span></span>
      <span class="small">${t('photos.preparing', { i: progress.done, n: progress.total })}</span>
    </div>`}

    <${TagBar} col="photos" items=${all} active=${activeP} onChange=${setTagFilter} />

    ${sel && html`<${SelectionActions} sel=${sel} all=${photos} onChange=${setSelected} onDone=${() => setSelected(null)} />`}

    ${all.length === 0 && !progress
      ? html`<${Empty} icon="image" text=${t('photos.noPhotos')} action=${html`<${Btn} kind="primary" icon="plus" label=${t('photos.add')} onClick=${pick} />`} />`
      : html`<${PhotoGrid} photos=${photos} selected=${sel} onToggle=${toggle} onOpen=${setOpen} />`}

    <${SyncHint} album=${a} />
    ${drag && html`<div class="drop-hint"><${Icon} name="image" size=${28} />${t('photos.drop')}</div>`}
    ${index >= 0 && html`<${Lightbox} photos=${photos} index=${index} onIndex=${setOpen} onClose=${() => setOpen(-1)} />`}
  </div>`;
}

/** Bar while selecting photos: select all/none, share as JPG, tags, delete, done. */
function SelectionActions({ sel, all, onChange, onDone }) {
  const allSelected = all.length > 0 && all.every((p) => sel.includes(p.id));
  const del = async () => {
    if (!(await confirmDialog(t('photos.confirmDeleteMany', { n: sel.length })))) return;
    for (const pid of sel) store.remove('photos', pid);
    onDone();
    toast(t('common.deleted'));
  };
  const narrow = isMobile();
  return html`<div class="selection-bar">
    <span class="strong">${t('tags.selected', { n: sel.length })}</span>
    <button type="button" class="link-btn" onClick=${() => onChange(allSelected ? [] : all.map((p) => p.id))}>
      ${allSelected ? t('tags.selectNone') : t('tags.selectAll')}</button>
    <span class="grow"></span>
    <${Btn} small kind="primary" icon="share" label=${t('photos.share')} disabled=${!sel.length} onClick=${() => sharePhotos(sel)} />
    <${Btn} small icon="tag" label=${narrow ? '' : t('tags.editSelected')} title=${t('tags.editSelected')} disabled=${!sel.length} onClick=${() => editTagsOf('photos', sel)} />
    <${Btn} small kind="danger" icon="trash" label=${narrow ? '' : t('common.delete')} title=${t('common.delete')} disabled=${!sel.length} onClick=${del} />
    <${Btn} small label=${t('tags.done')} onClick=${onDone} />
  </div>`;
}

/* ---------------- send photos as JPG (e-mail, WhatsApp, …) ---------------- */

/** Converts the photos to JPG, then offers the system's share sheet (or a download). */
export const sharePhotos = (ids) => openModal((close) => html`<${ShareDialog} ids=${ids} close=${close} />`);

const safeName = (s) => String(s || 'Foto').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Foto';

function ShareDialog({ ids, close }) {
  const [size, setSize] = useState('large');
  const [files, setFiles] = useState(null); // ready JPGs (null while converting)
  const [done, setDone] = useState(0);
  const [missing, setMissing] = useState(0);
  const photos = ids.map((id) => store.get('photos', id)).filter(Boolean);

  useEffect(() => {
    let live = true;
    setFiles(null); setDone(0); setMissing(0);
    (async () => {
      const out = [];
      let miss = 0;
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const album = store.get('albums', p.albumId);
        const name = `${safeName(album?.title)} ${String(i + 1).padStart(2, '0')}`;
        const file = await photoAsJpeg(p, SHARE_SIZES[size], name).catch(() => null);
        if (!live) return;
        if (file) out.push(file); else miss++;
        setDone(i + 1);
      }
      if (live) { setFiles(out); setMissing(miss); }
    })();
    return () => { live = false; };
  }, [size]);

  const total = (files || []).reduce((n, f) => n + f.size, 0);
  const canShare = !!(files?.length && globalThis.navigator?.canShare?.({ files }));
  const titles = [...new Set(photos.map((p) => store.get('albums', p.albumId)?.title).filter(Boolean))].join(', ');
  const share = async () => {
    try { await navigator.share({ files, title: titles, text: titles }); close(); }
    catch (e) { if (e?.name !== 'AbortError') toast(t('photos.shareFailed', { m: e?.message || e })); }
  };
  const save = () => { files.forEach((f, i) => setTimeout(() => download(f.name, f), i * 400)); close(); };

  return html`<${Dialog} title=${t('photos.shareTitle', { n: photos.length })} onClose=${() => close()} footer=${html`
      <span class="spacer"></span>
      <${Btn} icon="download" label=${t('docs.download')} disabled=${!files?.length} onClick=${save} />
      ${canShare && html`<${Btn} kind="primary" icon="share" label=${t('photos.shareNow')} onClick=${share} />`}`}>
    <${Field} label=${t('photos.shareSize')} group>
      <${Segmented} value=${size} onChange=${setSize} options=${['large', 'medium'].map((v) => ({ value: v, label: t('photos.size.' + v) }))} />
    <//>
    ${!files
      ? html`<div class="ph-progress" role="status">
          <span class="ph-bar"><span style=${`width:${photos.length ? (100 * done) / photos.length : 0}%`}></span></span>
          <span class="small">${t('photos.converting', { i: done, n: photos.length })}</span>
        </div>`
      : html`<p>${t('photos.shareReady', { n: files.length, size: fileSize(total) })}</p>`}
    ${missing > 0 && html`<p class="hint">${t('photos.shareMissing', { n: missing })}</p>`}
    ${files?.length > 0 && !canShare && html`<p class="hint">${t('photos.shareUnsupported')}</p>`}
  <//>`;
}

/** Grid of photo previews. With `selected` (ids), a tap (de)selects instead of opening. */
function PhotoGrid({ photos, selected, onToggle, onOpen }) {
  return html`<div class="photo-grid">${photos.map((p, i) => {
    const isSel = selected && selected.includes(p.id);
    const label = p.caption || (p.tags || []).map((tag) => '#' + tag).join(' ');
    return html`<button type="button" key=${p.id} class=${cx('photo-cell', isSel && 'selected')} title=${p.caption || takenText(p) || p.name}
        onClick=${() => (selected ? onToggle(p.id) : onOpen(i))} aria-pressed=${selected ? !!isSel : undefined}>
      <${Thumb} photo=${p} />
      ${selected && html`<span class="photo-check">${isSel && html`<${Icon} name="check" size=${14} />`}</span>`}
      ${!p.driveId && isConnected() && photosShared() && html`<span class="photo-badge" title=${t('photos.notUploaded')}><${Icon} name="upload" size=${12} /></span>`}
      ${label && html`<span class="photo-caption">${label}</span>`}
    </button>`;
  })}</div>`;
}

/* ---------------- viewer: swipe, zoom (double-click/-tap, pinch, wheel), keys ---------------- */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MAX_ZOOM = 8;

/** Decoded neighbours of the photo on screen, kept so swiping to them shows them at once. */
const ahead = [];
async function decodeAhead(url) {
  if (!url || ahead.some((img) => img.src === url)) return;
  const img = new Image();
  img.src = url;
  ahead.push(img);
  if (ahead.length > 4) ahead.shift();
  await img.decode().catch(() => {});
}

function Lightbox({ photos, index, onIndex, onClose, showAlbum }) {
  const p = photos[index];
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const [swipe, setSwipe] = useState(0);
  const stage = useRef(null);
  const zr = useRef(z);
  zr.current = z;
  const g = useRef({ pts: new Map(), start: null, pinch: null, lastTap: 0, wheelX: 0, wheelLock: 0 }).current;

  useEffect(() => {
    let live = true;
    setSrc(null); setFailed(false); setZ({ s: 1, x: 0, y: 0 });
    (async () => {
      const u = await fullUrl(p);
      if (!u) { if (live) setFailed(true); return; }
      // Decode first, so the switch from the preview to the full photo is instant.
      const img = new Image();
      img.src = u;
      await img.decode().catch(() => {});
      if (live) setSrc(u);
      // Get the neighbours ready too (downloaded only if this device keeps full photos).
      for (const n of [photos[index + 1], photos[index - 1]]) if (n) fullUrl(n, { download: mirrorsFullPhotos() }).then(decodeAhead).catch(() => {});
    })().catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [p?.id]);

  const step = (d) => { const i = index + d; if (i >= 0 && i < photos.length) onIndex(i); };
  const rect = () => stage.current.getBoundingClientRect();
  /** Keeps the zoomed photo covering the window: it can't be pushed out of view. */
  const limit = (v) => {
    if (v.s <= 1.001) return { s: 1, x: 0, y: 0 };
    const r = rect();
    // Size of the photo as shown (fitted into the window), from its pixel size.
    const fit = p.w && p.h ? Math.min(r.width / p.w, r.height / p.h) : 1;
    const w = p.w && p.h ? p.w * fit : r.width, h = p.w && p.h ? p.h * fit : r.height;
    const mx = Math.max(0, (w * v.s - r.width) / 2), my = Math.max(0, (h * v.s - r.height) / 2);
    return { s: v.s, x: clamp(v.x, -mx, mx), y: clamp(v.y, -my, my) };
  };
  /** Zoom from `z0` by `f`, keeping the point under `from` (screen) under `to`. */
  const zoomFrom = (z0, f, from, to = from) => {
    const r = rect(), cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
    const s = clamp(z0.s * f, 1, MAX_ZOOM), k = s / z0.s;
    return limit({ s, x: to.x - cx0 - (from.x - cx0 - z0.x) * k, y: to.y - cy0 - (from.y - cy0 - z0.y) * k });
  };
  const center = () => { const r = rect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const zoomBy = (f) => setZ(zoomFrom(zr.current, f, center()));
  const toggleZoom = (pt) => setZ(zr.current.s > 1 ? { s: 1, x: 0, y: 0 } : zoomFrom(zr.current, 2.5, pt));

  useEffect(() => {
    const onKey = (e) => {
      if (ui.modal || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === '+' || e.key === '=') zoomBy(1.5);
      else if (e.key === '-') zoomBy(1 / 1.5);
      else if (e.key === '0') setZ({ s: 1, x: 0, y: 0 });
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const pts = () => [...g.pts.values()];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const onDown = (e) => {
    stage.current.setPointerCapture?.(e.pointerId);
    g.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pts.size === 1) g.start = { x: e.clientX, y: e.clientY, t: Date.now(), z: zr.current };
    if (g.pts.size === 2) { const [a, b] = pts(); g.pinch = { d: dist(a, b), m: mid(a, b), z: zr.current }; g.start = null; setSwipe(0); }
  };
  const onMove = (e) => {
    if (!g.pts.has(e.pointerId)) return;
    g.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pinch && g.pts.size >= 2) {
      const [a, b] = pts();
      setZ(zoomFrom(g.pinch.z, dist(a, b) / g.pinch.d, g.pinch.m, mid(a, b)));
    } else if (g.start) {
      const dx = e.clientX - g.start.x, dy = e.clientY - g.start.y;
      if (g.start.z.s > 1) setZ(limit({ ...g.start.z, x: g.start.z.x + dx, y: g.start.z.y + dy }));
      else setSwipe(dx);
    }
  };
  const onUp = (e) => {
    if (!g.pts.has(e.pointerId)) return;
    g.pts.delete(e.pointerId);
    if (g.pinch) {
      // Pinch over: a finger still down goes on panning from here.
      g.pinch = null;
      const rest = pts()[0];
      g.start = rest ? { x: rest.x, y: rest.y, t: 0, z: zr.current } : null;
      return;
    }
    const s0 = g.start;
    g.start = null;
    setSwipe(0);
    if (!s0) return;
    const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
    if (Math.hypot(dx, dy) < 10 && Date.now() - s0.t < 300) {
      if (Date.now() - g.lastTap < 320) { g.lastTap = 0; toggleZoom({ x: e.clientX, y: e.clientY }); }
      else g.lastTap = Date.now();
    } else if (s0.z.s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (s0.z.s === 1 && dy > 110 && dy > Math.abs(dx)) onClose();
  };
  // Trackpad pinch (arrives as wheel + ctrlKey) or ⌘ + scroll zooms; two-finger scrolling moves
  // a zoomed photo around, and a sideways swipe goes to the next/previous photo.
  const onWheel = (e) => {
    e.preventDefault();
    const zc = zr.current;
    if (e.ctrlKey || e.metaKey) { setZ(zoomFrom(zc, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), { x: e.clientX, y: e.clientY })); return; }
    if (zc.s > 1) { setZ(limit({ ...zc, x: zc.x - e.deltaX, y: zc.y - e.deltaY })); return; }
    if (Date.now() < g.wheelLock || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    g.wheelX = (g.wheelX || 0) + e.deltaX;
    if (Math.abs(g.wheelX) > 120) { step(g.wheelX > 0 ? 1 : -1); g.wheelX = 0; g.wheelLock = Date.now() + 600; }
  };

  if (!p) return null;
  const album = store.get('albums', p.albumId);
  const isCover = !!album && store.albumCover(album)?.id === p.id;
  const save = async () => {
    const url = await fullUrl(p).catch(() => null);
    if (!url) { toast(t('photos.unavailable')); return; }
    const link = document.createElement('a');
    link.href = url; link.download = p.name;
    document.body.appendChild(link); link.click(); link.remove();
  };
  const del = async () => {
    if (!(await confirmDialog(t('photos.confirmDelete')))) return;
    if (photos.length <= 1) onClose();
    else if (index === photos.length - 1) onIndex(index - 1);
    store.remove('photos', p.id);
    toast(t('common.deleted'));
  };
  const transform = z.s > 1 ? `translate(${z.x}px, ${z.y}px) scale(${z.s})` : swipe ? `translateX(${swipe}px)` : '';
  const preview = thumbUrl(p);

  return html`<div class="lightbox" role="dialog" aria-modal="true" aria-label=${p.caption || p.name}>
    <div class="lb-top">
      <button type="button" class="lb-btn" onClick=${onClose} title=${t('common.close')} aria-label=${t('common.close')}><${Icon} name="x" size=${20} /></button>
      <span class="lb-count">${index + 1} / ${photos.length}</span>
      <span class="grow"></span>
      <button type="button" class="lb-btn" onClick=${() => (z.s > 1 ? setZ({ s: 1, x: 0, y: 0 }) : zoomBy(2.5))} title=${t('photos.zoomHint')} aria-label=${t('photos.zoomHint')}><${Icon} name="search" size=${18} /></button>
      <button type="button" class="lb-btn" onClick=${() => sharePhotos([p.id])} title=${t('photos.share')} aria-label=${t('photos.share')}><${Icon} name="share" size=${18} /></button>
      <button type="button" class="lb-btn" onClick=${() => editPhotoTags(p.id)} title=${t('photos.tagsTitle')} aria-label=${t('photos.tagsTitle')}><${Icon} name="tag" size=${18} /></button>
      <button type="button" class=${cx('lb-btn', isCover && 'on')} disabled=${isCover || !album} onClick=${() => { album && store.update('albums', album.id, { coverId: p.id }); toast(t('photos.coverSet')); }}
        title=${t('photos.setCover')} aria-label=${t('photos.setCover')}><${Icon} name="pin" size=${18} /></button>
      <button type="button" class="lb-btn" onClick=${save} title=${t('docs.download')} aria-label=${t('docs.download')}><${Icon} name="download" size=${18} /></button>
      <button type="button" class="lb-btn" onClick=${del} title=${t('common.delete')} aria-label=${t('common.delete')}><${Icon} name="trash" size=${18} /></button>
    </div>
    <div class="lb-stage" ref=${stage} onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp} onWheel=${onWheel}>
      ${src || preview
        ? html`<img class=${cx('lb-img', !src && 'loading')} src=${src || preview} alt=${p.caption || p.name} draggable="false"
            style=${transform ? `transform:${transform}` : ''} />`
        : failed ? html`<p class="lb-msg">${t('photos.unavailable')}</p>` : null}
      ${failed && (src || preview) && html`<p class="lb-msg lb-msg-bottom">${t('photos.unavailable')}</p>`}
      ${index > 0 && html`<button type="button" class="lb-nav lb-prev" onPointerDown=${(e) => e.stopPropagation()} onClick=${() => step(-1)} aria-label=${t('photos.prev')}><${Icon} name="chevL" size=${28} /></button>`}
      ${index < photos.length - 1 && html`<button type="button" class="lb-nav lb-next" onPointerDown=${(e) => e.stopPropagation()} onClick=${() => step(1)} aria-label=${t('photos.next')}><${Icon} name="chevR" size=${28} /></button>`}
    </div>
    <div class="lb-bottom">
      <input class="lb-caption" key=${p.id} defaultValue=${p.caption || ''} placeholder=${t('photos.caption')} aria-label=${t('photos.captionLabel')}
        onChange=${(e) => store.update('photos', p.id, { caption: e.target.value.trim() })}
        onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} />
      ${(p.tags || []).length > 0 && html`<span class="lb-tags">${p.tags.map((tag) => html`<button type="button" class="lb-tag" key=${tag} onClick=${() => editPhotoTags(p.id)}>#${tag}</button>`)}</span>`}
      <span class="lb-info">
        ${showAlbum && album && html`<a href=${'#/album/' + album.id}>${album.title}</a> · `}${[takenText(p), p.w && p.h ? `${p.w} × ${p.h}` : '', p.size ? fileSize(p.size) : ''].filter(Boolean).join(' · ')}
      </span>
    </div>
  </div>`;
}
