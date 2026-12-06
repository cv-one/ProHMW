// The VS Code-style frame: activity bar, explorer side bar, editor tabs,
// status bar, mobile bottom navigation, dialogs, toasts, update banner.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, lang, setLang, fmtClock } from '../i18n.js';
import { sync, syncNow, isConnected } from '../sync.js';
import * as store from '../store.js';
import { getPrefs, setPrefs, resolvedTheme } from '../prefs.js';
import { go, currentRoute, ACTIVITY_OF } from '../router.js';
import { ui, setPalette, setUpdate, closeModal, requestCloseModal, markModalDirty, answerDiscard } from '../ui.js';
import { cx, isMobile } from '../utils.js';
import { editTrade, editCompany } from './forms.js';
import { Btn } from './common.js';

/** Label + icon for a route path, used by tabs and the palette. null = not a tab. */
export function routeInfo(path) {
  const [view, id] = path.replace(/^\//, '').split('/');
  switch (view || 'home') {
    case 'home': return { label: t('nav.home'), icon: 'home' };
    case 'trade': { const x = store.get('trades', id); return x && { label: x.name, icon: x.icon, color: x.color }; }
    case 'company': { const x = store.get('companies', id); return x && { label: x.name, icon: 'building' }; }
    case 'note': { const x = store.get('notes', id); return x && { label: x.title || t('notes.untitled'), icon: 'note' }; }
    case 'waiting': return { label: t('nav.waiting'), icon: 'clock' };
    case 'todos': return { label: t('nav.todos'), icon: 'todos' };
    case 'calendar': return { label: t('nav.calendar'), icon: 'calendar' };
    case 'contacts': return { label: t('nav.contacts'), icon: 'contacts' };
    case 'docs': return { label: t('nav.docs'), icon: 'docs' };
    case 'photos': return { label: t('nav.photos'), icon: 'image' };
    case 'album': { const x = store.get('albums', id); return x && { label: x.title, icon: 'image' }; }
    case 'general': return { label: t('nav.general'), icon: 'key' };
    case 'links': return { label: t('nav.links'), icon: 'link' };
    case 'notes': return { label: t('nav.notes'), icon: 'notes' };
    case 'settings': return { label: t('nav.settings'), icon: 'settings' };
    default: return null;
  }
}

const ACTIVITIES = [
  { id: 'home', icon: 'home', path: '/home' },
  { id: 'explorer', icon: 'explorer' },
  { id: 'waiting', icon: 'clock', path: '/waiting' },
  { id: 'todos', icon: 'todos', path: '/todos' },
  { id: 'calendar', icon: 'calendar', path: '/calendar' },
  { id: 'general', icon: 'key', path: '/general' },
  { id: 'contacts', icon: 'contacts', path: '/contacts' },
  { id: 'docs', icon: 'docs', path: '/docs' },
  { id: 'photos', icon: 'image', path: '/photos' },
  { id: 'links', icon: 'link', path: '/links' },
  { id: 'notes', icon: 'notes', path: '/notes' },
];

function badgeFor(id) {
  if (id === 'waiting') return store.openWaiting().length;
  if (id === 'todos') return store.openTodos().length;
  return 0;
}

export function ActivityBar({ route }) {
  const active = ACTIVITY_OF[route.view];
  const sidebar = getPrefs().sidebar;
  const item = (a) => {
    const n = badgeFor(a.id);
    const isActive = a.id === 'explorer' ? sidebar : active === a.id;
    const onClick = a.path ? () => go(a.path) : () => setPrefs({ sidebar: !sidebar });
    return html`<button class=${cx('activity-item', isActive && 'active')} onClick=${onClick} title=${t('nav.' + a.id)} aria-label=${t('nav.' + a.id)}>
      <${Icon} name=${a.icon} size=${24} />${n > 0 && html`<span class="activity-badge">${n > 99 ? '99+' : n}</span>`}
    </button>`;
  };
  return html`<nav class="activity-bar">
    <div class="activity-top">${ACTIVITIES.map(item)}</div>
    <div class="activity-bottom">
      <button class="activity-item" onClick=${() => setPalette(true)} title=${t('palette.title') + ' (⌘K)'}><${Icon} name="search" size=${22} /></button>
      <button class=${cx('activity-item', active === 'settings' && 'active')} onClick=${() => go('/settings')} title=${t('nav.settings')}><${Icon} name="settings" size=${22} /></button>
    </div>
  </nav>`;
}

function SidebarSection({ id, title, actions, children }) {
  const collapsed = !!getPrefs().sections[id];
  const toggle = () => setPrefs((p) => ({ sections: { ...p.sections, [id]: !collapsed } }));
  return html`<div class=${cx('side-section', collapsed && 'collapsed')}>
    <div class="side-section-head" onClick=${toggle} role="button" tabindex="0" onKeyDown=${(e) => e.key === 'Enter' && toggle()}>
      <${Icon} name=${collapsed ? 'chevR' : 'chevD'} size=${14} /><span class="side-section-title">${title}</span>
      <span class="side-section-actions" onClick=${(e) => e.stopPropagation()}>${actions}</span>
    </div>
    ${!collapsed && html`<div class="side-section-body">${children}</div>`}
  </div>`;
}

function CompanyNode({ c, route, depth }) {
  const waiting = store.waitingOfCompany(c.id);
  const overdue = waiting.some(store.isOverdue);
  return html`<a class=${cx('tree-row', route.view === 'company' && route.id === c.id && 'active')} style=${`--depth:${depth}`} href=${'#/company/' + c.id}>
    <span class="tree-twisty"></span>
    <span class=${`status-dot cst-${c.status || 'new'}`} title=${t('cstatus.' + (c.status || 'new'))}></span>
    <span class="tree-label">${c.name}</span>
    ${waiting.length > 0 && html`<span class=${cx('tree-badge', overdue && 'danger')} title=${t('nav.waiting')}><${Icon} name="clock" size=${12} />${waiting.length}</span>`}
  </a>`;
}

export function Explorer({ route }) {
  const prefs = getPrefs();
  const s = store.getState().settings;
  const toggle = (id, e) => { e.preventDefault(); e.stopPropagation(); setPrefs((p) => ({ expanded: { ...p.expanded, [id]: !isOpen(id) } })); };
  const isOpen = (id) => prefs.expanded[id] !== false; // default expanded
  const unassigned = store.unassignedCompanies();
  const notes = store.list('notes').sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt > a.updatedAt ? 1 : -1)).slice(0, 12);

  return html`<div class="explorer">
    <${SidebarSection} id="project" title=${store.projectTitle()}
      actions=${html`<button class="icon-btn" title=${t('trade.new')} onClick=${() => editTrade(null)}><${Icon} name="plus" size=${14} /></button>
                     <button class="icon-btn" title=${t('explorer.collapse')} onClick=${() => setPrefs({ expanded: Object.fromEntries(store.list('trades').map((x) => [x.id, false])) })}><${Icon} name="chevR" size=${14} /></button>`}>
      <a class=${cx('tree-row', route.view === 'home' && 'active')} style="--depth:0" href="#/home"><span class="tree-twisty"></span><${Icon} name="home" size=${16} /><span class="tree-label">${t('nav.home')}</span></a>
      ${store.tradesSorted().map((tr) => {
        const companies = store.companiesOfTrade(tr.id);
        const open = isOpen(tr.id);
        const waitingN = companies.reduce((n, c) => n + store.waitingOfCompany(c.id).length, 0);
        return html`<div class="tree-group">
          <a class=${cx('tree-row', route.view === 'trade' && route.id === tr.id && 'active')} style="--depth:0" href=${'#/trade/' + tr.id}>
            <span class="tree-twisty" onClick=${(e) => toggle(tr.id, e)}><${Icon} name=${open ? 'chevD' : 'chevR'} size=${14} /></span>
            <span style=${`color:${tr.color}`}><${Icon} name=${tr.icon} size=${16} /></span>
            <span class="tree-label">${tr.name}</span>
            ${waitingN > 0 && html`<span class="tree-badge"><${Icon} name="clock" size=${12} />${waitingN}</span>`}
            <span class="tree-count">${companies.length || ''}</span>
          </a>
          ${open && companies.map((c) => html`<${CompanyNode} c=${c} route=${route} depth=${1} />`)}
          ${open && html`<button class="tree-row tree-add" style="--depth:1" onClick=${() => editCompany(null, { tradeIds: [tr.id] })}>
            <span class="tree-twisty"></span><${Icon} name="plus" size=${14} /><span class="tree-label">${t('company.add')}</span></button>`}
        </div>`;
      })}
      ${unassigned.length > 0 && html`<div class="tree-group">
        <div class="tree-row muted" style="--depth:0"><span class="tree-twisty"></span><${Icon} name="box" size=${16} /><span class="tree-label">${t('explorer.unassigned')}</span></div>
        ${unassigned.map((c) => html`<${CompanyNode} c=${c} route=${route} depth=${1} />`)}
      </div>`}
    <//>
    <${SidebarSection} id="notes" title=${t('nav.notes')}
      actions=${html`<button class="icon-btn" title=${t('notes.new')} onClick=${() => { const n = store.create('notes', { title: '', body: '', tradeId: null, pinned: false }); go('/note/' + n.id); }}><${Icon} name="plus" size=${14} /></button>`}>
      ${notes.length === 0 && html`<div class="tree-row muted" style="--depth:0"><span class="tree-twisty"></span><span class="tree-label">${t('notes.empty')}</span></div>`}
      ${notes.map((n) => html`<a class=${cx('tree-row', route.view === 'note' && route.id === n.id && 'active')} style="--depth:0" href=${'#/note/' + n.id}>
        <span class="tree-twisty"></span><${Icon} name=${n.pinned ? 'pin' : 'note'} size=${15} /><span class="tree-label">${n.title || t('notes.untitled')}</span></a>`)}
    <//>
  </div>`;
}

