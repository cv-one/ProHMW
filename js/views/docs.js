// Documents you need regularly (floor plan, contract, offers, measurements).
// Files live in the shared Drive folder when sync is on. Tags help find them:
// filter by tag at the top, and group the list by trade, tag or file type.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtDate } from '../i18n.js';
import * as store from '../store.js';
import { toast } from '../ui.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { isConnected } from '../sync.js';
import { fileSize, pickFiles, matches, byKey, cx } from '../utils.js';
import { ViewHeader, Empty, Btn, TradeChip, Segmented, openDocument, docIcon } from '../components/common.js';
import { editDocument } from '../components/forms.js';

async function upload(files, links) {
  if (!files.length) return;
  for (const f of files) await store.addDocument(f, links);
  toast(t('docs.uploaded', { n: files.length }));
}

export function UploadButton({ links = {}, small }) {
  return html`<${Btn} small=${small} kind=${small ? 'ghost' : 'primary'} icon="upload" label=${small ? '' : t('docs.upload')} title=${t('docs.upload')}
    onClick=${async () => upload(await pickFiles(), links)} />`;
}

export function DocList({ docs, compact, hideTrade }) {
  if (!docs.length) return html`<p class="muted pad small">${t('docs.none')}</p>`;
  return html`<div class="list">${docs.sort(byKey((d) => d.createdAt, -1)).map((d) => {
    const c = store.get('companies', d.companyId);
    return html`<div class="row doc-row" key=${d.id}>
      <button class="doc-open" onClick=${() => openDocument(d)} title=${t('docs.open')}>
        <span class="doc-icon"><${Icon} name=${docIcon(d)} size=${compact ? 15 : 18} /></span>
        <span class="doc-main">
          <span class="doc-name">${d.name}</span>
          ${!compact && html`<span class="doc-meta muted small">${fileSize(d.size)} · ${fmtDate(d.createdAt)}${d.notes ? ' · ' + d.notes : ''}</span>`}
          ${(d.tags || []).length > 0 && html`<span class="doc-tags">${d.tags.map((tag) => html`<span class="tag-label" key=${tag}>#${tag}</span>`)}</span>`}
        </span>
      </button>
      ${!compact && ((!hideTrade && d.tradeId) || c) && html`<span class="doc-links">
        ${!hideTrade && d.tradeId && html`<${TradeChip} id=${d.tradeId} />`}
        ${c && html`<a class="chip" href=${'#/company/' + c.id}><${Icon} name="building" size=${11} />${c.name}</a>`}
      </span>`}
      <span class="row-actions">
        <button class="icon-btn" title=${t('docs.download')} onClick=${() => openDocument(d, { download: true })}><${Icon} name="download" size=${15} /></button>
        <button class="icon-btn" title=${t('common.edit')} onClick=${() => editDocument(d.id)}><${Icon} name="edit" size=${15} /></button>
      </span>
    </div>`;
  })}</div>`;
}

const GROUPS = ['none', 'trade', 'tag', 'type'];

function groupLabel(by, key) {
  if (by === 'trade') return key ? store.get('trades', key)?.name : t('docs.general');
  if (by === 'tag') return key ? '#' + key : t('docs.untagged');
  if (by === 'type') return t('docs.type.' + key);
  return '';
}

export function DocsView() {
  const [q, setQ] = useState('');
  const [trade, setTrade] = useState('all');
  const [tagFilter, setTagFilter] = useState([]);
  const [closed, setClosed] = useState({});
  const [drag, setDrag] = useState(false);
  const group = GROUPS.includes(getPrefs().docsGroup) ? getPrefs().docsGroup : 'none';
  const all = store.list('documents');
  const tags = store.docTags();
  const active = tagFilter.filter((tag) => tags.some((x) => x.tag === tag));
  const trades = store.tradesSorted().filter((tr) => all.some((d) => d.tradeId === tr.id));
  const shown = all.filter((d) => (trade === 'all' || (trade === 'none' ? !d.tradeId : d.tradeId === trade))
    && active.every((tag) => (d.tags || []).includes(tag))
    && matches(q, d.name, d.notes, ...(d.tags || []), store.get('companies', d.companyId)?.name, store.get('trades', d.tradeId)?.name));
  const groups = store.groupDocuments(shown, group);

  // New uploads get the trade and tags currently filtered by.
  const links = { ...(trade !== 'all' && trade !== 'none' ? { tradeId: trade } : {}), tags: active };
  const toggleTag = (tag) => setTagFilter(active.includes(tag) ? active.filter((x) => x !== tag) : [...active, tag]);
  const toggleGroup = (id) => setClosed({ ...closed, [id]: !closed[id] });
  const onDrop = (e) => { e.preventDefault(); setDrag(false); upload([...(e.dataTransfer?.files || [])], links); };

  return html`<div class=${cx('view', drag && 'dragging')} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${(e) => e.currentTarget === e.target && setDrag(false)} onDrop=${onDrop}>
    <${ViewHeader} title=${t('nav.docs')} icon="docs" subtitle=${t('docs.subtitle', { n: all.length })}
      actions=${html`<${UploadButton} links=${links} />`} />
    <div class="toolbar">
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      ${trades.length > 0 && html`<${Segmented} small value=${trade} onChange=${setTrade} options=${[{ value: 'all', label: t('common.all') }, ...trades.map((tr) => ({ value: tr.id, label: tr.name })), { value: 'none', label: t('docs.general') }]} />`}
      ${all.length > 0 && html`<div class="toolbar-group"><span class="muted small">${t('docs.groupBy')}</span>
        <${Segmented} small value=${group} onChange=${(v) => setPrefs({ docsGroup: v })} options=${GROUPS.map((g) => ({ value: g, label: t('docs.group.' + g) }))} /></div>`}
    </div>
    ${tags.length > 0 && html`<div class="tag-bar" role="group" aria-label=${t('docs.filterTags')}>
      <span class="tag-bar-icon" title=${t('docs.filterTags')}><${Icon} name="tag" size=${14} /></span>
      ${tags.map(({ tag, count }) => html`<button type="button" key=${tag} class=${cx('chip', 'tag', active.includes(tag) && 'on')} aria-pressed=${active.includes(tag)} onClick=${() => toggleTag(tag)}>#${tag} <small>${count}</small></button>`)}
      ${active.length > 0 && html`<button type="button" class="chip" onClick=${() => setTagFilter([])}><${Icon} name="x" size=${11} />${t('docs.clearTags')}</button>`}
    </div>`}
    ${all.length === 0
      ? html`<${Empty} icon="docs" text=${t('docs.empty')} action=${html`<${UploadButton} />`} />`
      : group === 'none' || !groups.length
        ? html`<${DocList} docs=${shown} />`
        : groups.map((g) => {
          const id = group + ':' + g.key;
          return html`<div class="doc-group" key=${id}>
            <button type="button" class="doc-group-head" aria-expanded=${!closed[id]} onClick=${() => toggleGroup(id)}>
              <${Icon} name=${closed[id] ? 'chevR' : 'chevD'} size=${14} />
              <span>${groupLabel(group, g.key)}</span><span class="count">${g.docs.length}</span>
            </button>
            ${!closed[id] && html`<${DocList} docs=${g.docs} hideTrade=${group === 'trade'} />`}
          </div>`;
        })}
    <p class="hint pad">${isConnected() ? t('docs.syncHint') : t('docs.localHint')}</p>
    ${drag && html`<div class="drop-hint"><${Icon} name="upload" size=${28} />${t('docs.drop')}</div>`}
  </div>`;
}
