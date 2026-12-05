// Calendar: every date the app manages (todos, appointments, deadlines, the
// activity log) in a month grid or a list, plus – when a shared Google Calendar
// is chosen in Settings – that calendar's other events. Filters by kind and by
// source: only in the app, in the app and the shared calendar, other events.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, lang, fmtDate, fmtMonth } from '../i18n.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { openModal } from '../ui.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { go } from '../router.js';
import { todayStr, monthGrid, addMonths, eventDays, cx } from '../utils.js';
import { ViewHeader, Empty, Btn, Segmented, Dialog, Field } from '../components/common.js';
import { editTodo, editEntry } from '../components/forms.js';

const SOURCES = ['internal', 'synced', 'other'];
const KIND_ICON = { todo: 'todos', appointment: 'calendar', deadline: 'clock', log: 'send', event: 'calendar' };

/** Title of an app date as shown in the calendar. */
function itemTitle(x) {
  const c = store.get('companies', x.companyId);
  if (x.kind === 'todo') return x.title || t('todo.task');
  if (x.kind === 'appointment') return c ? c.name + (x.title ? ': ' + x.title : '') : x.title;
  if (x.kind === 'deadline') return t('cal.deadline.' + x.deadline) + (c ? ' · ' + c.name : '');
  return t('entry.' + x.entryType) + (c ? ' · ' + c.name : '') + (x.title ? ': ' + x.title : '');
}

/** App dates + Google events between two days, each with `source` and `title`. */
function collect(from, to, events, calOn) {
  const app = store.calendarDates(from, to).map((x) => ({
    ...x, title: itemTitle(x),
    source: calOn && x.cal && (x.kind === 'appointment' || (x.kind === 'todo' && !x.done)) ? 'synced' : 'internal',
  }));
  const google = [];
  for (const ev of events || []) {
    if (ev.item && store.hasCalendarItem(ev.item)) continue; // the app shows its own item instead
    const { days, time, endTime } = eventDays(ev);
    for (const d of days) {
      if (d < from || d > to) continue;
      google.push({ key: 'g:' + ev.id + ':' + d, kind: 'event', source: ev.item ? 'synced' : 'other', date: d,
        time: d === days[0] ? time : '', endTime, title: ev.title || t('cal.noTitle'), ev });
    }
  }
  return [...app, ...google].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}

function openItem(x) {
  if (x.kind === 'event') return eventDialog(x.ev);
  if (x.col === 'todos') return editTodo(x.id);
  return editEntry(x.companyId, x.id);
}

/* ---------------- dialogs ---------------- */

