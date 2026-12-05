// Link collection: useful websites (shops, inspiration, authorities, manuals …)
// with tags, a tag filter, sorting and grouping, like the documents page.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { toast } from '../ui.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { sync, isConnected } from '../sync.js';
import { matches, hostOf, copyText, cx } from '../utils.js';
import { ViewHeader, Empty, Btn, TradeChip, Segmented } from '../components/common.js';
import { editLink } from '../components/forms.js';
import { TagBar, SelectionBar, SelectBox, activeTags } from '../components/tags.js';
import { Group, groupLabel } from './docs.js';

const SORTS = ['name', 'new', 'site'];
const GROUPS = ['none', 'tag', 'trade'];
const title = (l) => l.title || hostOf(l.url) || l.url;
const site = (l) => (hostOf(l.url) || '').replace(/^www\./, '');

const SORTERS = {
  name: (a, b) => title(a).localeCompare(title(b), undefined, { sensitivity: 'base' }),
  new: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
  site: (a, b) => site(a).localeCompare(site(b)) || SORTERS.name(a, b),
};

export function LinkList({ links, hideTrade, selected, onToggle }) {
  const selecting = !!selected;
  return html`<div class="list">${links.map((l) => {
    const isSel = selecting && selected.includes(l.id);
    const main = html`<span class="doc-icon"><${Icon} name="globe" size=${18} /></span>
      <span class="doc-main">
        <span class="doc-name">${title(l)}</span>
        <span class="doc-meta muted small">${site(l)}${l.notes ? ' · ' + l.notes : ''}</span>
        ${(l.tags || []).length > 0 && html`<span class="doc-tags">${l.tags.map((tag) => html`<span class="tag-label" key=${tag}>#${tag}</span>`)}</span>`}
      </span>`;
    return html`<div class=${cx('row', 'doc-row', isSel && 'selected')} key=${l.id}>
      ${selecting && html`<${SelectBox} checked=${isSel} onToggle=${() => onToggle(l.id)} label=${title(l)} />`}
      ${selecting
        ? html`<button class="doc-open" onClick=${() => onToggle(l.id)}>${main}</button>`
        : html`<a class="doc-open" href=${l.url} target="_blank" rel="noopener noreferrer" title=${l.url}>${main}</a>`}
      ${!hideTrade && l.tradeId && html`<span class="doc-links"><${TradeChip} id=${l.tradeId} /></span>`}
      ${!selecting && html`<span class="row-actions">
        <button class="icon-btn" title=${t('links.copy')} onClick=${async () => { await copyText(l.url); toast(t('links.copied')); }}><${Icon} name="copy" size=${15} /></button>
        <button class="icon-btn" title=${t('common.edit')} onClick=${() => editLink(l.id)}><${Icon} name="edit" size=${15} /></button>
      </span>`}
    </div>`;
  })}</div>`;
}

export function LinksView() {
  const [q, setQ] = useState('');
  const [tagFilter, setTagFilter] = useState([]);
  const [closed, setClosed] = useState({});
  const [selected, setSelected] = useState(null);
  const prefs = getPrefs();
  const sort = SORTS.includes(prefs.linksSort) ? prefs.linksSort : 'name';
  const group = GROUPS.includes(prefs.linksGroup) ? prefs.linksGroup : 'none';
  const all = store.list('links');
  const active = activeTags('links', tagFilter);
  const shown = all.filter((l) => active.every((tag) => (l.tags || []).includes(tag))
    && matches(q, title(l), l.url, l.notes, ...(l.tags || []), store.get('trades', l.tradeId)?.name)).sort(SORTERS[sort]);
  const groups = store.groupItems(shown, group);
  const sel = selected && selected.filter((id) => store.get('links', id));
  const toggle = (id) => setSelected(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const list = (links) => html`<${LinkList} links=${links} hideTrade=${group === 'trade'} selected=${sel} onToggle=${toggle} />`;

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.links')} icon="link" subtitle=${t('links.subtitle', { n: all.length })}
      actions=${html`${all.length > 0 && !sel && html`<${Btn} icon="check" label=${t('tags.select')} title=${t('tags.selectHint')} onClick=${() => setSelected([])} />`}
        <${Btn} kind="primary" icon="plus" label=${t('links.new')} onClick=${() => editLink(null, { tags: active })} />`} />
    ${isConnected() && sync.outdated && html`<div class="card warn-card"><${Icon} name="alert" size=${16} /><span>${t('sync.outdatedShort')} <a href="#/settings">${t('nav.settings')}</a></span></div>`}
    ${all.length > 0 && html`<div class="toolbar">
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      <div class="toolbar-group"><span class="muted small">${t('links.sortBy')}</span>
        <${Segmented} small value=${sort} onChange=${(v) => setPrefs({ linksSort: v })} options=${SORTS.map((s) => ({ value: s, label: t('links.sort.' + s) }))} /></div>
      <div class="toolbar-group"><span class="muted small">${t('docs.groupBy')}</span>
        <${Segmented} small value=${group} onChange=${(v) => setPrefs({ linksGroup: v })} options=${GROUPS.map((g) => ({ value: g, label: t('docs.group.' + g) }))} /></div>
    </div>`}
    <${TagBar} col="links" active=${active} onChange=${setTagFilter} />
    ${sel && html`<${SelectionBar} col="links" selected=${sel} all=${shown.map((l) => l.id)} onChange=${setSelected} onDone=${() => setSelected(null)} />`}
    ${all.length === 0
      ? html`<${Empty} icon="link" text=${t('links.empty')} action=${html`<${Btn} kind="primary" icon="plus" label=${t('links.new')} onClick=${() => editLink(null)} />`} />`
      : shown.length === 0
        ? html`<p class="muted pad">${t('palette.noResults')}</p>`
        : group === 'none'
          ? list(shown)
          : groups.map((g) => html`<${Group} key=${group + ':' + g.key} id=${group + ':' + g.key} label=${groupLabel(group, g.key)} count=${g.items.length}
              closed=${closed[group + ':' + g.key]} onToggle=${(id) => setClosed({ ...closed, [id]: !closed[id] })}>${list(g.items)}<//>`)}
  </div>`;
}
