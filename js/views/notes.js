// Notes: free text (ideas, measurements, decisions), optionally per trade.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, relDays } from '../i18n.js';
import * as store from '../store.js';
import { go } from '../router.js';
import { matches, byKey, cx, debounce } from '../utils.js';
import { ViewHeader, Empty, Btn, TradeChip, shareText, confirmDialog } from '../components/common.js';

export const newNote = (defaults = {}) => {
  const n = store.create('notes', { title: '', body: '', tradeId: null, pinned: false, ...defaults });
  go('/note/' + n.id);
};

export function NotesView() {
  const [q, setQ] = useState('');
  const notes = store.list('notes').filter((n) => matches(q, n.title, n.body))
    .sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt > a.updatedAt ? 1 : -1));
  return html`<div class="view">
    <${ViewHeader} title=${t('nav.notes')} icon="notes" actions=${html`<${Btn} kind="primary" icon="plus" label=${t('notes.new')} onClick=${() => newNote()} />`} />
    <div class="toolbar"><div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div></div>
    ${notes.length === 0 ? html`<${Empty} icon="notes" text=${t('notes.none')} />` : html`<div class="note-grid">
      ${notes.map((n) => html`<a class="note-card" href=${'#/note/' + n.id} key=${n.id}>
        <div class="note-card-title">${n.pinned && html`<${Icon} name="pin" size=${13} />`}${n.title || t('notes.untitled')}</div>
        <div class="note-card-body">${(n.body || '').slice(0, 220)}</div>
        <div class="note-card-foot">${n.tradeId && html`<${TradeChip} id=${n.tradeId} link=${false} />`}<span class="muted small">${relDays(n.updatedAt)}</span></div>
      </a>`)}
    </div>`}
  </div>`;
}

/** Editor with autosave (every keystroke is saved after a short pause). */
export function NoteView({ id }) {
  const note = store.get('notes', id);
  const [draft, setDraft] = useState(() => note && { title: note.title, body: note.body });
  const save = useRef(debounce((nid, patch) => store.update('notes', nid, patch), 400)).current;
  const area = useRef(null);
  const latest = useRef(draft);

  useEffect(() => () => save.flush(), []);
  useEffect(() => { const a = area.current; if (a) { a.style.height = 'auto'; a.style.height = a.scrollHeight + 'px'; } }, [draft?.body, id]);

  if (!note || !draft) return html`<div class="view"><${Empty} text=${t('common.notFound')} /></div>`;
  // Build on the latest draft (not the render-time copy), so fast edits in both fields are never lost.
  const change = (k) => (e) => {
    const next = { ...latest.current, [k]: e.target.value };
    latest.current = next; setDraft(next); save(id, next);
  };
  const del = async () => { if (await confirmDialog(t('notes.confirmDelete'))) { store.remove('notes', id); go('/notes'); } };

  return html`<div class="view note-view">
    <${ViewHeader} title=${draft.title || t('notes.untitled')} icon="note" subtitle=${t('notes.saved', { d: relDays(note.updatedAt) })}
      actions=${html`
        <${Btn} icon="pin" kind=${note.pinned ? 'primary' : 'secondary'} title=${t('notes.pin')} onClick=${() => store.update('notes', id, { pinned: !note.pinned })} />
        <${Btn} icon="share" title=${t('share.title')} onClick=${() => shareText({ title: draft.title || t('notes.untitled'), text: draft.body })} />
        <${Btn} icon="trash" kind="danger-ghost" title=${t('common.delete')} onClick=${del} />`} />
    <div class="note-editor">
      <input class="note-title" value=${draft.title} onInput=${change('title')} placeholder=${t('notes.titlePh')} autofocus=${!draft.title} />
      <div class="note-meta">
        <select value=${note.tradeId || ''} onChange=${(e) => store.update('notes', id, { tradeId: e.target.value || null })} aria-label=${t('common.trade')}>
          <option value="">${t('notes.noTrade')}</option>
          ${store.tradesSorted().map((tr) => html`<option value=${tr.id}>${tr.name}</option>`)}
        </select>
      </div>
      <textarea ref=${area} class="note-body" value=${draft.body} onInput=${change('body')} placeholder=${t('notes.bodyPh')}></textarea>
    </div>
  </div>`;
}
