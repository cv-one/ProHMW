// Hash-based routing: #/company/<id>, #/todos, ... Works on GitHub Pages
// without any server configuration, and the Android back button just works.
import { emitter } from './emitter.js';

export const routeChanged = emitter();

export function currentRoute() {
  const raw = (globalThis.location?.hash || '').replace(/^#\/?/, '');
  const [view, id] = raw.split('/');
  return { view: view || 'home', id: id ? decodeURIComponent(id) : null, path: '/' + raw };
}

export function go(path) {
  if (('#' + path) !== location.hash) location.hash = '#' + path;
}

export const back = () => (history.length > 1 ? history.back() : go('/home'));

/** Views that are "details" (show a back button on mobile). */
export const DETAIL_VIEWS = new Set(['trade', 'company', 'note', 'album']);

/** Which activity-bar icon a view belongs to. */
export const ACTIVITY_OF = {
  home: 'home', explorer: 'explorer', trade: 'explorer', company: 'explorer',
  waiting: 'waiting', todos: 'todos', calendar: 'calendar', contacts: 'contacts', docs: 'docs', photos: 'photos', album: 'photos', general: 'general', links: 'links',
  notes: 'notes', note: 'notes', settings: 'settings', more: 'more',
};

globalThis.addEventListener?.('hashchange', () => routeChanged.emit());
