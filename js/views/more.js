// Mobile-only pages: the explorer as a full page, and the "More" menu.
import { html } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtClock } from '../i18n.js';
import * as store from '../store.js';
import { setPalette } from '../ui.js';
import { sync, syncNow, isConnected } from '../sync.js';
import { ViewHeader, Btn } from '../components/common.js';
import { Explorer } from '../components/layout.js';
import { editTrade } from '../components/forms.js';

export function ExplorerPage({ route }) {
  return html`<div class="view view-flush">
    <${ViewHeader} title=${t('nav.trades')} icon="explorer" actions=${html`<${Btn} icon="plus" title=${t('trade.new')} onClick=${() => editTrade(null)} />`} />
    <${Explorer} route=${route} />
  </div>`;
}

export function MoreView() {
  const items = [
    { path: '/calendar', icon: 'calendar', label: t('nav.calendar') },
    { path: '/general', icon: 'key', label: t('nav.general'), n: store.generalContacts().length },
    { path: '/contacts', icon: 'contacts', label: t('nav.contacts'), n: store.list('contacts').length + store.list('companies').length },
    { path: '/docs', icon: 'docs', label: t('nav.docs'), n: store.list('documents').length },
    { path: '/photos', icon: 'image', label: t('nav.photos'), n: store.list('albums').length },
    { path: '/links', icon: 'link', label: t('nav.links'), n: store.list('links').length },
    { path: '/notes', icon: 'notes', label: t('nav.notes'), n: store.list('notes').length },
    { path: '/settings', icon: 'settings', label: t('nav.settings') },
  ];
  return html`<div class="view">
    <${ViewHeader} title=${t('nav.more')} icon="more" actions=${html`<${Btn} icon="search" title=${t('palette.title')} onClick=${() => setPalette(true)} />`} />
    <button class="row sync-row card" onClick=${() => (isConnected() ? syncNow() : (location.hash = '#/settings'))}>
      <${Icon} name=${sync.state === 'error' ? 'alert' : isConnected() ? 'cloud' : 'device'} size=${20} />
      <span class="grow">${!isConnected() ? t('sync.notConnected') : sync.state === 'syncing' ? t('sync.syncing') : sync.state === 'error' ? t('sync.error') : sync.state === 'offline' ? t('sync.offline') : t('sync.syncedAt', { t: sync.lastSync ? fmtClock(sync.lastSync) : '–' })}</span>
      <${Icon} name=${isConnected() ? 'refresh' : 'chevR'} size=${16} />
    </button>
    <div class="list more-list">
      ${items.map((it) => html`<a class="row more-row" href=${'#' + it.path}>
        <${Icon} name=${it.icon} size=${20} /><span class="grow">${it.label}</span>
        ${it.n ? html`<span class="muted">${it.n}</span>` : null}<${Icon} name="chevR" size=${16} />
      </a>`)}
    </div>
  </div>`;
}
