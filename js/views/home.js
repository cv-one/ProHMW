// Overview: where do we stand, what are we waiting for, what's next.
import { html } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, fmtMoney, fmtDate, relDays, fmtTime } from '../i18n.js';
import * as store from '../store.js';
import { daysFromToday, cx } from '../utils.js';
import { ViewHeader, Section, Empty, Btn, StatusPill } from '../components/common.js';
import { editCompany, editTodo, editTrade } from '../components/forms.js';
import { WaitingRow } from './waiting.js';
import { TodoRow } from './todos.js';
import { PinnedDocs } from './docs.js';

function Stat({ label, value, sub, subKind, href, icon }) {
  return html`<a class="stat" href=${href}>
    <span class="stat-label">${icon && html`<${Icon} name=${icon} size=${14} />`}${label}</span>
    <span class="stat-value">${value}</span>
    ${sub && html`<span class=${cx('stat-sub', subKind)}>${subKind === 'danger' && html`<${Icon} name="alert" size=${12} />`}${sub}</span>`}
  </a>`;
}

/** Committed vs. budget meter: fill turns warning > 90 %, danger > 100 %. */
function BudgetMeter({ committed, budget }) {
  if (!budget) return null;
  const pct = committed / budget;
  const kind = pct > 1 ? 'danger' : pct > 0.9 ? 'warning' : 'ok';
  return html`<div class=${'meter meter-' + kind} role="meter" aria-valuemin="0" aria-valuemax=${budget} aria-valuenow=${committed}
      aria-label=${t('home.budgetUsed', { p: Math.round(pct * 100) })}>
    <div class="meter-fill" style=${`width:${Math.min(100, pct * 100)}%`}></div>
  </div>`;
}

function TradeCard({ tr }) {
  const companies = store.companiesOfTrade(tr.id);
  const offers = store.offersOfTrade(tr.id).filter((e) => e.type === 'offer' && e.amount != null);
  const hired = companies.filter((c) => c.status === 'hired');
  const waiting = companies.reduce((n, c) => n + store.waitingOfCompany(c.id).length, 0);
  const committed = store.committedOfTrade(tr.id);
  return html`<a class="trade-card" href=${'#/trade/' + tr.id} style=${`--trade:${tr.color}`}>
    <div class="trade-card-head">
      <span class="trade-icon"><${Icon} name=${tr.icon} size=${20} /></span>
      <span class="trade-name">${tr.name}</span>
      <${StatusPill} status=${tr.status} kind="t" />
    </div>
    <div class="trade-card-facts">
      <span><${Icon} name="building" size=${13} /> ${t('home.nCompanies', { n: companies.length })}</span>
      <span><${Icon} name="euro" size=${13} /> ${t('home.nOffers', { n: offers.length })}</span>
      ${waiting > 0 && html`<span><${Icon} name="clock" size=${13} /> ${t('home.nWaiting', { n: waiting })}</span>`}
    </div>
    ${hired.length > 0
      ? html`<div class="trade-card-line"><${Icon} name="check" size=${13} /> ${hired.map((c) => c.name).join(', ')}${committed ? ' · ' + fmtMoney(committed) : ''}</div>`
      : offers.length > 0 && html`<div class="trade-card-line muted">${t('home.lowest')}: ${fmtMoney(offers[0].amount)}</div>`}
    ${tr.budget ? html`<div class="trade-card-budget"><span class="muted">${t('trade.budget')} ${fmtMoney(tr.budget)}</span><${BudgetMeter} committed=${committed} budget=${tr.budget} /></div>` : null}
  </a>`;
}