export function Sidebar({ route }) {
  return html`<aside class="sidebar">
    <div class="sidebar-title"><span>${t('nav.explorer')}</span>
      <button class="icon-btn" title=${t('explorer.hide') + ' (⌘B)'} onClick=${() => setPrefs({ sidebar: false })}><${Icon} name="sidebar" size=${16} /></button>
    </div>
    <${Explorer} route=${route} />
  </aside>`;
}

export function Tabs({ route }) {
  const prefs = getPrefs();
  const tabs = prefs.tabs.map((p) => ({ path: p, info: routeInfo(p) })).filter((x) => x.info);
  const close = (path, e) => {
    e?.preventDefault(); e?.stopPropagation();
    const idx = prefs.tabs.indexOf(path);
    const rest = prefs.tabs.filter((p) => p !== path);
    setPrefs({ tabs: rest });
    if (path === route.path) go(rest[Math.min(idx, rest.length - 1)] || '/home');
  };
  const others = tabs.some((x) => x.path !== route.path);
  return html`<div class="tabs-bar">
    <div class="tabs" role="tablist">
      ${tabs.map(({ path, info }) => html`<a role="tab" class=${cx('tab', path === route.path && 'active')} href=${'#' + path}
          onAuxClick=${(e) => e.button === 1 && close(path, e)} title=${info.label}>
        <span class="tab-icon" style=${info.color ? `color:${info.color}` : ''}><${Icon} name=${info.icon} size=${15} /></span>
        <span class="tab-label">${info.label}</span>
        <button class="tab-close" onClick=${(e) => close(path, e)} aria-label=${t('common.close')}><${Icon} name="x" size=${14} /></button>
      </a>`)}
    </div>
    ${others && html`<button type="button" class="icon-btn tabs-action" onClick=${(e) => (e.altKey ? closeAllTabs() : closeOtherTabs())}
      title=${t('tabs.closeOthersHint')} aria-label=${t('tabs.closeOthers')}><${Icon} name="closeTabs" size=${16} /></button>`}
  </div>`;
}

