// App entry: loads data, renders the shell, wires shortcuts and updates.
import { html, render, useReducer, useEffect, useRef, Component } from './vendor/preact-htm.js';
import * as store from './store.js';
import { prefsChanged, getPrefs, setPrefs, applyTheme } from './prefs.js';
import { routeChanged, currentRoute, go } from './router.js';
import { uiChanged, ui, setPalette, setUpdate, closeModal } from './ui.js';
import { t } from './i18n.js';
import * as sync from './sync.js';
import { toast } from './ui.js';
import { confirmDialog } from './components/common.js';
import { DEFAULT_TRADES } from './model.js';
import { cx, isMobile } from './utils.js';
import { ActivityBar, Sidebar, Tabs, StatusBar, MobileNav, ModalHost, Toasts, UpdateBanner, trackTab } from './components/layout.js';
import { Palette } from './components/palette.js';
import { HomeView } from './views/home.js';
import { TradeView } from './views/trade.js';
import { CompanyView } from './views/company.js';
import { WaitingView } from './views/waiting.js';
import { TodosView } from './views/todos.js';
import { CalendarView } from './views/calendar.js';
import { ContactsView } from './views/contacts.js';
import { DocsView } from './views/docs.js';
import { GeneralView } from './views/general.js';
import { LinksView } from './views/links.js';
import { NotesView, NoteView } from './views/notes.js';
import { SettingsView } from './views/settings.js';
import { ExplorerPage, MoreView } from './views/more.js';

function View({ route }) {
  switch (route.view) {
    case 'trade': return html`<${TradeView} id=${route.id} />`;
    case 'company': return html`<${CompanyView} id=${route.id} />`;
    case 'waiting': return html`<${WaitingView} />`;
    case 'todos': return html`<${TodosView} />`;
    case 'calendar': return html`<${CalendarView} />`;
    case 'contacts': return html`<${ContactsView} />`;
    case 'docs': return html`<${DocsView} />`;
    case 'general': return html`<${GeneralView} />`;
    case 'links': return html`<${LinksView} />`;
    case 'notes': return html`<${NotesView} />`;
    case 'note': return html`<${NoteView} id=${route.id} />`;
    case 'settings': return html`<${SettingsView} />`;
    case 'explorer': return html`<${ExplorerPage} route=${route} />`;
    case 'more': return html`<${MoreView} />`;
    default: return html`<${HomeView} />`;
  }
}

/** Keeps one broken view from taking down the whole app. */
class ErrorBoundary extends Component {
  componentDidCatch(error) { console.error(error); this.setState({ error }); }
  render({ children }, { error }) {
    if (!error) return children;
    return html`<div class="view"><div class="empty">
      <p><strong>${t('error.title')}</strong></p><pre class="error-text">${String(error?.message || error)}</pre>
      <button class="btn btn-primary" onClick=${() => { this.setState({ error: null }); go('/home'); }}>${t('error.home')}</button>
    </div></div>`;
  }
}

function App() {
  const [, force] = useReducer((x) => x + 1, 0);
  const body = useRef(null);
  useEffect(() => {
    const offs = [store.changed.on(force), prefsChanged.on(force), routeChanged.on(force), uiChanged.on(force), sync.syncChanged.on(force)];
    const mq = matchMedia('(max-width: 760px)');
    mq.addEventListener('change', force);
    return () => { offs.forEach((off) => off()); mq.removeEventListener('change', force); };
  }, []);

  const route = currentRoute();
  const mobile = isMobile();
  const prefs = getPrefs();

  useEffect(() => {
    if (!mobile) trackTab(route);
    if (body.current) body.current.scrollTop = 0;
    if (ui.modal && ui.modal.path !== currentRoute().path) closeModal(); // navigated away from the dialog's page
  }, [route.path]);

  return html`<div class=${cx('app', mobile ? 'is-mobile' : 'is-desktop', !mobile && !prefs.sidebar && 'no-sidebar')}>
    ${!mobile && html`<${ActivityBar} route=${route} />`}
    ${!mobile && prefs.sidebar && html`<${Sidebar} route=${route} />`}
    <main class="editor">
      ${!mobile && html`<${Tabs} route=${route} />`}
      <div class="editor-body" ref=${body}>
        <${ErrorBoundary} key=${route.path}><${View} route=${route} /><//>
      </div>
    </main>
    ${!mobile && html`<${StatusBar} />`}
    ${mobile && html`<${MobileNav} route=${route} />`}
    ${ui.palette && html`<${Palette} />`}
    <${ModalHost} />
    <${UpdateBanner} />
    <${Toasts} />
  </div>`;
}

