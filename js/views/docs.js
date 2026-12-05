// Documents you need regularly (floor plan, contract, offers, measurements).
// Phase 1: files are stored on this device. Phase 2: in the shared Drive folder.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtDate } from '../i18n.js';
import * as store from '../store.js';
import { toast } from '../ui.js';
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

export function DocList({ docs, compact }) {
  if (!docs.length) return html`<p class="muted pad small">${t('docs.none')}</p>`;
  return html`<div class="list">${docs.sort(byKey((d) => d.createdAt, -1)).map((d) => {
    const c = store.get('companies', d.companyId);
    return html`<div class="row doc-row" key=${d.id}>
      <button class="doc-open" onClick=${() => openDocument(d)} title=${t('docs.open')}>
        <span class="doc-icon"><${Icon} name=${docIcon(d)} size=${compact ? 15 : 18} /></span>
        <span class="doc-main">
          <span class="doc-name">${d.name}</span>
          ${!compact && html`<span class="doc-meta muted small">${fileSize(d.size)} · ${fmtDate(d.createdAt)}${d.notes ? ' · ' + d.notes : ''}</span>`}
        </span>
      </button>
      ${!compact && d.tradeId && html`<${TradeChip} id=${d.tradeId} />`}
      ${!compact && c && html`<a class="chip" href=${'#/company/' + c.id}><${Icon} name="building" size=${11} />${c.name}</a>`}
      <span class="row-actions">
        <button class="icon-btn" title=${t('docs.download')} onClick=${() => openDocument(d, { download: true })}><${Icon} name="download" size=${15} /></button>
        <button class="icon-btn" title=${t('common.edit')} onClick=${() => editDocument(d.id)}><${Icon} name="edit" size=${15} /></button>
      </span>
    </div>`;
  })}</div>`;
}

export function DocsView() {
  const [q, setQ] = useState('');
  const [trade, setTrade] = useState('all');
  const [drag, setDrag] = useState(false);
  const all = store.list('documents');
  const trades = store.tradesSorted().filter((tr) => all.some((d) => d.tradeId === tr.id));
  const shown = all.filter((d) => (trade === 'all' || (trade === 'none' ? !d.tradeId : d.tradeId === trade))
    && matches(q, d.name, d.notes, store.get('companies', d.companyId)?.name, store.get('trades', d.tradeId)?.name));

  const onDrop = (e) => { e.preventDefault(); setDrag(false); upload([...(e.dataTransfer?.files || [])], trade !== 'all' && trade !== 'none' ? { tradeId: trade } : {}); };

  return html`<div class=${cx('view', drag && 'dragging')} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${(e) => e.currentTarget === e.target && setDrag(false)} onDrop=${onDrop}>
    <${ViewHeader} title=${t('nav.docs')} icon="docs" subtitle=${t('docs.subtitle', { n: all.length })}
      actions=${html`<${UploadButton} links=${trade !== 'all' && trade !== 'none' ? { tradeId: trade } : {}} />`} />
    <div class="toolbar">
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      ${trades.length > 0 && html`<${Segmented} small value=${trade} onChange=${setTrade} options=${[{ value: 'all', label: t('common.all') }, ...trades.map((tr) => ({ value: tr.id, label: tr.name })), { value: 'none', label: t('docs.general') }]} />`}
    </div>
    ${all.length === 0
      ? html`<${Empty} icon="docs" text=${t('docs.empty')} action=${html`<${UploadButton} />`} />`
      : html`<${DocList} docs=${shown} />`}
    <p class="hint pad">${isConnected() ? t('docs.syncHint') : t('docs.localHint')}</p>
    ${drag && html`<div class="drop-hint"><${Icon} name="upload" size=${28} />${t('docs.drop')}</div>`}
  </div>`;
}
