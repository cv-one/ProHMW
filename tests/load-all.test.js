// Loads every module with stubbed browser globals. Catches syntax errors and
// broken imports/exports (e.g. importing a name that a module doesn't export).
const noop = () => {};
const fakeEl = () => ({ addEventListener: noop, removeEventListener: noop, appendChild: noop, querySelector: () => null, style: {}, dataset: {} });
globalThis.localStorage ??= { getItem: () => null, setItem: noop };
globalThis.navigator ??= { language: 'de-AT' };
globalThis.addEventListener ??= noop;
globalThis.removeEventListener ??= noop;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
globalThis.location ??= { hash: '#/home', protocol: 'https:' };
globalThis.history ??= { replaceState: noop, length: 1 };
globalThis.document ??= { ...fakeEl(), documentElement: fakeEl(), body: fakeEl(), getElementById: () => fakeEl(), createElement: fakeEl, hidden: false };
globalThis.self ??= globalThis;
const log = globalThis.console?.log ? (...a) => console.log(...a) : (...a) => print(...a);

const modules = [
  'emitter', 'utils', 'db', 'prefs', 'model', 'store', 'i18n', 'router', 'ui', 'icons', 'sync', 'updates', 'photos',
  'components/common', 'components/tags', 'components/forms', 'components/layout', 'components/palette',
  'views/home', 'views/trade', 'views/company', 'views/waiting', 'views/todos', 'views/calendar',
  'views/contacts', 'views/docs', 'views/links', 'views/general', 'views/notes', 'views/settings', 'views/more', 'views/photos',
];
let bad = 0;
for (const m of modules) {
  try { await import(`../js/${m}.js`); }
  catch (e) { bad++; log(`✗ js/${m}.js: ${e && e.message || e}`); }
}
log(`${modules.length - bad}/${modules.length} modules load`);
if (bad) { if (globalThis.process) process.exit(1); else throw new Error(bad + ' module(s) failed to load'); }
