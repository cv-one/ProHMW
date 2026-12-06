// One company: contact details and the full timeline of everything that
// happened (inquiry, calls, site visits, offers, follow-ups, order).
import { html } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtMoney, fmtDate, fmtTime, relDays } from '../i18n.js';
import * as store from '../store.js';
import { ENTRY_TYPES, entryType, COMPANY_STATUS } from '../model.js';
import { telHref, mailtoHref, normalizeUrl, hostOf, makeIcs, googleCalendarUrl, download, cx, daysFromToday } from '../utils.js';
import { ViewHeader, Section, Empty, Btn, StatusPill, TradeChip, shareText, openDocument, docIcon } from '../components/common.js';
import { editCompany, editEntry, editTodo, editPerson } from '../components/forms.js';
import { TodoRow } from './todos.js';
import { DocList, UploadButton } from './docs.js';
import { AlbumsSection } from './photos.js';
import { calendarOn, sync } from '../sync.js';

const QUICK_TYPES = ['inquiry', 'call', 'appointment', 'offer', 'note'];

function companyShareText(c) {
  const lines = [];
  const trades = (c.tradeIds || []).map((id) => store.get('trades', id)?.name).filter(Boolean);
  if (trades.length) lines.push(trades.join(', '));
  store.peopleOf(c).forEach((p) => lines.push('👤 ' + [p.name, p.role, p.phone, p.email].filter(Boolean).join(' · ')));
  (c.phones || []).forEach((p) => lines.push('☎ ' + p));
  (c.emails || []).forEach((m) => lines.push('✉ ' + m));
  if (c.website) lines.push(normalizeUrl(c.website));
  if (c.address) lines.push(c.address);
  const last = store.entriesOfCompany(c.id).slice(0, 5);
  if (last.length) {
    lines.push('', t('company.timeline') + ':');
    last.forEach((e) => lines.push(`• ${fmtDate(e.date)} ${t('entry.' + e.type)}${e.title ? ': ' + e.title : ''}${e.amount != null ? ' (' + fmtMoney(e.amount) + ')' : ''}`));
  }
  return { title: c.name, text: lines.join('\n') };
}

function entryShareText(c, e) {
  const lines = [`${t('entry.' + e.type)} · ${fmtDate(e.date)}${e.time ? ' ' + fmtTime(e.time) : ''}`];
  if (e.amount != null) lines.push(t('entry.amount') + ': ' + fmtMoney(e.amount));
  if (e.validUntil) lines.push(t('entry.validUntil') + ': ' + fmtDate(e.validUntil));
  if (e.notes) lines.push('', e.notes);
  if (c.phones?.[0]) lines.push('', '☎ ' + c.phones[0]);
  return { title: `${c.name}: ${e.title || t('entry.' + e.type)}`, text: lines.join('\n') };
}

