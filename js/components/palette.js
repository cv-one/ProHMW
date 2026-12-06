// Command palette (⌘K / Ctrl+K): jump to anything, or run a command.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, lang, setLang } from '../i18n.js';
import * as store from '../store.js';
import { setPrefs, resolvedTheme } from '../prefs.js';
import { go } from '../router.js';
import { setPalette } from '../ui.js';
import { matches, cx, download, todayStr } from '../utils.js';
import { editCompany, editTodo, editContact, editTrade, editLink, editAlbum } from './forms.js';
import { checkForUpdatesNow } from '../updates.js';
import { closeOtherTabs, closeAllTabs } from './layout.js';
import { openDocument } from './common.js';

function buildItems() {
  const cmd = (label, icon, run) => ({ kind: t('palette.command'), label, icon, run });
  const nav = (label, icon, path, sub, color) => ({ kind: sub || '', label, icon, color, run: () => go(path) });
  return [
    cmd(t('company.new'), 'plus', () => editCompany(null)),
    cmd(t('todo.new'), 'plus', () => editTodo(null)),
    cmd(t('notes.new'), 'plus', () => { const n = store.create('notes', { title: '', body: '', tradeId: null, pinned: false }); go('/note/' + n.id); }),
    cmd(t('contact.new'), 'plus', () => editContact(null)),
    cmd(t('trade.new'), 'plus', () => editTrade(null)),
    cmd(t('links.new'), 'plus', () => editLink(null)),
    cmd(t('photos.newAlbum'), 'plus', () => editAlbum(null)),
    cmd(t('general.new'), 'plus', () => editContact(null, { category: 'management' })),
    cmd(t('palette.toggleTheme'), 'moon', () => setPrefs({ theme: resolvedTheme() === 'dark' ? 'light' : 'dark' })),
    cmd(t('palette.switchLang'), 'globe', () => setLang(lang() === 'de' ? 'en' : 'de')),
    cmd(t('tabs.closeOthers'), 'closeTabs', closeOtherTabs),
    cmd(t('tabs.closeAll'), 'closeTabs', closeAllTabs),
    cmd(t('update.check'), 'refresh', checkForUpdatesNow),
    cmd(t('settings.export'), 'download', () => download(`project-hmw-${todayStr()}.json`, store.exportData(), 'application/json')),
    nav(t('nav.home'), 'home', '/home', t('palette.view')),
    nav(t('nav.waiting'), 'clock', '/waiting', t('palette.view')),
    nav(t('nav.todos'), 'todos', '/todos', t('palette.view')),
    nav(t('nav.calendar'), 'calendar', '/calendar', t('palette.view')),
    nav(t('nav.general'), 'key', '/general', t('palette.view')),
    nav(t('nav.contacts'), 'contacts', '/contacts', t('palette.view')),
    nav(t('nav.docs'), 'docs', '/docs', t('palette.view')),
    nav(t('nav.photos'), 'image', '/photos', t('palette.view')),
    nav(t('nav.links'), 'link', '/links', t('palette.view')),
    nav(t('nav.notes'), 'notes', '/notes', t('palette.view')),
    nav(t('nav.settings'), 'settings', '/settings', t('palette.view')),
    ...store.pinnedDocuments().map((d) => ({ kind: t('docs.pinned'), label: d.name, icon: 'pin', extra: (d.tags || []).join(' '), run: () => openDocument(d) })),
    ...store.tradesSorted().map((x) => nav(x.name, x.icon, '/trade/' + x.id, t('common.trade'), x.color)),
    ...store.list('companies').map((x) => ({ ...nav(x.name, 'building', '/company/' + x.id, t('common.company')), extra: [...store.peopleOf(x).flatMap((p) => [p.name, p.phone, p.email]), ...(x.phones || []), ...(x.emails || [])].join(' ') })),
    ...store.list('contacts').map((x) => ({ kind: x.category ? t('gcat.' + x.category) : t('common.contact'), label: x.name, icon: x.category ? 'key' : 'user', extra: [x.role, x.org, x.person, x.number, x.phone, x.email].join(' '), run: () => editContact(x.id) })),
    ...store.list('links').map((x) => ({ kind: t('common.link'), label: x.title || x.url, icon: 'link', extra: [x.url, ...(x.tags || [])].join(' '), run: () => window.open(x.url, '_blank', 'noopener') })),
    ...store.list('notes').map((x) => nav(x.title || t('notes.untitled'), 'note', '/note/' + x.id, t('common.note'))),
    ...store.albumsSorted().map((x) => ({ ...nav(x.title, 'image', '/album/' + x.id, t('photos.album')), extra: [x.notes, ...(x.tags || [])].join(' ') })),
    ...store.openTodos().map((x) => ({ kind: t('common.todo'), label: x.title, icon: 'todos', run: () => editTodo(x.id) })),
  ];
}

export function Palette() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef(null);
  const listRef = useRef(null);
  const items = useMemo(buildItems, []);
  const results = items.filter((i) => matches(q, i.label, i.kind, i.extra)).slice(0, 60);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const run = (item) => { setPalette(false); item?.run(); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(sel + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(sel - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); setPalette(false); }
  };

  return html`<div class="overlay overlay-top" onMouseDown=${(e) => e.target === e.currentTarget && setPalette(false)}>
    <div class="palette" role="dialog" aria-label=${t('palette.title')}>
      <div class="palette-input"><${Icon} name="search" size=${16} />
        <input ref=${input} value=${q} onInput=${(e) => setQ(e.target.value)} onKeyDown=${onKey} placeholder=${t('palette.placeholder')} aria-label=${t('palette.title')} />
      </div>
      <div class="palette-list" ref=${listRef} role="listbox">
        ${results.map((r, i) => html`<div role="option" aria-selected=${i === sel} class=${cx('palette-item', i === sel && 'active')}
            onMouseMove=${() => i !== sel && setSel(i)} onClick=${() => run(r)}>
          <span style=${r.color ? `color:${r.color}` : ''}><${Icon} name=${r.icon} size=${16} /></span>
          <span class="palette-label">${r.label}</span>
          <span class="palette-kind">${r.kind}</span>
        </div>`)}
        ${results.length === 0 && html`<div class="palette-empty">${t('palette.noResults')}</div>`}
      </div>
    </div>
  </div>`;
}
