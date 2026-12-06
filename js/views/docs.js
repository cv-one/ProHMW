// Documents you need regularly (floor plan, contract, offers, measurements).
// Files live in the shared Drive folder when sync is on. Tags help find them:
// filter by tag at the top, group the list by trade, tag or file type, and
// select several documents to tag them in one go.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import * as store from '../store.js';
import { toast } from '../ui.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { isConnected } from '../sync.js';
import { fileSize, pickFiles, matches, cx, inPeriod } from '../utils.js';
import { ViewHeader, Empty, Btn, TradeChip, Segmented, openDocument, docIcon } from '../components/common.js';
import { editDocument } from '../components/forms.js';
import { TagBar, SelectionBar, SelectBox, activeTags } from '../components/tags.js';

async function upload(files, links) {
  if (!files.length) return;
  for (const f of files) await store.addDocument(f, links);
  toast(t('docs.uploaded', { n: files.length }));
}

export function UploadButton({ links = {}, small }) {
  return html`<${Btn} small=${small} kind=${small ? 'ghost' : 'primary'} icon="upload" label=${small ? '' : t('docs.upload')} title=${t('docs.upload')}
    onClick=${async () => upload(await pickFiles(), links)} />`;
}

/**
 * List of documents. `selected` (array of ids) turns on selection mode: a tap
 * then (de)selects instead of opening. `hideTrade`: the list is already grouped by trade.
 * `sort`: 'new' (default) | 'old' | 'name'.
 */
