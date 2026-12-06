// One trade (e.g. Bathroom/WC): its companies, offer comparison, todos, notes, documents.
import { html } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtMoney, fmtDate, relDays } from '../i18n.js';
import * as store from '../store.js';
import { go } from '../router.js';
import { entryType } from '../model.js';
import { daysFromToday, cx } from '../utils.js';
import { ViewHeader, Section, Empty, Btn, StatusPill, ContactActions } from '../components/common.js';
import { editCompany, editTrade, editEntry } from '../components/forms.js';
import { TodoRow, QuickTodo } from './todos.js';
import { DocList, UploadButton } from './docs.js';
import { AlbumsSection } from './photos.js';

function CompanyCard({ c, tradeId }) {
  const last = store.entriesOfCompany(c.id)[0];
  const waiting = store.waitingOfCompany(c.id);
  const overdue = waiting.some(store.isOverdue);
  const offer = store.offersOfTrade(tradeId).find((e) => e.companyId === c.id && e.amount != null);
  return html`<div class="company-card" onClick=${() => go('/company/' + c.id)} role="link" tabindex="0" onKeyDown=${(e) => e.key === 'Enter' && go('/company/' + c.id)}>
    <div class="company-card-head">
      <span class="strong">${c.name}</span>
      <${StatusPill} status=${c.status} />
    </div>
    <div class="company-card-meta">
      ${last ? html`<span><${Icon} name=${entryType(last.type).icon} size=${12} /> ${t('entry.' + last.type)} · ${relDays(last.date)}</span>` : html`<span class="muted">${t('company.noActivity')}</span>`}
      ${offer && html`<span class="amount">${fmtMoney(offer.amount)}</span>`}
    </div>
    <div class="company-card-foot">
      ${waiting.length > 0 ? html`<span class=${cx('badge', overdue ? 'badge-danger' : 'badge-warn')}><${Icon} name=${overdue ? 'alert' : 'clock'} size=${12} />${overdue ? t('waiting.overdue') : t('nav.waiting')}</span>` : html`<span></span>`}
      <${ContactActions} phones=${c.phones} emails=${c.emails} website=${c.website} />
    </div>
  </div>`;
}

function OfferTable({ tradeId }) {
  const offers = store.offersOfTrade(tradeId);
  if (!offers.length) return html`<p class="muted pad">${t('trade.noOffers')}</p>`;
  const priced = offers.filter((e) => e.type === 'offer' && e.amount != null);
  const lowest = priced.length ? Math.min(...priced.map((e) => e.amount)) : null;
  const docs = (e) => store.docsFor({ entryId: e.id });
  return html`<div class="table-wrap"><table class="table">
    <thead><tr><th>${t('common.company')}</th><th class="num">${t('entry.amount')}</th><th>${t('common.date')}</th><th>${t('entry.validUntil')}</th><th>${t('common.status')}</th><th></th></tr></thead>
    <tbody>${offers.map((e) => {
      const c = store.get('companies', e.companyId);
      const expired = e.validUntil && daysFromToday(e.validUntil) < 0;
      return html`<tr class="clickable" onClick=${() => go('/company/' + c.id)}>
        <td><span class="strong">${c.name}</span>${e.title && html`<div class="muted small">${e.title}</div>`}</td>
        <td class="num">${e.amount != null ? fmtMoney(e.amount) : '–'}${e.type === 'offer' && e.amount === lowest && priced.length > 1 && html` <span class="badge badge-ok">${t('trade.lowest')}</span>`}</td>
        <td>${fmtDate(e.date)}</td>
        <td class=${cx(expired && 'danger')}>${e.validUntil ? fmtDate(e.validUntil) : '–'}</td>
        <td>${e.type === 'order' ? html`<span class="badge badge-ok"><${Icon} name="check" size=${12} />${t('entry.order')}</span>` : html`<${StatusPill} status=${c.status} />`}</td>
        <td class="actions">${docs(e).length > 0 && html`<span class="muted" title=${docs(e).map((d) => d.name).join(', ')}><${Icon} name="file" size=${14} />${docs(e).length}</span>`}
          <button class="icon-btn" title=${t('entry.edit')} onClick=${(ev) => { ev.stopPropagation(); editEntry(c.id, e.id); }}><${Icon} name="edit" size=${14} /></button></td>
      </tr>`;
    })}</tbody>
  </table></div>`;
}

export function TradeView({ id }) {
  const tr = store.get('trades', id);
  if (!tr) return html`<div class="view"><${Empty} text=${t('common.notFound')} action=${html`<a href="#/home">${t('nav.home')}</a>`} /></div>`;
  const companies = store.companiesOfTrade(id);
  const todos = store.list('todos').filter((x) => x.tradeId === id && !x.done);
  const notes = store.list('notes').filter((n) => n.tradeId === id);
  const docs = store.docsFor({ tradeId: id });
  const committed = store.committedOfTrade(id);

  return html`<div class="view">
    <${ViewHeader} title=${tr.name} icon=${tr.icon} iconColor=${tr.color}
      subtitle=${html`<${StatusPill} status=${tr.status} kind="t" />${tr.budget ? html` <span class="muted">${t('trade.budget')}: ${fmtMoney(tr.budget)}${committed ? ' · ' + t('trade.committed') + ': ' + fmtMoney(committed) : ''}</span>` : ''}`}
      actions=${html`<${Btn} icon="edit" title=${t('trade.edit')} onClick=${() => editTrade(id)} />
                     <${Btn} kind="primary" icon="plus" label=${t('company.add')} onClick=${() => editCompany(null, { tradeIds: [id] })} />`} />
    ${tr.notes && html`<p class="trade-notes">${tr.notes}</p>`}

    <${Section} title=${t('trade.companies')} count=${companies.length}>
      ${companies.length === 0
        ? html`<${Empty} icon="building" text=${t('trade.noCompanies')} action=${html`<${Btn} kind="primary" icon="plus" label=${t('company.add')} onClick=${() => editCompany(null, { tradeIds: [id] })} />`} />`
        : html`<div class="card-grid">${companies.map((c) => html`<${CompanyCard} key=${c.id} c=${c} tradeId=${id} />`)}</div>`}
    <//>

    <${Section} title=${t('trade.offers')}><${OfferTable} tradeId=${id} /><//>

    <div class="two-col">
      <${Section} title=${t('nav.todos')} count=${todos.length || null}>
        <${QuickTodo} defaults=${{ tradeId: id }} />
        <div class="list">${todos.map((td) => html`<${TodoRow} key=${td.id} td=${td} showTrade=${false} />`)}</div>
      <//>
      <div>
        <${Section} title=${t('nav.notes')} count=${notes.length || null}
          actions=${html`<${Btn} small kind="ghost" icon="plus" label=${t('notes.new')} onClick=${() => { const n = store.create('notes', { title: '', body: '', tradeId: id, pinned: false }); go('/note/' + n.id); }} />`}>
          ${notes.length === 0 ? html`<p class="muted pad">${t('notes.none')}</p>` : html`<div class="list">
            ${notes.map((n) => html`<a class="row" href=${'#/note/' + n.id}><${Icon} name="note" size=${15} /><span class="grow">${n.title || t('notes.untitled')}</span><span class="muted small">${relDays(n.updatedAt)}</span></a>`)}
          </div>`}
        <//>
        <${Section} title=${t('nav.docs')} count=${docs.length || null} actions=${html`<${UploadButton} links=${{ tradeId: id }} small />`}>
          <${DocList} docs=${docs} compact />
        <//>
        <${AlbumsSection} tradeId=${id} />
      </div>
    </div>
  </div>`;
}
