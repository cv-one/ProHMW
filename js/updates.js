// App updates: the service worker (sw.js) keeps the app working offline, and a
// new version is offered with a banner. How often this device looks for one is a
// per-device setting (prefs.updateCheck):
//   'auto'  – on start, every 30 minutes while open, and when you come back to the
//             app (window focus / foreground) if the last check is 15+ minutes old
//   'start' – only when the app starts
// "Check now" is in Settings → About and in the command palette (⌘K).
import * as store from './store.js';
import { ui, setUpdate, toast } from './ui.js';
import { getPrefs } from './prefs.js';
import { t } from './i18n.js';

export const UPDATE_MODES = ['auto', 'start'];
const EVERY = 30 * 60 * 1000;      // while the app is open
const ON_RETURN = 15 * 60 * 1000;  // when you come back to the app

let reg = null;
let lastCheck = 0;

export const updateMode = () => (getPrefs().updateCheck === 'start' ? 'start' : 'auto');

async function check() {
  if (!reg) return 'unsupported';
  lastCheck = Date.now();
  try { await reg.update(); } catch { return 'error'; }
  return reg.installing || reg.waiting ? 'found' : 'none';
}

function autoCheck(minGap) {
  if (updateMode() !== 'auto' || globalThis.document?.hidden || Date.now() - lastCheck < minGap) return;
  check();
}

/** Look for a new version now: 'found' | 'none' | 'error' | 'unsupported'. */
export const checkForUpdates = () => (ui.update ? Promise.resolve('found') : check());

/** The "check for updates" button: checks and says what came out. */
export async function checkForUpdatesNow() {
  const r = await checkForUpdates();
  if (r === 'found') toast(t('update.found'));
  else if (r === 'none') toast(t('update.none', { v: self.HMW_VERSION }));
  else toast(t('update.error'));
}

function askReleases(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => resolve(ev.data);
    worker.postMessage('releases', [ch.port2]);
    setTimeout(() => resolve(null), 3000);
  });
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // Registering (on every start) also makes the browser look for a new sw.js.
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    reg = r;
    lastCheck = Date.now();
    const offer = async (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return; // first install: nothing to update
      setUpdate({ worker, releases: await askReleases(worker) });
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // A desktop app window usually stays "visible" while you use other apps, so focus counts too.
    document.addEventListener('visibilitychange', () => autoCheck(ON_RETURN));
    addEventListener('focus', () => autoCheck(ON_RETURN));
    setInterval(() => autoCheck(EVERY - 60 * 1000), EVERY);
  }).catch((err) => console.warn('SW registration failed', err));

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    store.flush();
    location.reload();
  });
}