function eventWhen(ev) {
  const { days, time, endTime } = eventDays(ev);
  const range = days.length > 1 ? fmtDate(days[0]) + ' – ' + fmtDate(days[days.length - 1]) : fmtDate(days[0], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return ev.allDay ? range + ' · ' + t('cal.allDay') : range + ' · ' + time + '–' + endTime;
}

const eventDialog = (ev) => openModal((close) => html`<${Dialog} title=${ev.title || t('cal.noTitle')} onClose=${() => close()}
    footer=${html`<span class="spacer"></span><${Btn} label=${t('common.close')} onClick=${() => close()} />
      ${ev.url && html`<${Btn} kind="primary" icon="external" label=${t('cal.openInGoogle')} href=${ev.url} target="_blank" />`}`}>
    <p class="cal-info"><${Icon} name="calendar" size=${14} /><span>${eventWhen(ev)}</span></p>
    ${ev.location && html`<p class="cal-info muted"><${Icon} name="pin" size=${14} /><span>${ev.location}</span></p>`}
    ${ev.description && html`<p class="cal-desc small">${ev.description.replace(/<[^>]+>/g, ' ')}</p>`}
    <p class="hint">${ev.item ? t('cal.fromApp') : t('cal.fromCalendar', { name: sync.sync.calendar?.name || '' })}</p>
  <//>`);

/** New appointment on a day: pick the company first (appointments belong to a company). */
const newAppointment = (date) => openModal((close) => html`<${PickCompany} date=${date} close=${close} />`);

function PickCompany({ date, close }) {
  const companies = store.list('companies').sort((a, b) => a.name.localeCompare(b.name));
  const [id, setId] = useState(companies[0]?.id || '');
  const next = (e) => { e.preventDefault(); close(); if (id) editEntry(id, null, { type: 'appointment', date }); };
  return html`<form onSubmit=${next}><${Dialog} title=${t('cal.newAppointment') + ' · ' + fmtDate(date)} onClose=${() => close()}
      footer=${html`<span class="spacer"></span><${Btn} label=${t('common.cancel')} onClick=${() => close()} /><${Btn} kind="primary" type="submit" label=${t('cal.next')} disabled=${!id} />`}>
    ${companies.length === 0 ? html`<p class="muted">${t('cal.noCompanies')}</p>` : html`<${Field} label=${t('common.company')}>
      <select value=${id} onChange=${(e) => setId(e.target.value)} autofocus>${companies.map((c) => html`<option value=${c.id}>${c.name}</option>`)}</select><//>`}
  <//></form>`;
}

/* ---------------- pieces ---------------- */

function ItemRow({ x }) {
  const c = x.kind !== 'event' && x.kind !== 'todo' ? null : store.get('companies', x.companyId);
  return html`<button type="button" class=${cx('cal-row', 'k-' + x.kind, 's-' + x.source, x.done && 'done')} onClick=${() => openItem(x)}>
    <span class="cal-row-time">${x.time || (x.kind === 'event' || x.kind === 'appointment' ? t('cal.allDayShort') : '')}</span>
    <span class="cal-row-main">
      <span class="cal-row-title">${x.title}</span>
      <span class="cal-row-meta muted small">
        <span><${Icon} name=${KIND_ICON[x.kind]} size=${12} />${x.kind === 'event' ? t('cal.kind.event') : t('cal.kind.' + x.kind)}</span>
        ${c && html`<span><${Icon} name="building" size=${12} />${c.name}</span>`}
        ${x.source === 'synced' && html`<span class="cal-synced" title=${t('cal.src.synced')}><${Icon} name="cloud" size=${12} />${t('cal.inCalendar')}</span>`}
      </span>
    </span>
  </button>`;
}

function DayList({ date, items, showAdd }) {
  return html`<section class="cal-day" key=${date}>
    <div class="cal-day-head">
      <h3 class=${cx(date === todayStr() && 'today')}>${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      ${showAdd && html`<span class="cal-day-actions">
        <${Btn} small icon="plus" label=${t('todo.task')} onClick=${() => editTodo(null, { due: date })} />
        <${Btn} small icon="plus" label=${t('cal.appointment')} onClick=${() => newAppointment(date)} />
      </span>`}
    </div>
    ${items.length ? html`<div class="cal-rows">${items.map((x) => html`<${ItemRow} key=${x.key} x=${x} />`)}</div>`
      : html`<p class="muted small">${t('cal.nothing')}</p>`}
  </section>`;
}

function MonthGrid({ grid, month, byDay, day, setDay }) {
  const today = todayStr();
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang() === 'de' ? 'de-AT' : 'en-GB', { weekday: 'short' }).format(new Date(2024, 0, 1 + i)));
  return html`<div class="cal-grid" role="grid">
    ${weekdays.map((w) => html`<div class="cal-wd" key=${w}>${w}</div>`)}
    ${grid.days.map((d) => {
      const items = byDay[d] || [];
      return html`<div key=${d} role="gridcell" tabindex="0" aria-selected=${d === day}
          class=${cx('cal-cell', d.slice(0, 7) !== month && 'other', d === today && 'today', d === day && 'sel')}
          onClick=${() => setDay(d)} onKeyDown=${(e) => e.key === 'Enter' && setDay(d)}>
        <span class="cal-num">${Number(d.slice(8))}</span>
        <span class="cal-pills">
          ${items.slice(0, 3).map((x) => html`<button type="button" key=${x.key} class=${cx('cal-pill', 'k-' + x.kind, 's-' + x.source, x.done && 'done')}
            title=${(x.time ? x.time + ' ' : '') + x.title} onClick=${(e) => { e.stopPropagation(); setDay(d); openItem(x); }}>${x.time && html`<b>${x.time}</b> `}${x.title}</button>`)}
          ${items.length > 3 && html`<span class="cal-more">${t('cal.more', { n: items.length - 3 })}</span>`}
        </span>
        <span class="cal-dots">${items.slice(0, 4).map((x) => html`<i key=${x.key} class=${cx('k-' + x.kind, 's-' + x.source)}></i>`)}</span>
      </div>`;
    })}
  </div>`;
}

/* ---------------- view ---------------- */

