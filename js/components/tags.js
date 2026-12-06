// Tags for documents and links: the input field, the filter bar, the
// selection bar for tagging several items at once, and the "manage tags"
// dialog (rename / delete a tag everywhere).
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { openModal, toast } from '../ui.js';
import { cx, fold } from '../utils.js';
import { Dialog, Btn, Field, confirmDialog } from './common.js';

/** Default suggestions per collection (a comma-separated i18n string). */
export const tagSuggestions = (col) => (col === 'links' ? t('links.tagSuggestions') : col === 'albums' ? t('photos.tagSuggestions')
  : col === 'photos' ? t('photos.photoTagSuggestions') : t('docs.tagSuggestions')).split(',');

/** Adds what's still typed in a TagInput to its tags. */
export const withDraft = (tags, draft, known) => store.normalizeTags([...tags, ...draft.split(',')], known);

/** Tags as removable chips plus a text field. Enter or comma adds; suggestions below. */
export function TagInput({ value, onChange, draft, setDraft, known, suggestions = [] }) {
  const add = (parts) => { onChange(store.normalizeTags([...value, ...parts], known)); setDraft(''); };
  const has = new Set(value.map(fold));
  const offer = store.normalizeTags([...known, ...suggestions])
    .filter((x) => !has.has(fold(x)) && fold(x).includes(fold(draft).trim())).slice(0, 12);
  const onInput = (e) => {
    const text = e.target.value;
    // A comma finishes a tag (Android keyboards don't report it as a key press).
    if (text.includes(',')) { const parts = text.split(','); add(parts.slice(0, -1)); setDraft(parts[parts.length - 1]); } else setDraft(text);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (draft.trim()) add([draft]); }
    else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
  };
  return html`<div class="tag-field">
    <div class="tag-input">
      ${value.map((tag) => html`<span class="chip tag on" key=${tag}>#${tag}
        <button type="button" class="chip-x" title=${t('tags.remove', { tag })} onClick=${() => onChange(value.filter((x) => x !== tag))}><${Icon} name="x" size=${11} /></button>
      </span>`)}
      <input value=${draft} onInput=${onInput} onKeyDown=${onKeyDown} placeholder=${value.length ? '' : t('tags.ph')} enterkeyhint="done" aria-label=${t('tags.label')} />
    </div>
    ${offer.length > 0 && html`<div class="chip-select">
      ${offer.map((tag) => html`<button type="button" class="chip" key=${tag} onClick=${() => add([tag])}><${Icon} name="plus" size=${11} />${tag}</button>`)}
    </div>`}
  </div>`;
}

/**
 * The tag filter above a list. `active`: selected tags (an item must have all of them).
 * `items`: count only these (e.g. the photos of one folder) instead of the whole collection.
 */