function Entry({ c, e }) {
  const ty = entryType(e.type);
  const open = store.isOpenWaiting(e);
  const overdue = store.isOverdue(e);
  const docs = store.docsFor({ entryId: e.id });
  const isFutureAppt = e.type === 'appointment' && daysFromToday(e.date) >= 0;
  const person = e.personId && store.peopleOf(c).find((p) => p.id === e.personId);
  const ev = () => ({ uid: e.id, title: `${c.name}: ${e.title || t('entry.appointment')}`, date: e.date, time: e.time, description: e.notes || '', location: c.address || '' });
  return html`<li class=${cx('entry', 'entry-' + e.type)}>
    <span class="entry-icon"><${Icon} name=${ty.icon} size=${15} /></span>
    <div class="entry-body">
      <div class="entry-head">
        <span class="entry-type">${t('entry.' + e.type)}</span>
        <span class="muted">${fmtDate(e.date)}${e.time ? ' · ' + fmtTime(e.time) : ''}</span>
        ${person && html`<span class="entry-person"><${Icon} name="user" size=${12} />${person.name}</span>`}
        ${e.tradeId && (c.tradeIds || []).length > 1 && html`<${TradeChip} id=${e.tradeId} />`}
        <span class="entry-actions">
          ${e.type === 'appointment' && e.cal && calendarOn() && html`<span class="entry-cal muted small" title=${t('cal.putInCalendar', { name: sync.calendar?.name || '' })}><${Icon} name="cloud" size=${12} />${t('cal.inCalendar')}</span>`}
          ${e.type === 'appointment' && html`
            ${!(e.cal && calendarOn()) && html`<${Btn} small kind="ghost" icon="calendar" href=${googleCalendarUrl(ev())} target="_blank" title=${t('entry.addToCalendar')} />`}
            <${Btn} small kind="ghost" icon="download" title=${t('entry.downloadIcs')} onClick=${() => download(`termin-${e.date}.ics`, makeIcs(ev()), 'text/calendar')} />`}
          <${Btn} small kind="ghost" icon="share" title=${t('share.title')} onClick=${() => shareText(entryShareText(c, e))} />
          <${Btn} small kind="ghost" icon="edit" title=${t('entry.edit')} onClick=${() => editEntry(c.id, e.id)} />
        </span>
      </div>
      ${e.title && html`<div class="entry-title">${e.title}</div>`}
      ${(e.amount != null || e.validUntil) && html`<div class="entry-amount">
        ${e.amount != null && html`<strong>${fmtMoney(e.amount)}</strong>`}
        ${e.validUntil && html`<span class=${cx('muted', daysFromToday(e.validUntil) < 0 && 'danger')}>${t('entry.validUntil')} ${fmtDate(e.validUntil)}</span>`}
      </div>`}
      ${e.notes && html`<div class="entry-notes">${e.notes}</div>`}
      ${docs.length > 0 && html`<div class="entry-docs">${docs.map((d) => html`<button class="chip" onClick=${() => openDocument(d)}><${Icon} name=${docIcon(d)} size=${12} />${d.name}</button>`)}</div>`}
      ${e.waiting && html`<div class=${cx('entry-waiting', open && 'open', overdue && 'overdue')}>
        ${open
          ? html`<${Icon} name=${overdue ? 'alert' : 'clock'} size=${13} />
                 <span>${t('entry.waitingSince', { d: relDays(e.date) })}${e.expectedBy ? ' · ' + t('waiting.expected', { d: relDays(e.expectedBy) }) : ''}</span>
                 <${Btn} small kind="ghost" icon="repeat" label=${t('waiting.followUp')} onClick=${() => store.followUp(e.id)} />
                 <${Btn} small icon="check" label=${t('waiting.close')} onClick=${() => store.closeWaiting(e.id)} />`
          : html`<${Icon} name="check" size=${13} /><span>${t('waiting.closedOn', { d: fmtDate(e.closedAt) })}</span>
                 <button class="link-btn" onClick=${() => store.reopenWaiting(e.id)}>${t('waiting.reopen')}</button>`}
      </div>`}
      ${isFutureAppt && !e.time && html`<div class="hint">${t('entry.noTimeHint')}</div>`}
    </div>
  </li>`;
}

