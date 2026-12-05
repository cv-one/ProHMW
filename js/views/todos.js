// Todos for both of you: quick add, assign, due dates, share.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, relDays, personName, fmtTime } from '../i18n.js';
import * as store from '../store.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { ASSIGNEES } from '../model.js';
import { daysFromToday, cx, byKey, nowIso } from '../utils.js';
import { ViewHeader, Section, Empty, Btn, TradeChip, Segmented, Avatar, shareText } from '../components/common.js';
import { editTodo } from '../components/forms.js';
import { calendarOn } from '../sync.js';

export function todoShareText(td) {
  const lines = [];
  if (td.due) lines.push(t('todo.due') + ': ' + relDays(td.due) + (td.time ? ' ' + fmtTime(td.time) : ''));
  if (td.assignee) lines.push(t('todo.assignee') + ': ' + personName(td.assignee));
  const tr = store.get('trades', td.tradeId); if (tr) lines.push(t('common.trade') + ': ' + tr.name);
  const c = store.get('companies', td.companyId); if (c) lines.push(t('common.company') + ': ' + c.name + (c.phones?.[0] ? ' (' + c.phones[0] + ')' : ''));
  const p = store.todoPerson(td); if (p) lines.push(t('todo.person') + ': ' + p.name + (p.phone ? ' (' + p.phone + ')' : ''));
  if (td.notes) lines.push('', td.notes);
  return { title: td.title, text: lines.join('\n') };
}

export function TodoRow({ td, showTrade = true, showCompany = true }) {
  const d = td.due ? daysFromToday(td.due) : null;
  const person = store.todoPerson(td);
  const toggle = (e) => { e.stopPropagation(); store.update('todos', td.id, { done: !td.done, doneAt: td.done ? null : nowIso() }); };
  return html`<div class=${cx('todo-row', td.done && 'done')} onClick=${() => editTodo(td.id)} role="button" tabindex="0" onKeyDown=${(e) => e.key === 'Enter' && e.target === e.currentTarget && editTodo(td.id)}>
    <button class=${cx('checkbox', td.done && 'on')} onClick=${toggle} aria-label=${t('todo.toggle')} role="checkbox" aria-checked=${!!td.done}>${td.done && html`<${Icon} name="check" size=${13} />`}</button>
    <div class="todo-main">
      <div class="todo-title">${td.title}</div>
      <div class="todo-meta">
        ${td.due && html`<span class=${cx(!td.done && d < 0 && 'danger', !td.done && d === 0 && 'warn')}><${Icon} name="calendar" size=${12} /> ${relDays(td.due)}${td.time ? ' · ' + fmtTime(td.time) : ''}</span>`}
        ${showTrade && td.tradeId && html`<${TradeChip} id=${td.tradeId} />`}
        ${showCompany && td.companyId && store.get('companies', td.companyId) && html`<a class="chip" href=${'#/company/' + td.companyId} onClick=${(e) => e.stopPropagation()}><${Icon} name="building" size=${11} />${store.get('companies', td.companyId).name}</a>`}
        ${person && html`<span><${Icon} name="user" size=${12} />${person.name}</span>`}
        ${td.cal && td.due && !td.done && calendarOn() && html`<span title=${t('cal.inCalendar')}><${Icon} name="cloud" size=${12} /></span>`}
        ${td.notes && html`<${Icon} name="note" size=${12} />`}
      </div>
    </div>
    <span class="assignee" title=${personName(td.assignee)}><${Avatar} name=${personName(td.assignee)} color=${td.assignee === 'partner' ? 'var(--purple)' : td.assignee === 'both' ? 'var(--teal)' : 'var(--accent)'} /></span>
    <button class="icon-btn row-hover" onClick=${(e) => { e.stopPropagation(); shareText(todoShareText(td)); }} title=${t('share.title')}><${Icon} name="share" size=${15} /></button>
  </div>`;
}

export function QuickTodo({ defaults = {} }) {
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('me');
  const [due, setDue] = useState('');
  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    store.create('todos', { title: title.trim(), notes: '', due, assignee, tradeId: null, companyId: null, done: false, ...defaults });
    setTitle(''); setDue('');
  };
  return html`<form class="quick-add" onSubmit=${add}>
    <${Icon} name="plus" size=${16} />
    <input value=${title} onInput=${(e) => setTitle(e.target.value)} placeholder=${t('todo.quickPh')} aria-label=${t('todo.new')} />
    <select value=${assignee} onChange=${(e) => setAssignee(e.target.value)} aria-label=${t('todo.assignee')}>
      ${ASSIGNEES.map((a) => html`<option value=${a}>${personName(a)}</option>`)}
    </select>
    <input type="date" value=${due} onInput=${(e) => setDue(e.target.value)} aria-label=${t('todo.due')} />
    <button class="btn btn-primary btn-sm" type="submit" disabled=${!title.trim()}>${t('common.add')}</button>
  </form>`;
}

export function TodosView() {
  const filter = getPrefs().todoFilter || 'open';
  const all = store.list('todos');
  const open = all.filter((x) => !x.done);
  let shown = filter === 'done' ? all.filter((x) => x.done) : open;
  if (filter === 'me') shown = open.filter((x) => x.assignee === 'me' || x.assignee === 'both');
  if (filter === 'partner') shown = open.filter((x) => x.assignee === 'partner' || x.assignee === 'both');

  let groups;
  if (filter === 'done') {
    groups = [{ key: 'done', items: shown.sort(byKey((x) => x.doneAt || '', -1)).slice(0, 100) }];
  } else {
    const g = { overdue: [], today: [], week: [], later: [], someday: [] };
    for (const x of shown) {
      const d = x.due ? daysFromToday(x.due) : null;
      (d == null ? g.someday : d < 0 ? g.overdue : d === 0 ? g.today : d <= 7 ? g.week : g.later).push(x);
    }
    for (const k in g) g[k].sort(byKey((x) => x.due || x.createdAt));
    groups = Object.entries(g).filter(([, v]) => v.length).map(([key, items]) => ({ key, items }));
  }

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.todos')} icon="todos" subtitle=${t('todo.subtitle', { n: open.length })}
      actions=${html`<${Btn} kind="primary" icon="plus" label=${t('todo.new')} onClick=${() => editTodo(null)} />`} />
    <${QuickTodo} />
    <div class="toolbar">
      <${Segmented} small value=${filter} onChange=${(v) => setPrefs({ todoFilter: v })} options=${[
        { value: 'open', label: t('todo.fOpen'), count: open.length },
        { value: 'me', label: personName('me') },
        { value: 'partner', label: personName('partner') },
        { value: 'done', label: t('todo.fDone') },
      ]} />
    </div>
    ${groups.length === 0 && html`<${Empty} icon="todos" text=${t('todo.none')} />`}
    ${groups.map((g) => html`<${Section} title=${t('todo.g.' + g.key)} count=${g.items.length} class=${g.key === 'overdue' ? 'danger-section' : ''}>
      <div class="list">${g.items.map((td) => html`<${TodoRow} key=${td.id} td=${td} />`)}</div>
    <//>`)}
  </div>`;
}