export const DOC_SORTERS = {
  new: (a, b) => store.itemDate(b).localeCompare(store.itemDate(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''),
  old: (a, b) => store.itemDate(a).localeCompare(store.itemDate(b)) || (a.createdAt || '').localeCompare(b.createdAt || ''),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
};

export function DocList({ docs, compact, hideTrade, selected, onToggle, sort = 'new' }) {
  if (!docs.length) return html`<p class="muted pad small">${t('docs.none')}</p>`;
  const selecting = !!selected;
  return html`<div class="list">${[...docs].sort(DOC_SORTERS[sort] || DOC_SORTERS.new).map((d) => {
    const c = store.get('companies', d.companyId);
    const g = store.get('contacts', d.contactId);
    const isSel = selecting && selected.includes(d.id);
    return html`<div class=${cx('row', 'doc-row', isSel && 'selected')} key=${d.id}>
      ${selecting && html`<${SelectBox} checked=${isSel} onToggle=${() => onToggle(d.id)} label=${d.name} />`}
      <button class="doc-open" onClick=${() => (selecting ? onToggle(d.id) : openDocument(d))} title=${selecting ? d.name : t('docs.open')}>
        <span class="doc-icon"><${Icon} name=${docIcon(d)} size=${compact ? 15 : 18} /></span>
        <span class="doc-main">
          <span class="doc-name">${d.name}</span>
          ${!compact && html`<span class="doc-meta muted small" title=${t('docs.uploadedOn', { d: fmtDate(d.createdAt) })}>${fmtDate(store.itemDate(d))} · ${fileSize(d.size)}${d.notes ? ' · ' + d.notes : ''}</span>`}
          ${(d.tags || []).length > 0 && html`<span class="doc-tags">${d.tags.map((tag) => html`<span class="tag-label" key=${tag}>#${tag}</span>`)}</span>`}
        </span>
      </button>
      ${!compact && ((!hideTrade && d.tradeId) || c || g) && html`<span class="doc-links">
        ${!hideTrade && d.tradeId && html`<${TradeChip} id=${d.tradeId} />`}
        ${c && html`<a class="chip" href=${'#/company/' + c.id}><${Icon} name="building" size=${11} />${c.name}</a>`}
        ${g && html`<a class="chip" href="#/general"><${Icon} name="key" size=${11} />${g.name}</a>`}
      </span>`}
      ${!selecting && html`<span class="row-actions">
        <button class=${cx('icon-btn', 'pin-btn', d.pinned && 'on')} title=${d.pinned ? t('docs.unpin') : t('docs.pin')} aria-pressed=${!!d.pinned}
          onClick=${() => store.togglePin(d.id)}><${Icon} name="pin" size=${15} /></button>
        <button class="icon-btn" title=${t('docs.download')} onClick=${() => openDocument(d, { download: true })}><${Icon} name="download" size=${15} /></button>
        <button class="icon-btn" title=${t('common.edit')} onClick=${() => editDocument(d.id)}><${Icon} name="edit" size=${15} /></button>
      </span>`}
    </div>`;
  })}</div>`;
}

/** The pinned documents as cards: one tap opens them. Nothing when none are pinned. */
export function PinnedDocs({ title }) {
  const docs = store.pinnedDocuments();
  if (!docs.length) return null;
  return html`<section class="pinned-docs" aria-label=${title}>
    <h2 class="pinned-title"><${Icon} name="pin" size=${13} />${title}</h2>
    <div class="pin-grid">${docs.map((d) => html`<button type="button" class="pin-card" key=${d.id} onClick=${() => openDocument(d)} title=${t('docs.open') + ': ' + d.name}>
      <span class="doc-icon"><${Icon} name=${docIcon(d)} size=${20} /></span>
      <span class="doc-main"><span class="doc-name">${d.name}</span>
        <span class="muted small">${fmtDate(store.itemDate(d))} · ${fileSize(d.size)}</span></span>
    </button>`)}</div>
  </section>`;
}

const GROUPS = ['none', 'trade', 'tag', 'type', 'month'];
const ORIGINS = ['all', 'company', 'general', 'internal'];
const PERIODS = ['all', '30d', '12m', 'year', 'lastYear', 'custom'];
const SORTS = ['new', 'old', 'name'];

export function groupLabel(by, key) {
  if (by === 'trade') return key ? store.get('trades', key)?.name : t('docs.general');
  if (by === 'tag') return key ? '#' + key : t('tags.none');
  if (by === 'type') return t('docs.type.' + key);
  if (by === 'month') return fmtMonth(key);
  return '';
}

/** Collapsible group heading + content, used by documents and links. */
export function Group({ id, label, count, closed, onToggle, children }) {
  return html`<div class="doc-group">
    <button type="button" class="doc-group-head" aria-expanded=${!closed} onClick=${() => onToggle(id)}>
      <${Icon} name=${closed ? 'chevR' : 'chevD'} size=${14} /><span>${label}</span><span class="count">${count}</span>
    </button>
    ${!closed && children}
  </div>`;
}

export function DocsView() {
  const [q, setQ] = useState('');
  const [trade, setTrade] = useState('all');
  const [tagFilter, setTagFilter] = useState([]);
  const [closed, setClosed] = useState({});
  const [selected, setSelected] = useState(null); // null = not selecting
  const [drag, setDrag] = useState(false);
  const [origin, setOrigin] = useState('all');
  const [period, setPeriod] = useState({ id: 'all', from: '', to: '' });
  const group = GROUPS.includes(getPrefs().docsGroup) ? getPrefs().docsGroup : 'none';
  const sort = SORTS.includes(getPrefs().docsSort) ? getPrefs().docsSort : 'new';
  const all = store.list('documents');
  const active = activeTags('documents', tagFilter);
  const trades = store.tradesSorted().filter((tr) => all.some((d) => d.tradeId === tr.id));
  const shown = all.filter((d) => (trade === 'all' || (trade === 'none' ? !d.tradeId : d.tradeId === trade))
    && active.every((tag) => (d.tags || []).includes(tag))
    && (origin === 'all' || store.docOrigin(d) === origin)
    && inPeriod(store.itemDate(d), period.id, period.from, period.to)
    && matches(q, d.name, d.notes, ...(d.tags || []), store.get('companies', d.companyId)?.name,
      store.get('trades', d.tradeId)?.name, store.get('contacts', d.contactId)?.name));
  const groups = store.groupItems(shown, group);

  // New uploads get the trade and tags currently filtered by.
  const links = { ...(trade !== 'all' && trade !== 'none' ? { tradeId: trade } : {}), tags: active };
  const onDrop = (e) => { e.preventDefault(); setDrag(false); upload([...(e.dataTransfer?.files || [])], links); };
  const sel = selected && selected.filter((id) => store.get('documents', id));
  const toggle = (id) => setSelected(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const list = (docs) => html`<${DocList} docs=${docs} hideTrade=${group === 'trade'} selected=${sel} onToggle=${toggle} sort=${sort} />`;
  const filtered = origin !== 'all' || period.id !== 'all';

  return html`<div class=${cx('view', drag && 'dragging')} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${(e) => e.currentTarget === e.target && setDrag(false)} onDrop=${onDrop}>
    <${ViewHeader} title=${t('nav.docs')} icon="docs" subtitle=${t('docs.subtitle', { n: all.length })}
      actions=${html`${all.length > 0 && !sel && html`<${Btn} icon="check" label=${t('tags.select')} title=${t('tags.selectHint')} onClick=${() => setSelected([])} />`}
        <${UploadButton} links=${links} />`} />
    <${PinnedDocs} title=${t('docs.pinned')} />
    ${all.length > 0 && !all.some((d) => d.pinned) && html`<p class="hint pin-hint"><${Icon} name="pin" size=${13} /> ${t('docs.pinHint')}</p>`}
    <div class="toolbar">
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      ${trades.length > 0 && html`<${Segmented} small value=${trade} onChange=${setTrade} options=${[{ value: 'all', label: t('common.all') }, ...trades.map((tr) => ({ value: tr.id, label: tr.name })), { value: 'none', label: t('docs.general') }]} />`}
      ${all.length > 0 && html`<div class="toolbar-group"><span class="muted small">${t('docs.groupBy')}</span>
        <${Segmented} small value=${group} onChange=${(v) => setPrefs({ docsGroup: v })} options=${GROUPS.map((g) => ({ value: g, label: t('docs.group.' + g) }))} /></div>`}
    </div>
    ${all.length > 0 && html`<div class="toolbar filter-row">
      <label class="select-label"><span class="muted small">${t('docs.origin')}</span>
        <select class="select-sm" value=${origin} onChange=${(e) => setOrigin(e.target.value)}>
          ${ORIGINS.map((o) => html`<option value=${o}>${t('docs.origin.' + o)}</option>`)}
        </select></label>
      <label class="select-label"><span class="muted small">${t('docs.period')}</span>
        <select class="select-sm" value=${period.id} onChange=${(e) => setPeriod({ ...period, id: e.target.value })}>
          ${PERIODS.map((p) => html`<option value=${p}>${t('docs.period.' + p)}</option>`)}
        </select></label>
      ${period.id === 'custom' && html`<span class="date-range">
        <input type="date" class="select-sm" value=${period.from} max=${period.to || undefined} onInput=${(e) => setPeriod({ ...period, from: e.target.value })} aria-label=${t('docs.from')} />
        <span class="muted">–</span>
        <input type="date" class="select-sm" value=${period.to} min=${period.from || undefined} onInput=${(e) => setPeriod({ ...period, to: e.target.value })} aria-label=${t('docs.to')} /></span>`}
      <label class="select-label"><span class="muted small">${t('links.sortBy')}</span>
        <select class="select-sm" value=${sort} onChange=${(e) => setPrefs({ docsSort: e.target.value })}>
          ${SORTS.map((s) => html`<option value=${s}>${t('docs.sort.' + s)}</option>`)}
        </select></label>
      ${filtered && html`<button type="button" class="link-btn small" onClick=${() => { setOrigin('all'); setPeriod({ id: 'all', from: '', to: '' }); }}>${t('docs.resetFilters')}</button>`}
      ${(filtered || q || active.length > 0) && html`<span class="muted small">${t('docs.shown', { n: shown.length, total: all.length })}</span>`}
    </div>`}
    <${TagBar} col="documents" active=${active} onChange=${setTagFilter} />
    ${sel && html`<${SelectionBar} col="documents" selected=${sel} all=${shown.map((d) => d.id)} onChange=${setSelected} onDone=${() => setSelected(null)} />`}
    ${all.length === 0
      ? html`<${Empty} icon="docs" text=${t('docs.empty')} action=${html`<${UploadButton} />`} />`
      : group === 'none' || !groups.length
        ? list(shown)
        : groups.map((g) => html`<${Group} key=${group + ':' + g.key} id=${group + ':' + g.key} label=${groupLabel(group, g.key)} count=${g.items.length}
            closed=${closed[group + ':' + g.key]} onToggle=${(id) => setClosed({ ...closed, [id]: !closed[id] })}>${list(g.items)}<//>`)}
    <p class="hint pad">${isConnected() ? t('docs.syncHint') : t('docs.localHint')}</p>
    ${drag && html`<div class="drop-hint"><${Icon} name="upload" size=${28} />${t('docs.drop')}</div>`}
  </div>`;
}