export function CompanyView({ id }) {
  const c = store.get('companies', id);
  if (!c) return html`<div class="view"><${Empty} text=${t('common.notFound')} action=${html`<a href="#/home">${t('nav.home')}</a>`} /></div>`;
  const entries = store.entriesOfCompany(id);
  const todos = store.list('todos').filter((x) => x.companyId === id && !x.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '').localeCompare(b.time || ''));
  const addTodo = () => editTodo(null, { companyId: id, tradeId: c.tradeIds?.[0] || null });
  const docs = store.docsFor({ companyId: id });

  return html`<div class="view">
    <${ViewHeader} title=${c.name} icon="building"
      subtitle=${html`<${StatusPill} status=${c.status} /> ${(c.tradeIds || []).map((tid) => html`<${TradeChip} id=${tid} />`)}`}
      actions=${html`<${Btn} icon="todos" label=${t('todo.task')} title=${t('todo.new')} onClick=${addTodo} />
                     <${Btn} icon="share" title=${t('share.title')} onClick=${() => shareText(companyShareText(c))} />
                     <${Btn} icon="edit" label=${t('common.edit')} onClick=${() => editCompany(id)} />`} />

    <div class="company-layout">
      <div class="company-main">
        <${Section} title=${t('company.timeline')} count=${entries.length || null}>
          <div class="quick-entry">
            ${QUICK_TYPES.map((type) => html`<button class="type-btn" onClick=${() => editEntry(id, null, { type })}>
              <${Icon} name=${entryType(type).icon} size=${15} /><span>${t('entry.' + type)}</span></button>`)}
            <button class="type-btn" onClick=${() => editEntry(id, null, { type: 'email' })} title=${t('entry.more')}><${Icon} name="plus" size=${15} /><span>${t('entry.more')}</span></button>
          </div>
          ${entries.length === 0
            ? html`<${Empty} icon="send" text=${t('company.emptyTimeline')} />`
            : html`<ol class="timeline">${entries.map((e) => html`<${Entry} key=${e.id} c=${c} e=${e} />`)}</ol>`}
        <//>
      </div>

      <aside class="company-side">
        <div class="card info-card">
          <div class="info-row">
            <span class="info-label">${t('company.status')}</span>
            <select class="inline-select" value=${c.status || 'new'} onChange=${(e) => store.update('companies', id, { status: e.target.value })}>
              ${COMPANY_STATUS.map((s) => html`<option value=${s}>${t('cstatus.' + s)}</option>`)}
            </select>
          </div>
          <div class="people">
            ${store.peopleOf(c).map((p) => html`<div class="person" key=${p.id}>
              <${Icon} name="user" size=${15} />
              <div class="grow">
                <div><span class="strong">${p.name}</span>${p.role && html` <span class="muted small">${p.role}</span>`}</div>
                ${(p.phone || p.email) && html`<div class="person-links small">
                  ${p.phone && html`<a href=${telHref(p.phone)}><${Icon} name="phone" size=${12} />${p.phone}</a>`}
                  ${p.email && html`<a href=${mailtoHref(p.email)}><${Icon} name="mail" size=${12} />${p.email}</a>`}
                </div>`}
              </div>
              <${Btn} small kind="ghost" icon="edit" title=${t('person.edit')} onClick=${() => editPerson(id, p.id)} />
            </div>`)}
            <button class="link-btn" onClick=${() => editPerson(id, null)}><${Icon} name="plus" size=${13} /> ${t('company.addPerson')}</button>
          </div>
          ${(c.phones || []).map((p) => html`<a class="info-row link-row" href=${telHref(p)}><${Icon} name="phone" size=${15} /><span>${p}</span></a>`)}
          ${(c.emails || []).map((m) => html`<a class="info-row link-row" href=${mailtoHref(m)}><${Icon} name="mail" size=${15} /><span>${m}</span></a>`)}
          ${c.website && html`<a class="info-row link-row" href=${normalizeUrl(c.website)} target="_blank" rel="noopener"><${Icon} name="globe" size=${15} /><span>${hostOf(c.website)}</span><${Icon} name="external" size=${12} /></a>`}
          ${c.address && html`<a class="info-row link-row" href=${'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.address)} target="_blank" rel="noopener"><${Icon} name="building" size=${15} /><span>${c.address}</span></a>`}
          ${!(c.phones?.length || c.emails?.length || c.website) && html`<button class="link-btn" onClick=${() => editCompany(id)}><${Icon} name="plus" size=${13} /> ${t('company.addContact')}</button>`}
          ${c.notes && html`<div class="info-notes">${c.notes}</div>`}
        </div>

        <${Section} title=${t('nav.todos')} count=${todos.length || null} class=${todos.length ? 'company-todos has-todos' : 'company-todos'}
          actions=${html`<${Btn} small kind="ghost" icon="plus" title=${t('todo.new')} onClick=${addTodo} />`}>
          ${todos.length > 0 && html`<div class="list">${todos.map((td) => html`<${TodoRow} key=${td.id} td=${td} showCompany=${false} showTrade=${(c.tradeIds || []).length > 1} />`)}</div>`}
          <button class="link-btn add-todo" onClick=${addTodo}><${Icon} name="plus" size=${13} /> ${t('todo.addForCompany')}</button>
        <//>

        <${Section} title=${t('nav.docs')} count=${docs.length || null} actions=${html`<${UploadButton} links=${{ companyId: id, tradeId: c.tradeIds?.[0] || null }} small />`}>
          <${DocList} docs=${docs} compact />
        <//>
        <${AlbumsSection} companyId=${id} />
      </aside>
    </div>
  </div>`;
}
