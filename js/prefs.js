// Per-device preferences (language, theme, layout). These are NOT synced:
// your phone and your Mac can each have their own language and theme.
import { emitter } from './emitter.js';

const KEY = 'hmw.prefs';
const defaults = {
  lang: null,          // 'en' | 'de' (null = from browser)
  theme: 'system',     // 'system' | 'dark' | 'light'
  sidebar: true,
  tabs: [],            // open editor tabs (route paths)
  expanded: {},        // explorer tree: tradeId -> bool
  sections: {},        // explorer sections collapsed state
  todoFilter: 'open',
  docsGroup: 'none',   // documents page: 'none' | 'trade' | 'tag' | 'type' | 'month'
  docsSort: 'new',     // documents page: 'new' | 'old' | 'name'
  linksSort: 'name',   // links page: 'name' | 'new' | 'site'
  linksGroup: 'none',  // links page: 'none' | 'tag' | 'trade'
  updateCheck: 'auto', // look for app updates: 'auto' (start, every 30 min, on return after 15 min) | 'start'
  calView: 'month',    // calendar page: 'month' | 'list'
  calHide: ['log'],    // calendar page: hidden kinds/sources (todo, appointment, deadline, log, internal, synced, other)
};

let prefs = { ...defaults };
try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
if (!prefs.lang) prefs.lang = (globalThis.navigator?.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';

export const prefsChanged = emitter();
export const getPrefs = () => prefs;

export function setPrefs(patch) {
  prefs = { ...prefs, ...(typeof patch === 'function' ? patch(prefs) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  applyTheme();
  prefsChanged.emit();
}

export function resolvedTheme() {
  if (prefs.theme !== 'system') return prefs.theme;
  return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function applyTheme() {
  if (!globalThis.document) return;
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  document.documentElement.lang = prefs.lang;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'light' ? '#f8f8f8' : '#181818';
}

globalThis.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (prefs.theme === 'system') { applyTheme(); prefsChanged.emit(); }
});