export function HomeView() {
  const s = store.getState().settings;
  const trades = store.tradesSorted();
  const waiting = store.openWaiting();
  const overdue = waiting.filter(store.isOverdue).length;
  const todos = store.openTodos();
  const dueTodos = todos.filter((x) => x.due && daysFromToday(x.due) <= 0).length;
  const offers = store.list('entries').filter((e) => e.type === 'offer' && store.get('companies', e.companyId)).length;
  const hiredTrades = trades.filter((tr) => ['hired', 'progress', 'done'].includes(tr.status) || store.companiesOfTrade(tr.id).some((c) => c.status === 'hired')).length;
  const budget = trades.reduce((n, tr) => n + (Number(tr.budget) || 0), 0);
  const committed = trades.reduce((n, tr) => n + store.committedOfTrade(tr.id), 0);
  const appts = store.upcomingAppointments().slice(0, 6);
  const nextTodos = todos.sort((a, b) => (a.due || '9999') > (b.due || '9999') ? 1 : -1).slice(0, 6);
  const today = new Date();

  return html`<div class="view view-home">
    <${ViewHeader} title=${store.projectTitle()} icon="home"
      subtitle=${[s.address, fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}
      actions=${html`<${Btn} icon="plus" label=${t('company.new')} onClick=${() => editCompany(null)} />
                     <${Btn} kind="primary" icon="plus" label=${t('todo.new')} onClick=${() => editTodo(null)} />`} />

    <div class="stats">
      <${Stat} href="#/waiting" icon="clock" label=${t('home.statWaiting')} value=${waiting.length}
        sub=${overdue ? t('home.overdueN', { n: overdue }) : waiting.length ? t('home.noneOverdue') : ''} subKind=${overdue ? 'danger' : ''} />
      <${Stat} href="#/todos" icon="todos" label=${t('home.statTodos')} value=${todos.length}
        sub=${dueTodos ? t('home.dueN', { n: dueTodos }) : ''} subKind=${dueTodos ? 'warn' : ''} />
      <${Stat} href="#/explorer" icon="euro" label=${t('home.statOffers')} value=${offers} />
      <${Stat} href="#/explorer" icon="check" label=${t('home.statHired')} value=${`${hiredTrades} / ${trades.length}`} />
      ${budget > 0 && html`<a class="stat" href="#/home">
        <span class="stat-label"><${Icon} name="euro" size=${14} />${t('home.statBudget')}</span>
        <span class="stat-value">${fmtMoney(committed, true)}</span>
        <span class="stat-sub">${t('home.ofBudget', { b: fmtMoney(budget, true) })}</span>
        <${BudgetMeter} committed=${committed} budget=${budget} />
      </a>`}
    </div>

    <${PinnedDocs} title=${t('home.pinnedDocs')} />

    <${Section} title=${t('home.trades')} actions=${html`<${Btn} small kind="ghost" icon="plus" label=${t('trade.new')} onClick=${() => editTrade(null)} />`}>
      <div class="trade-grid">${trades.map((tr) => html`<${TradeCard} key=${tr.id} tr=${tr} />`)}</div>
    <//>

    <div class="home-columns">
      <${Section} title=${t('nav.waiting')} count=${waiting.length} actions=${waiting.length > 5 && html`<a class="link" href="#/waiting">${t('common.showAll')}</a>`}>
        ${waiting.length === 0 ? html`<${Empty} icon="check" text=${t('waiting.none')} />`
          : html`<div class="list">${waiting.slice(0, 5).map((e) => html`<${WaitingRow} key=${e.id} e=${e} />`)}</div>`}
      <//>
      <div>
        <${Section} title=${t('home.appointments')} count=${appts.length || null}>
          ${appts.length === 0 ? html`<p class="muted pad">${t('home.noAppointments')}</p>` : html`<div class="list">
            ${appts.map((e) => { const c = store.get('companies', e.companyId); return html`<a class="appt-row" href=${'#/company/' + c.id}>
              <span class="appt-date"><strong>${fmtDate(e.date, { day: 'numeric' })}</strong><small>${fmtDate(e.date, { month: 'short' })}</small></span>
              <span class="appt-main"><span class="strong">${c.name}</span><span class="muted">${e.title || t('entry.appointment')}</span></span>
              <span class="muted">${e.time ? fmtTime(e.time) : relDays(e.date)}</span>
            </a>`; })}</div>`}
        <//>
        <${Section} title=${t('nav.todos')} count=${todos.length || null} actions=${html`<a class="link" href="#/todos">${t('common.showAll')}</a>`}>
          ${nextTodos.length === 0 ? html`<p class="muted pad">${t('todo.none')}</p>`
            : html`<div class="list">${nextTodos.map((td) => html`<${TodoRow} key=${td.id} td=${td} />`)}</div>`}
        <//>
      </div>
    </div>
  </div>`;
}