export function TagBar({ col, active, onChange, items }) {
  const tags = items ? store.tagCountsOf(items) : store.tagCounts(col);
  if (!tags.length) return null;
  const toggle = (tag) => onChange(active.includes(tag) ? active.filter((x) => x !== tag) : [...active, tag]);
  return html`<div class="tag-bar" role="group" aria-label=${t('tags.filter')}>
    <span class="tag-bar-icon" title=${t('tags.filter')}><${Icon} name="tag" size=${14} /></span>
    ${tags.map(({ tag, count }) => html`<button type="button" key=${tag} class=${cx('chip', 'tag', active.includes(tag) && 'on')}
      aria-pressed=${active.includes(tag)} onClick=${() => toggle(tag)}>#${tag} <small>${count}</small></button>`)}
    ${active.length > 0 && html`<button type="button" class="chip" onClick=${() => onChange([])}><${Icon} name="x" size=${11} />${t('tags.clear')}</button>`}
    <button type="button" class="icon-btn" title=${t('tags.manage')} aria-label=${t('tags.manage')} onClick=${() => manageTags(col)}><${Icon} name="edit" size=${14} /></button>
  </div>`;
}

/** Tags that are still in use, of the ones a view filters by. */
export const activeTags = (col, selected) => selected.filter((tag) => store.tagNames(col).includes(tag));

/** Bar shown while selecting items: count, select all/none, edit tags of the selection, done. */
export function SelectionBar({ col, selected, all, onChange, onDone }) {
  const allSelected = all.length > 0 && all.every((id) => selected.includes(id));
  return html`<div class="selection-bar">
    <span class="strong">${t('tags.selected', { n: selected.length })}</span>
    <button type="button" class="link-btn" onClick=${() => onChange(allSelected ? [] : all)}>${allSelected ? t('tags.selectNone') : t('tags.selectAll')}</button>
    <span class="grow"></span>
    <${Btn} small kind="primary" icon="tag" label=${t('tags.editSelected')} disabled=${!selected.length}
      onClick=${async () => { if (await editTagsOf(col, selected)) onDone(); }} />
    <${Btn} small label=${t('tags.done')} onClick=${onDone} />
  </div>`;
}

/** Checkbox at the start of a row while selecting. */
export function SelectBox({ checked, onToggle, label }) {
  return html`<input type="checkbox" class="select-box" checked=${checked} onChange=${onToggle} aria-label=${label} onClick=${(e) => e.stopPropagation()} />`;
}

/* ---------------- dialogs ---------------- */

/** Add and remove tags on several items. Resolves true when saved. */
export const editTagsOf = (col, ids) =>
  openModal((close) => html`<${BulkTagsForm} col=${col} ids=${ids} close=${close} />`);

function BulkTagsForm({ col, ids, close }) {
  const [add, setAdd] = useState([]);
  const [draft, setDraft] = useState('');
  const [drop, setDrop] = useState([]);
  const known = store.tagNames(col);
  const items = ids.map((id) => store.get(col, id)).filter(Boolean);
  const present = [...new Set(items.flatMap((x) => x.tags || []))].sort((a, b) => a.localeCompare(b))
    .map((tag) => ({ tag, n: items.filter((x) => (x.tags || []).includes(tag)).length }));
  const save = (e) => {
    e.preventDefault();
    const n = store.retag(col, ids, withDraft(add, draft, known), drop);
    toast(t('tags.updated', { n }));
    close(true);
  };
  const toggleDrop = (tag) => setDrop(drop.includes(tag) ? drop.filter((x) => x !== tag) : [...drop, tag]);
  return html`<form onSubmit=${save}>
    <${Dialog} title=${t('tags.bulkTitle', { n: items.length })} onClose=${() => close(false)}
      footer=${html`<span class="spacer"></span><${Btn} label=${t('common.cancel')} onClick=${() => close(false)} /><${Btn} kind="primary" type="submit" label=${t('common.save')} />`}>
      <div class="form-grid">
        <${Field} label=${t('tags.addTo')} class="span2" group>
          <${TagInput} value=${add} onChange=${setAdd} draft=${draft} setDraft=${setDraft} known=${known} suggestions=${tagSuggestions(col)} />
        <//>
        ${present.length > 0 && html`<${Field} label=${t('tags.removeFrom')} class="span2" group hint=${t('tags.removeHint')}>
          <div class="chip-select">${present.map(({ tag, n }) => html`<button type="button" key=${tag}
            class=${cx('chip', 'tag', drop.includes(tag) && 'drop')} aria-pressed=${drop.includes(tag)} onClick=${() => toggleDrop(tag)}>
            ${drop.includes(tag) && html`<${Icon} name="x" size=${11} />`}#${tag} <small>${n}/${items.length}</small></button>`)}</div>
        <//>`}
      </div>
    <//>
  </form>`;
}

/** Rename or delete tags of a collection. */
export const manageTags = (col) => openModal((close) => html`<${ManageTags} col=${col} close=${close} />`);

function ManageTags({ col, close }) {
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const tags = store.tagCounts(col);
  const rename = (e) => {
    e.preventDefault();
    if (name.trim() && name.trim() !== editing) { store.renameTag(col, editing, name); toast(t('tags.renamed')); }
    setEditing(null);
  };
  const del = async (tag, count) => {
    close();
    if (await confirmDialog(t('tags.confirmDelete', { tag, n: count }))) { store.deleteTag(col, tag); toast(t('common.deleted')); }
    manageTags(col);
  };
  return html`<${Dialog} title=${t('tags.manage')} onClose=${() => close()}
      footer=${html`<span class="spacer"></span><${Btn} kind="primary" label=${t('tags.done')} onClick=${() => close()} />`}>
    ${tags.length === 0 && html`<p class="muted">${t('tags.noneYet')}</p>`}
    <p class="hint">${t('tags.manageHint')}</p>
    <div class="list tag-manage">${tags.map(({ tag, count }) => editing === tag
      ? html`<form class="row" key=${tag} onSubmit=${rename}>
          <input value=${name} onInput=${(e) => setName(e.target.value)} autofocus aria-label=${t('tags.rename')} />
          <${Btn} small kind="primary" type="submit" icon="check" title=${t('common.save')} />
          <${Btn} small kind="ghost" icon="x" title=${t('common.cancel')} onClick=${() => setEditing(null)} />
        </form>`
      : html`<div class="row" key=${tag}>
          <span class="grow">#${tag} <span class="muted small">${t('tags.usedBy', { n: count })}</span></span>
          <${Btn} small kind="ghost" icon="edit" title=${t('tags.rename')} onClick=${() => { setEditing(tag); setName(tag); }} />
          <${Btn} small kind="ghost" icon="trash" title=${t('common.delete')} onClick=${() => del(tag, count)} />
        </div>`)}</div>
  <//>`;
}