/** Closes every tab except the one on screen. */
export function closeOtherTabs() {
  const path = currentRoute().path;
  setPrefs({ tabs: getPrefs().tabs.filter((p) => p === path) });
}

/** Closes every tab; the overview stays open. */
export function closeAllTabs() {
  setPrefs({ tabs: [] });
  if (currentRoute().path === '/home') trackTab(currentRoute()); else go('/home');
}

/** Remember the current route as an open tab (desktop only). */
export function trackTab(route) {
  if (!routeInfo(route.path)) return;
  const tabs = getPrefs().tabs.filter((p) => routeInfo(p));
  if (tabs.includes(route.path)) { if (tabs.length !== getPrefs().tabs.length) setPrefs({ tabs }); return; }
  const next = [...tabs, route.path];
  while (next.length > 12) next.splice(next[0] === route.path ? 1 : 0, 1);
  setPrefs({ tabs: next });
}

export function StatusBar() {
  const waiting = store.openWaiting();
  const overdue = waiting.filter(store.isOverdue).length;
  const todos = store.openTodos().length;
  const status = store.saveStatus.value;
  const theme = resolvedTheme();
  return html`<footer class="status-bar">
    <div class="status-left">
      <${SyncStatusItem} />
      <span class="status-item" title=${t('status.' + status)}><${Icon} name=${status === 'error' ? 'alert' : 'check'} size=${13} /> ${t('status.' + status)}</span>
      <a class=${cx('status-item', overdue && 'warn')} href="#/waiting"><${Icon} name="clock" size=${13} /> ${waiting.length}${overdue ? ` (${overdue} ${t('waiting.overdueShort')})` : ''}</a>
      <a class="status-item" href="#/todos"><${Icon} name="todos" size=${13} /> ${todos}</a>
    </div>
    <div class="status-right">
      ${ui.update && html`<button class="status-item status-update" onClick=${applyUpdate}><${Icon} name="refresh" size=${13} /> ${t('update.short')}</button>`}
      <button class="status-item" onClick=${() => setLang(lang() === 'de' ? 'en' : 'de')} title=${t('settings.language')}>${lang().toUpperCase()}</button>
      <button class="status-item" onClick=${() => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })} title=${t('settings.theme')}><${Icon} name=${theme === 'dark' ? 'moon' : 'sun'} size=${13} /></button>
      <a class="status-item" href="#/settings">v${self.HMW_VERSION}</a>
    </div>
  </footer>`;
}

