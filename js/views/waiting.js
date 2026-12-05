// "Waiting for reply": every open request across all companies, so nothing
// gets forgotten. Close it when the answer comes, or log a follow-up.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, relDays, fmtDate } from '../i18n.js';
import * as store from '../store.js';
import { entryType } from '../model.js';
import { toast } from '../ui.js';
import { daysFromToday, telHref, mailtoHref, cx } from '../utils.js';
import { ViewHeader, Section, Empty, Btn, TradeChip, Segmented } from '../components/common.js';
import { editEntry } from '../components/forms.js';

export function WaitingRow({ e, showCompany = true }) {
  const c = store.get('companies', e.companyId);
  const ty = entryType(e.type);
  const overdue = store.isOverdue(e);
  const since = daysFromToday(e.date);
  const tradeId = store.entryTradeId(e);
  return html`<div class=${cx('waiting-row', overdue && 'overdue')}>
    <span class="entry-icon sm"><${Icon} name=${ty.icon} size=${14} /></span>
    <div class="waiting-main">
      <div class="waiting-title">
        ${showCompany && html`<a href=${'#/company/' + c.id} class="strong">${c.name}</a>`}
        <span class="muted">${e.title || t('entry.' + e.type)}</span>
        ${showCompany && tradeId && html`<${TradeChip} id=${tradeId} />`}
      </div>
      <div class="waiting-meta">
        <span title=${fmtDate(e.date)}>${t('waiting.since', { d: since === 0 ? t('rel.today') : relDays(e.date) })}</span>
        ${e.expectedBy && html`<span class=${cx(overdue && 'danger')}>
          ${overdue && html`<${Icon} name="alert" size=${12} /> `}${t('waiting.expected', { d: relDays(e.expectedBy) })}</span>`}
      </div>
    </div>
    <div class="waiting-actions">
      ${c.phones?.[0] && html`<${Btn} small kind="ghost" icon="phone" href=${telHref(c.phones[0])} title=${t('common.call') + ' ' + c.phones[0]} />`}
      ${c.emails?.[0] && html`<${Btn} small kind="ghost" icon="mail" href=${mailtoHref(c.emails[0], e.title || '')} title=${c.emails[0]} />`}
      <${Btn} small kind="ghost" icon="repeat" title=${t('waiting.followUp')} onClick=${() => { store.followUp(e.id); toast(t('waiting.followedUp')); }} />
      <${Btn} small kind="ghost" icon="plus" title=${t('waiting.logReply')} onClick=${() => editEntry(c.id, null, { type: 'call', closeOthers: true, tradeId })} />
      <${Btn} small kind="secondary" icon="check" label=${t('waiting.close')} onClick=${() => { store.closeWaiting(e.id); toast(t('waiting.closed')); }} />
    </div>
  </div>`;
}

export function WaitingView() {
  const [filter, setFilter] = useState('all');
  const all = store.openWaiting();
  const overdueN = all.filter(store.isOverdue).length;
  const trades = store.tradesSorted().filter((tr) => all.some((e) => store.entryTradeId(e) === tr.id));
  const shown = all.filter((e) => filter === 'all' || (filter === 'overdue' ? store.isOverdue(e) : store.entryTradeId(e) === filter));
  const closed = store.recentlyClosed();

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.waiting')} icon="clock" subtitle=${t('waiting.subtitle', { n: all.length, o: overdueN })} />
    <div class="toolbar">
      <${Segmented} small value=${filter} onChange=${setFilter} options=${[
        { value: 'all', label: t('common.all'), count: all.length },
        { value: 'overdue', label: t('waiting.overdue'), count: overdueN },
        ...trades.map((tr) => ({ value: tr.id, label: tr.name })),
      ]} />
    </div>
    ${shown.length === 0
      ? html`<${Empty} icon="check" text=${all.length ? t('waiting.noneFilter') : t('waiting.none')} />`
      : html`<div class="list">${shown.map((e) => html`<${WaitingRow} key=${e.id} e=${e} />`)}</div>`}
    ${closed.length > 0 && html`<${Section} title=${t('waiting.recentlyClosed')} class="muted-section">
      <div class="list">${closed.map((e) => {
        const c = store.get('companies', e.companyId);
        return html`<div class="waiting-row closed">
          <span class="entry-icon sm"><${Icon} name="check" size=${14} /></span>
          <div class="waiting-main"><div class="waiting-title"><a href=${'#/company/' + c.id}>${c.name}</a> <span class="muted">${e.title || t('entry.' + e.type)}</span></div>
            <div class="waiting-meta">${t('waiting.closedOn', { d: fmtDate(e.closedAt) })}</div></div>
          <div class="waiting-actions"><${Btn} small kind="ghost" icon="refresh" label=${t('waiting.reopen')} onClick=${() => store.reopenWaiting(e.id)} /></div>
        </div>`;
      })}</div>
    <//>`}
  </div>`;
}