/* ---------------- keyboard shortcuts ---------------- */

addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && (k === 'k' || k === 'p')) { e.preventDefault(); setPalette(!ui.palette); }
  else if (mod && k === 'b') { e.preventDefault(); setPrefs({ sidebar: !getPrefs().sidebar }); }
  else if (k === '/' && !ui.modal && !ui.palette && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); setPalette(true); }
});

/* ---------------- service worker: offline + updates ---------------- */

function askReleases(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => resolve(ev.data);
    worker.postMessage('releases', [ch.port2]);
    setTimeout(() => resolve(null), 3000);
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    const offer = async (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return; // first install: nothing to update
      setUpdate({ worker, releases: await askReleases(worker) });
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // Check for a new version on start, when the app comes back to the foreground, when its
    // window gets focus (a desktop app window usually stays "visible" while you use other
    // apps), when the connection returns, and every 10 minutes – at most once a minute.
    let lastCheck = Date.now();
    const check = () => {
      if (document.hidden || Date.now() - lastCheck < 60 * 1000) return;
      lastCheck = Date.now();
      reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    addEventListener('focus', check);
    addEventListener('online', check);
    setInterval(check, 10 * 60 * 1000);
  }).catch((err) => console.warn('SW registration failed', err));

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    store.flush();
    location.reload();
  });
}

/* ---------------- invite link: #/connect?u=<script url>&k=<key> ---------------- */

export async function handleInvite() {
  const inv = sync.parseInvite(location.hash);
  if (!inv) return;
  history.replaceState(null, '', '#/home'); // don't keep the key in the address bar
  routeChanged.emit();
  const cur = sync.config();
  if (cur && cur.url === inv.url && cur.key === inv.key) { toast(t('sync.alreadyConnected')); return; }
  if (!(await confirmDialog(t('sync.inviteConfirm'), { danger: false, ok: t('sync.connect') }))) return;
  toast(t('sync.connecting'));
  try { await sync.connect(inv.url, inv.key); toast(t('sync.connected')); }
  catch (e) { toast(sync.errorText(e)); }
}

/* ---------------- start ---------------- */

async function start() {
  applyTheme();
  await store.load();
  if (store.isFresh()) {
    DEFAULT_TRADES.forEach((d, i) => store.create('trades', { key: d.key, name: t('trade.d.' + d.key), icon: d.icon, color: d.color, status: 'planning', budget: null, notes: '', order: i }));
  } else store.addNewDefaultTrades(DEFAULT_TRADES, (key) => t('trade.d.' + key));
  if (!location.hash) history.replaceState(null, '', '#/home');
  render(html`<${App} />`, document.getElementById('app'));
  sync.init().catch((e) => console.warn('sync init', e));
  handleInvite();
  addEventListener('hashchange', handleInvite);

  // Save immediately when the app is hidden or closed (important on phones).
  document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
  addEventListener('pagehide', () => store.flush());
  navigator.storage?.persist?.().catch(() => {});
  registerServiceWorker();
}

start().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = '<div class="boot">Project HMW could not start: ' + String(e.message || e).replace(/</g, '&lt;') + '</div>';
});
