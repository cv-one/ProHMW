// Per-device preferences (language, theme, layout). These are NOT synced:
// your phone and your Mac can each have their own language and theme.
import { emitter } from './emitter.js';

const KEY = 'hmw.prefs';
const defaults = {
  lang: null,          // 'en' | 'de' (null = from browser)
  theme: 'system',     // 'system' | 'dark' | 'light'
  accent: 'bronze',    // highlight colour, see ACCENTS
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
  photosMode: 'albums', // photos page: 'albums' (folders) | 'photos' (all photos)
  photoCache: 'wifi',   // photos kept on this device: 'all' | 'wifi' (all on Wi-Fi, else previews) | 'thumbs'
  calView: 'month',    // calendar page: 'month' | 'list'
  calHide: ['log'],    // calendar page: hidden kinds/sources (todo, appointment, deadline, log, internal, synced, other)
};

let prefs = { ...defaults };
try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
if (!prefs.lang) prefs.lang = (globalThis.navigator?.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';

/** Highlight colours from the room colour concept (CSS: [data-accent]). Swatch = how it looks in the dark theme. */
export const ACCENTS = ['bronze', 'sage', 'slate', 'rose'];
export const ACCENT_SWATCH = { bronze: '#8a5a2b', sage: '#5d6b4c', slate: '#4d6770', rose: '#8a5d50' };

/** Which photos this device keeps (see `photoCache`). */
export const PHOTO_CACHE_MODES = ['all', 'wifi', 'thumbs'];
export const photoCacheMode = () => (PHOTO_CACHE_MODES.includes(prefs.photoCache) ? prefs.photoCache : 'wifi');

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
  document.documentElement.dataset.accent = ACCENTS.includes(prefs.accent) ? prefs.accent : 'bronze';
  document.documentElement.lang = prefs.lang;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'light' ? '#f0ebe2' : '#181818';
}

globalThis.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (prefs.theme === 'system') { applyTheme(); prefsChanged.emit(); }
});