export function CalendarView() {
  const today = todayStr();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const [gev, setGev] = useState({ events: [], loading: false, error: '' });
  const prefs = getPrefs();
  const view = prefs.calView === 'list' ? 'list' : 'month';
  const hidden = Array.isArray(prefs.calHide) ? prefs.calHide : ['log'];
  const calOn = sync.calendarOn();
  const grid = monthGrid(month);

  const load = (force = false) => {
    if (!calOn) { setGev({ events: [], loading: false, error: '' }); return () => {}; }
    let live = true;
    sync.cachedEvents(grid.from, grid.to).then((c) => { if (live && c) setGev((g) => (g.loading ? { ...g, events: c } : g)); });
    setGev((g) => ({ ...g, loading: true, error: '' }));
    sync.fetchEvents(grid.from, grid.to, { force })
      .then((events) => live && setGev({ events, loading: false, error: '' }))
      .catch((e) => live && setGev((g) => ({ ...g, loading: false, error: sync.errorText(e) })));
    return () => { live = false; };
  };
  useEffect(() => load(), [month, calOn, sync.sync.lastSync]);

  const all = collect(grid.from, grid.to, gev.events, calOn);
  const shown = all.filter((x) => !hidden.includes(x.source) && (x.kind === 'event' || !hidden.includes(x.kind)));
  const byDay = {};
  for (const x of shown) (byDay[x.date] ||= []).push(x);

  const toggle = (k) => setPrefs({ calHide: hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k] });
  const chip = (k, label, cls) => html`<button type="button" key=${k} class=${cx('chip', 'cal-filter', cls, !hidden.includes(k) && 'on')}
    aria-pressed=${!hidden.includes(k)} onClick=${() => toggle(k)}><i class="cal-swatch"></i>${label}</button>`;
  const goMonth = (n) => { const m = addMonths(month, n); setMonth(m); setDay(m === today.slice(0, 7) ? today : m + '-01'); };
  const listDays = grid.days.filter((d) => d.slice(0, 7) === month && byDay[d]);

  return html`<div class="view calendar-view">
    <${ViewHeader} title=${t('nav.calendar')} icon="calendar"
      subtitle=${calOn ? t('cal.connectedTo', { name: sync.sync.calendar.name || '…' }) : t('cal.appOnly')}
      actions=${html`<${Btn} kind="primary" icon="plus" label=${t('todo.new')} onClick=${() => editTodo(null, { due: day })} />`} />

    <div class="toolbar cal-toolbar">
      <div class="cal-nav">
        <${Btn} small kind="ghost" icon="chevL" title=${t('cal.prev')} onClick=${() => goMonth(-1)} />
        <${Btn} small label=${t('cal.today')} onClick=${() => { setMonth(today.slice(0, 7)); setDay(today); }} />
        <${Btn} small kind="ghost" icon="chevR" title=${t('cal.next')} onClick=${() => goMonth(1)} />
        <h2 class="cal-month">${fmtMonth(month)}</h2>
      </div>
      <${Segmented} small value=${view} onChange=${(v) => setPrefs({ calView: v })} options=${[{ value: 'month', label: t('cal.month') }, { value: 'list', label: t('cal.list') }]} />
      ${calOn && html`<${Btn} small kind="ghost" icon="refresh" title=${t('cal.reload')} disabled=${gev.loading} onClick=${() => load(true)} />`}
    </div>

    <div class="cal-filters">
      ${store.CAL_KINDS.map((k) => chip(k, t('cal.kinds.' + k), 'k-' + k))}
      ${calOn && html`<span class="cal-filter-sep"></span>${SOURCES.map((s) => chip(s, t('cal.src.' + s), 's-' + s))}`}
    </div>
    ${gev.error && html`<p class="error-msg">${gev.error}</p>`}
    ${!calOn && html`<p class="hint">${sync.isConnected()
      ? html`${t('cal.connectHint')} <a href="#/settings" onClick=${(e) => { e.preventDefault(); go('/settings'); }}>${t('nav.settings')}</a>`
      : t('cal.syncFirst')}</p>`}

    ${view === 'month'
      ? html`<${MonthGrid} grid=${grid} month=${month} byDay=${byDay} day=${day} setDay=${setDay} />
          <${DayList} date=${day} items=${byDay[day] || []} showAdd />`
      : listDays.length === 0
        ? html`<${Empty} icon="calendar" text=${t('cal.emptyMonth')} />`
        : listDays.map((d) => html`<${DayList} key=${d} date=${d} items=${byDay[d]} />`)}
  </div>`;
}