/** Status bar item: sync state; click = sync now (or open settings when not connected). */
function SyncStatusItem() {
  const st = sync.state;
  const label = {
    off: t('status.local'), syncing: t('sync.syncing'), offline: t('sync.offline'), error: t('sync.error'),
    idle: sync.lastSync ? t('sync.syncedAt', { t: fmtClock(sync.lastSync) }) : t('sync.connected'),
  }[st];
  const icon = { off: 'device', syncing: 'refresh', offline: 'cloud', error: 'alert', idle: 'cloud' }[st];
  const title = st === 'off' ? t('sync.notConnectedHint') : st === 'error' ? sync.error : t('sync.clickToSync');
  return html`<button class=${cx('status-item status-remote', st === 'error' && 'status-error', st === 'syncing' && 'spin')} title=${title}
      onClick=${() => (isConnected() && st !== 'error' ? syncNow() : go('/settings'))}>
    <${Icon} name=${icon} size=${13} /> ${label}
  </button>`;
}

export function MobileNav({ route }) {
  const active = ACTIVITY_OF[route.view];
  const items = [
    { id: 'home', icon: 'home', path: '/home' },
    { id: 'explorer', icon: 'explorer', path: '/explorer', label: t('nav.trades') },
    { id: 'waiting', icon: 'clock', path: '/waiting' },
    { id: 'todos', icon: 'todos', path: '/todos' },
    { id: 'more', icon: 'more', path: '/more' },
  ];
  const moreActive = ['calendar', 'general', 'contacts', 'docs', 'photos', 'links', 'notes', 'settings', 'more'].includes(active);
  return html`<nav class="mobile-nav">
    ${items.map((it) => {
      const n = it.id === 'more' && sync.state === 'error' ? '!' : badgeFor(it.id);
      const on = it.id === 'more' ? moreActive : active === it.id;
      return html`<a class=${cx('mobile-nav-item', on && 'active')} href=${'#' + it.path}>
        <span class="mobile-nav-icon"><${Icon} name=${it.icon} size=${22} />${n > 0 && html`<span class="activity-badge">${n}</span>`}</span>
        <span>${it.label || t('nav.' + it.id)}</span>
      </a>`;
    })}
  </nav>`;
}

export function ModalHost() {
  const m = ui.modal;
  useEffect(() => {
    if (!m) return;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (ui.discard) answerDiscard(false); else requestCloseModal();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [m]);
  if (!m) return null;
  return html`<div class="overlay" onMouseDown=${(e) => e.target === e.currentTarget && requestCloseModal()}
      onInput=${markModalDirty} onChange=${markModalDirty}>
    ${m.render(m.close)}
    ${ui.discard && html`<div class="overlay discard-overlay" onMouseDown=${(e) => e.target === e.currentTarget && answerDiscard(false)}>
      <div class="dialog dialog-sm" role="alertdialog" aria-modal="true" aria-label=${t('modal.discardTitle')}>
        <div class="dialog-body">
          <p><strong>${t('modal.discardTitle')}</strong></p>
          <p class="muted">${t('modal.discardText')}</p>
        </div>
        <div class="dialog-foot">
          <${Btn} kind="danger-ghost" icon="trash" label=${t('modal.discard')} onClick=${() => answerDiscard(true)} />
          <span class="spacer"></span>
          <${Btn} kind="primary" label=${t('modal.keepEditing')} onClick=${() => answerDiscard(false)} />
        </div>
      </div>
    </div>`}
  </div>`;
}

export function Toasts() {
  return html`<div class="toasts" aria-live="polite">${ui.toasts.map((x) => html`<div class="toast" key=${x.id}>${x.text}</div>`)}</div>`;
}

/* ---------------- updates ---------------- */

export function applyUpdate() {
  const w = ui.update?.worker;
  if (w) w.postMessage('skipWaiting');
  else location.reload();
}

export function UpdateBanner() {
  const [hidden, setHidden] = useState(false);
  const u = ui.update;
  if (!u || hidden) return null;
  const rel = (u.releases || [])[0];
  const notes = rel ? rel[lang()] || rel.en || [] : [];
  return html`<div class="update-banner" role="status">
    <div class="update-head"><${Icon} name="refresh" size=${16} /><strong>${t('update.title', { v: rel?.version || '' })}</strong></div>
    ${notes.length > 0 && html`<ul>${notes.map((n) => html`<li>${n}</li>`)}</ul>`}
    <div class="update-actions">
      <button class="btn btn-ghost btn-sm" onClick=${() => setHidden(true)}>${t('update.later')}</button>
      <button class="btn btn-primary btn-sm" onClick=${applyUpdate}>${t('update.reload')}</button>
    </div>
  </div>`;
}

export { setUpdate, isMobile };
