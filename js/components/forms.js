// Edit dialogs for every kind of item. Each `edit*()` function opens a
// dialog and resolves with the saved item (or undefined if cancelled).
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, personName, fmtDate } from '../i18n.js';
import * as store from '../store.js';
import { openModal, toast } from '../ui.js';
import { go } from '../router.js';
import { ENTRY_TYPES, entryType, COMPANY_STATUS, TRADE_STATUS, TRADE_ICONS, TRADE_COLORS, ASSIGNEES, CONTACT_CATEGORIES } from '../model.js';
import { todayStr, addDays, splitList, extractContacts, normalizeUrl, parseAmount, cx, fileSize, pickFiles, hostOf, readFileDate, googleCalendarUrl } from '../utils.js';
import { Dialog, Btn, Field, confirmDialog, Segmented } from './common.js';
import { TagInput, withDraft, tagSuggestions } from './tags.js';
import { getDocumentBlob, calendarOn, sync } from '../sync.js';

const val = (setF, f, k) => ({ value: f[k] ?? '', onInput: (e) => setF({ ...f, [k]: e.target.value }) });

function Footer({ onCancel, onDelete, saveLabel }) {
  return html`
    ${onDelete && html`<${Btn} kind="danger-ghost" icon="trash" label=${t('common.delete')} onClick=${onDelete} />`}
    <span class="spacer"></span>
    <${Btn} label=${t('common.cancel')} onClick=${onCancel} />
    <${Btn} kind="primary" type="submit" label=${saveLabel || t('common.save')} />`;
}

function TradeSelect({ value, onChange, allowEmpty = true }) {
  return html`<select value=${value || ''} onChange=${(e) => onChange(e.target.value || null)}>
    ${allowEmpty && html`<option value="">${t('common.none')}</option>`}
    ${store.tradesSorted().map((tr) => html`<option value=${tr.id}>${tr.name}</option>`)}
  </select>`;
}

function CompanySelect({ value, onChange, tradeId }) {
  const list = (tradeId ? store.companiesOfTrade(tradeId) : store.list('companies')).sort((a, b) => a.name.localeCompare(b.name));
  return html`<select value=${value || ''} onChange=${(e) => onChange(e.target.value || null)}>
    <option value="">${t('common.none')}</option>
    ${list.map((c) => html`<option value=${c.id}>${c.name}</option>`)}
  </select>`;
}

/** Entries of the "General" page (contacts with a category), grouped by category. */
function GeneralSelect({ value, onChange }) {
  const all = store.generalContacts().sort((a, b) => a.name.localeCompare(b.name));
  return html`<select value=${value || ''} onChange=${(e) => onChange(e.target.value || null)}>
    <option value="">${t('common.none')}</option>
    ${CONTACT_CATEGORIES.map((c) => {
      const items = all.filter((x) => x.category === c.id);
      return items.length > 0 && html`<optgroup label=${t('gcat.' + c.id)}>${items.map((x) => html`<option value=${x.id}>${x.name}</option>`)}</optgroup>`;
    })}
  </select>`;
}

/* ------------------------------------------------------------------ */
/* Company                                                             */
/* ------------------------------------------------------------------ */

export const editCompany = (id, defaults = {}) =>
  openModal((close) => html`<${CompanyForm} company=${id && store.get('companies', id)} defaults=${defaults} close=${close} />`, { wide: true });

function CompanyForm({ company, defaults, close }) {
  const [f, setF] = useState(() => company
    ? { ...company, phonesText: (company.phones || []).join('\n'), emailsText: (company.emails || []).join('\n') }
    : { name: '', tradeIds: defaults.tradeIds || [], website: '', phonesText: '', emailsText: '', address: '', notes: '', status: 'new' });
  const [people, setPeople] = useState(() => { const list = store.peopleOf(company); return list.length ? list : [{ id: '', name: '', role: '', phone: '', email: '' }]; });
  const [showExtract, setShowExtract] = useState(false);
  const [paste, setPaste] = useState('');
  const [found, setFound] = useState(null);

  const toggleTrade = (id) => setF({ ...f, tradeIds: f.tradeIds.includes(id) ? f.tradeIds.filter((x) => x !== id) : [...f.tradeIds, id] });
  const addTo = (key, value) => {
    const cur = splitList(f[key]);
    if (!cur.includes(value)) setF((prev) => ({ ...prev, [key]: [...splitList(prev[key]), value].join('\n') }));
  };

  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return;
    const data = {
      name: f.name.trim(), tradeIds: f.tradeIds, website: f.website.trim(),
      phones: splitList(f.phonesText), emails: splitList(f.emailsText).map((x) => x.toLowerCase()),
      ...store.peopleFields(store.cleanPeople(people)), address: f.address.trim(), notes: f.notes, status: f.status,
    };
    const item = company ? store.update('companies', company.id, data) : store.create('companies', data);
    close(item);
    if (!company) go('/company/' + item.id);
  };
  const del = async () => {
    if (await confirmDialog(t('company.confirmDelete', { name: company.name }))) { store.remove('companies', company.id); close(); go('/home'); }
    else editCompany(company.id);
  };

  return html`<form onSubmit=${save}>
    <${Dialog} wide title=${company ? t('company.edit') : t('company.new')} onClose=${() => close()}
      footer=${html`<${Footer} onCancel=${() => close()} onDelete=${company && del} />`}>
      <div class="form-grid">
        <${Field} label=${t('company.name')} class="span2"><input required autofocus ...${val(setF, f, 'name')} /><//>
        <${Field} label=${t('company.trades')} class="span2" group>
          <div class="chip-select">
            ${store.tradesSorted().map((tr) => html`<button type="button" class=${cx('chip', f.tradeIds.includes(tr.id) && 'on')} onClick=${() => toggleTrade(tr.id)}>
              <span class="dot" style=${`background:${tr.color}`}></span>${tr.name}</button>`)}
          </div>
        <//>
        <${Field} label=${t('company.website')} group>
          <div class="input-with-btn">
            <input type="url" inputmode="url" placeholder="www.example.at" ...${val(setF, f, 'website')}
              onBlur=${(e) => e.target.value && !/^https?:/i.test(e.target.value) && setF({ ...f, website: normalizeUrl(e.target.value) })} />
            ${f.website && html`<${Btn} small kind="ghost" icon="external" href=${normalizeUrl(f.website)} target="_blank" title=${t('company.openWebsite')} />`}
          </div>
        <//>
        <${Field} label=${t('company.status')}>
          <select value=${f.status} onChange=${(e) => setF({ ...f, status: e.target.value })}>
            ${COMPANY_STATUS.map((s) => html`<option value=${s}>${t('cstatus.' + s)}</option>`)}
          </select>
        <//>
        <${Field} label=${t('company.phones')} hint=${t('common.onePerLine')}><textarea rows="2" ...${val(setF, f, 'phonesText')}></textarea><//>
        <${Field} label=${t('company.emails')} hint=${t('common.onePerLine')}><textarea rows="2" ...${val(setF, f, 'emailsText')}></textarea><//>
        <div class="span2">
          <button type="button" class="link-btn" onClick=${() => setShowExtract(!showExtract)}>
            <${Icon} name="sparkle" size=${14} /> ${t('extract.toggle')}
          </button>
          ${showExtract && html`<div class="extract-box">
            <p class="hint">${t('extract.help')}</p>
            <textarea rows="4" placeholder=${t('extract.placeholder')} value=${paste} onInput=${(e) => setPaste(e.target.value)}></textarea>
            <div class="row-actions">
              <${Btn} small icon="sparkle" label=${t('extract.run')} onClick=${() => setFound(extractContacts(paste))} disabled=${!paste.trim()} />
              ${found && (found.phones.length + found.emails.length > 0) && html`<${Btn} small kind="ghost" label=${t('extract.addAll')}
                onClick=${() => { setF((prev) => ({ ...prev,
                  phonesText: [...new Set([...splitList(prev.phonesText), ...found.phones])].join('\n'),
                  emailsText: [...new Set([...splitList(prev.emailsText), ...found.emails])].join('\n') })); }} />`}
            </div>
            ${found && html`<div class="found">
              ${found.phones.length + found.emails.length === 0 && html`<span class="hint">${t('extract.none')}</span>`}
              ${found.phones.map((p) => html`<button type="button" class="chip" onClick=${() => addTo('phonesText', p)}><${Icon} name="phone" size=${12} />${p}<${Icon} name="plus" size=${12} /></button>`)}
              ${found.emails.map((m) => html`<button type="button" class="chip" onClick=${() => addTo('emailsText', m)}><${Icon} name="mail" size=${12} />${m}<${Icon} name="plus" size=${12} /></button>`)}
            </div>`}
          </div>`}
        </div>
        <${Field} label=${t('company.people')} class="span2" group>
          <${PeopleEditor} people=${people} onChange=${setPeople} />
        <//>
        <${Field} label=${t('company.address')}><input ...${val(setF, f, 'address')} /><//>
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Activity log entry                                                  */
/* ------------------------------------------------------------------ */

/** Rows of contact people (name, role, phone, e-mail) inside the company form. */
function PeopleEditor({ people, onChange }) {
  const set = (i, k, v) => onChange(people.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  return html`<div class="people-edit">
    ${people.map((p, i) => html`<div class="person-row" key=${p.id || 'new' + i}>
      <input placeholder=${t('person.name')} aria-label=${t('person.name')} value=${p.name} onInput=${(e) => set(i, 'name', e.target.value)} />
      <input placeholder=${t('person.role')} aria-label=${t('person.role')} value=${p.role} onInput=${(e) => set(i, 'role', e.target.value)} />
      <input type="tel" placeholder=${t('contact.phone')} aria-label=${t('contact.phone')} value=${p.phone} onInput=${(e) => set(i, 'phone', e.target.value)} />
      <input type="email" placeholder=${t('contact.email')} aria-label=${t('contact.email')} value=${p.email} onInput=${(e) => set(i, 'email', e.target.value)} />
      <${Btn} small kind="ghost" icon="x" title=${t('person.remove')} onClick=${() => onChange(people.filter((_, j) => j !== i))} />
    </div>`)}
    <button type="button" class="link-btn" onClick=${() => onChange([...people, { id: '', name: '', role: '', phone: '', email: '' }])}>
      <${Icon} name="plus" size=${13} /> ${t('company.addPerson')}</button>
  </div>`;
}

/** Add or edit one contact person of a company (from the company page). */
export const editPerson = (companyId, personId) =>
  openModal((close) => html`<${PersonForm} company=${store.get('companies', companyId)} person=${personId && store.peopleOf(store.get('companies', companyId)).find((p) => p.id === personId)} close=${close} />`);

function PersonForm({ company, person, close }) {
  const [f, setF] = useState(() => ({ id: '', name: '', role: '', phone: '', email: '', ...person }));
  const save = (e) => { e.preventDefault(); if (f.name.trim()) store.savePerson(company.id, f); close(); };
  const del = async () => { close(); if (await confirmDialog(t('person.confirmDelete', { name: person.name }))) store.removePerson(company.id, person.id); };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${(person ? t('person.edit') : t('company.addPerson')) + ' · ' + company.name} onClose=${() => close()}
      footer=${html`<${Footer} onCancel=${() => close()} onDelete=${person && del} />`}>
      <div class="form-grid">
        <${Field} label=${t('person.name')}><input required autofocus ...${val(setF, f, 'name')} /><//>
        <${Field} label=${t('person.role')}><input placeholder=${t('person.rolePh')} ...${val(setF, f, 'role')} /><//>
        <${Field} label=${t('contact.phone')}><input type="tel" ...${val(setF, f, 'phone')} /><//>
        <${Field} label=${t('contact.email')}><input type="email" ...${val(setF, f, 'email')} /><//>
      </div>
    <//>
  </form>`;
}

export const editEntry = (companyId, entryId, defaults = {}) =>
  openModal((close) => html`<${EntryForm} company=${store.get('companies', companyId)} entry=${entryId && store.get('entries', entryId)} defaults=${defaults} close=${close} />`, { wide: true });

function EntryForm({ company, entry, defaults, close }) {
  const [f, setF] = useState(() => {
    if (entry) return { ...entry, amount: entry.amount ?? '' };
    const type = defaults.type || 'inquiry';
    const ty = entryType(type);
    return {
      type, date: defaults.date || todayStr(), time: '', title: '', notes: '', amount: '', validUntil: '',
      cal: store.getState().settings.calAppointments !== false,
      tradeId: defaults.tradeId || (company.tradeIds || [])[0] || null, personId: store.likelyPerson(company.id),
      waiting: !!ty.wait, expectedBy: ty.wait ? addDays(todayStr(), ty.waitDays) : '',
    };
  });
  const [files, setFiles] = useState([]);
  const openOthers = store.waitingOfCompany(company.id).filter((w) => w.id !== entry?.id);
  const ty = entryType(f.type);
  // null = automatic: offers, orders and rejections close open items; calls/e-mails only if ticked.
  const [closeOthersSel, setCloseOthers] = useState(defaults.closeOthers ?? null);
  const closeOthers = closeOthersSel ?? !!ty.closes;

  const setType = (type) => {
    const n = entryType(type);
    setF(entry ? { ...f, type } : { ...f, type, waiting: !!n.wait, expectedBy: n.wait ? addDays(f.date || todayStr(), n.waitDays) : '' });
  };

  const save = async (e) => {
    e.preventDefault();
    const data = {
      type: f.type, date: f.date || todayStr(), time: f.time || '', title: f.title.trim(), notes: f.notes,
      amount: ty.amount ? parseAmount(f.amount) : null, validUntil: f.type === 'offer' ? f.validUntil : '',
      tradeId: f.tradeId || null, personId: f.personId || '', waiting: !!f.waiting, expectedBy: f.waiting ? f.expectedBy : '',
      cal: f.type === 'appointment' && !!f.cal,
    };
    let item;
    if (entry) {
      if (!data.waiting) data.closedAt = null;
      item = store.update('entries', entry.id, data);
    } else {
      item = store.addEntry(company.id, data, { closeOpen: closeOthers && openOthers.length > 0 });
    }
    for (const file of files) await store.addDocument(file, { companyId: company.id, tradeId: data.tradeId, entryId: item.id });
    close(item);
  };
  const del = async () => {
    close();
    if (await confirmDialog(t('entry.confirmDelete'))) store.remove('entries', entry.id);
  };
  const companyTrades = (company.tradeIds || []).map((id) => store.get('trades', id)).filter(Boolean);
  const people = store.peopleOf(company);

  return html`<form onSubmit=${save}>
    <${Dialog} wide title=${(entry ? t('entry.edit') : t('entry.new')) + ' · ' + company.name} onClose=${() => close()}
      footer=${html`<${Footer} onCancel=${() => close()} onDelete=${entry && del} />`}>
      <div class="type-picker">
        ${ENTRY_TYPES.map((x) => html`<button type="button" class=${cx('type-btn', f.type === x.id && 'on')} onClick=${() => setType(x.id)}>
          <${Icon} name=${x.icon} size=${16} /><span>${t('entry.' + x.id)}</span></button>`)}
      </div>
      <div class="form-grid">
        <${Field} label=${t('entry.title')} class="span2"><input autofocus placeholder=${t('entry.titlePh.' + f.type)} ...${val(setF, f, 'title')} /><//>
        <${Field} label=${t('common.date')}><input type="date" required ...${val(setF, f, 'date')} /><//>
        <${Field} label=${t('common.time')}><input type="time" ...${val(setF, f, 'time')} /><//>
        ${ty.amount && html`<${Field} label=${t('entry.amount')}><input inputmode="decimal" placeholder="0,00" ...${val(setF, f, 'amount')} /><//>`}
        ${f.type === 'offer' && html`<${Field} label=${t('entry.validUntil')}><input type="date" ...${val(setF, f, 'validUntil')} /><//>`}
        ${people.length > 0 && html`<${Field} label=${t('entry.person')}>
          <select value=${f.personId || ''} onChange=${(e) => setF({ ...f, personId: e.target.value })}>
            <option value="">${t('common.none')}</option>
            ${people.map((p) => html`<option value=${p.id}>${p.name}${p.role ? ' · ' + p.role : ''}</option>`)}
          </select><//>`}
        ${companyTrades.length > 1 && html`<${Field} label=${t('common.trade')}>
          <select value=${f.tradeId || ''} onChange=${(e) => setF({ ...f, tradeId: e.target.value || null })}>
            ${companyTrades.map((tr) => html`<option value=${tr.id}>${tr.name}</option>`)}
          </select><//>`}
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
        ${f.type === 'appointment' && calendarOn() && html`<${CalCheck} checked=${!!f.cal} onChange=${(v) => setF({ ...f, cal: v })} />`}
        <div class="span2 waiting-box">
          <label class="check"><input type="checkbox" checked=${f.waiting} onChange=${(e) => setF({ ...f, waiting: e.target.checked, expectedBy: f.expectedBy || addDays(todayStr(), 7) })} />
            <${Icon} name="clock" size=${14} /> ${t('entry.waiting')}</label>
          ${f.waiting && html`<label class="inline-field">${t('entry.expectedBy')} <input type="date" ...${val(setF, f, 'expectedBy')} /></label>`}
        </div>
        ${!entry && openOthers.length > 0 && html`<label class="check span2">
          <input type="checkbox" checked=${closeOthers} onChange=${(e) => setCloseOthers(e.target.checked)} />
          ${t('entry.closesOpen', { n: openOthers.length })}</label>`}
        <div class="span2">
          <${Btn} small icon="upload" label=${t('entry.attach')} onClick=${async () => setFiles([...files, ...(await pickFiles())])} />
          ${files.map((file, i) => html`<span class="chip">${file.name} <small>${fileSize(file.size)}</small>
            <button type="button" class="icon-btn" onClick=${() => setFiles(files.filter((_, j) => j !== i))}><${Icon} name="x" size=${12} /></button></span>`)}
        </div>
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Todo                                                                */
/* ------------------------------------------------------------------ */

export const editTodo = (id, defaults = {}) =>
  openModal((close) => html`<${TodoForm} todo=${id && store.get('todos', id)} defaults=${defaults} close=${close} />`);

/** "Put it in the shared calendar" checkbox (only when a calendar is chosen in Settings). */
function CalCheck({ checked, onChange, disabled, hint }) {
  return html`<label class="check span2 cal-check">
    <input type="checkbox" checked=${checked} disabled=${disabled} onChange=${(e) => onChange(e.target.checked)} />
    <${Icon} name="calendar" size=${14} /> ${t('cal.putInCalendar', { name: sync.calendar?.name || '' })}
    ${hint && html`<span class="muted small"> · ${hint}</span>`}
  </label>`;
}

const DUE_SHORTCUTS = [['tomorrow', 1], ['in3', 3], ['week', 7], ['twoWeeks', 14]];

function TodoForm({ todo, defaults, close }) {
  const [f, setF] = useState(() => {
    if (todo) return { personId: '', time: '', ...todo };
    const d = { title: '', notes: '', due: '', time: '', assignee: 'me', tradeId: null, companyId: null, personId: '', done: false,
      cal: store.getState().settings.calTodos === true, ...defaults };
    if (d.companyId && !d.personId) d.personId = store.likelyPerson(d.companyId);
    return d;
  });
  const people = store.peopleOf(store.get('companies', f.companyId));
  const save = (e) => {
    e.preventDefault();
    if (!f.title.trim()) return;
    const data = { title: f.title.trim(), notes: f.notes, due: f.due, time: f.due ? f.time || '' : '', assignee: f.assignee, tradeId: f.tradeId || null, companyId: f.companyId || null,
      personId: f.companyId && people.some((p) => p.id === f.personId) ? f.personId : '', cal: !!f.cal, done: !!f.done, doneAt: f.done ? (todo?.doneAt || new Date().toISOString()) : null };
    close(todo ? store.update('todos', todo.id, data) : store.create('todos', data));
  };
  const del = async () => { close(); if (await confirmDialog(t('todo.confirmDelete'))) store.remove('todos', todo.id); };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${todo ? t('todo.edit') : t('todo.new')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} onDelete=${todo && del} />`}>
      <div class="form-grid">
        <${Field} label=${t('todo.title')} class="span2"><input required autofocus placeholder=${f.companyId ? t('todo.titlePhCompany') : ''} ...${val(setF, f, 'title')} /><//>
        <${Field} label=${t('todo.assignee')} class="span2" group>
          <${Segmented} value=${f.assignee} onChange=${(v) => setF({ ...f, assignee: v })} options=${ASSIGNEES.map((a) => ({ value: a, label: personName(a) }))} />
        <//>
        <div class="span2 due-row">
          <${Field} label=${t('todo.due')}><input type="date" ...${val(setF, f, 'due')} /><//>
          <${Field} label=${t('todo.time')}><input type="time" disabled=${!f.due} ...${val(setF, f, 'time')} /><//>
        </div>
        <div class="chip-select span2 due-shortcuts">
          ${DUE_SHORTCUTS.map(([k, n]) => html`<button type="button" key=${k} class=${cx('chip', f.due === addDays(todayStr(), n) && 'on')}
            onClick=${() => setF({ ...f, due: addDays(todayStr(), n) })}>${t('todo.dueIn.' + k)}</button>`)}
          ${f.due && html`<button type="button" class="chip" onClick=${() => setF({ ...f, due: '', time: '' })}><${Icon} name="x" size=${11} />${t('todo.noDue')}</button>`}
        </div>
        <${Field} label=${t('common.trade')}><${TradeSelect} value=${f.tradeId} onChange=${(v) => setF({ ...f, tradeId: v, companyId: null, personId: '' })} /><//>
        <${Field} label=${t('common.company')}><${CompanySelect} value=${f.companyId} tradeId=${f.tradeId}
          onChange=${(v) => setF({ ...f, companyId: v, personId: v ? store.likelyPerson(v) : '' })} /><//>
        ${people.length > 0 && html`<${Field} label=${t('todo.person')} class="span2">
          <select value=${f.personId || ''} onChange=${(e) => setF({ ...f, personId: e.target.value })}>
            <option value="">${t('common.none')}</option>
            ${people.map((p) => html`<option value=${p.id}>${p.name}${p.role ? ' · ' + p.role : ''}${p.phone ? ' · ' + p.phone : ''}</option>`)}
          </select><//>`}
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
        ${calendarOn() && html`<${CalCheck} checked=${!!f.cal} disabled=${!f.due} hint=${!f.due ? t('cal.needsDate') : ''} onChange=${(v) => setF({ ...f, cal: v })} />`}
        ${!calendarOn() && f.due && f.title.trim() && html`<div class="span2"><${Btn} small icon="calendar" label=${t('todo.addToCalendar')} title=${t('todo.calendarHint')}
          href=${googleCalendarUrl(store.todoEvent({ ...f, id: todo?.id || '' }))} target="_blank" /></div>`}
        ${todo && html`<label class="check span2"><input type="checkbox" checked=${f.done} onChange=${(e) => setF({ ...f, done: e.target.checked })} /> ${t('todo.done')}</label>`}
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Contact person                                                      */
/* ------------------------------------------------------------------ */

export const editContact = (id, defaults = {}) =>
  openModal((close) => html`<${ContactForm} contact=${id && store.get('contacts', id)} defaults=${defaults} close=${close} />`);

function ContactForm({ contact, defaults, close }) {
  const blank = { name: '', category: '', role: '', org: '', person: '', number: '', phone: '', email: '', website: '', address: '', notes: '' };
  const [f, setF] = useState(() => ({ ...blank, ...(contact || defaults) }));
  const general = !!f.category;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return;
    const data = {
      name: f.name.trim(), category: f.category || '', role: f.role.trim(), org: f.org.trim(), person: f.person.trim(), number: f.number.trim(),
      phone: f.phone.trim(), email: f.email.trim().toLowerCase(), website: f.website.trim(), address: f.address.trim(), notes: f.notes,
    };
    close(contact ? store.update('contacts', contact.id, data) : store.create('contacts', data));
  };
  const del = async () => { close(); if (await confirmDialog(t('contact.confirmDelete', { name: contact.name }))) store.remove('contacts', contact.id); };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${contact ? t('contact.edit') : t('contact.new')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} onDelete=${contact && del} />`}>
      <div class="form-grid">
        <${Field} label=${general ? t('general.name') : t('contact.name')} class="span2"><input required autofocus placeholder=${general ? t('general.namePh') : ''} ...${val(setF, f, 'name')} /><//>
        <${Field} label=${t('general.category')} class="span2" hint=${t('general.categoryHint')}>
          <select value=${f.category || ''} onChange=${(e) => setF({ ...f, category: e.target.value })}>
            <option value="">${t('general.noCategory')}</option>
            ${CONTACT_CATEGORIES.map((c) => html`<option value=${c.id}>${t('gcat.' + c.id)}</option>`)}
          </select>
        <//>
        ${general && html`<${Field} label=${t('general.number')} class="span2"><input placeholder=${t('general.numberPh')} ...${val(setF, f, 'number')} /><//>`}
        ${general
          ? html`<${Field} label=${t('general.person')} class="span2"><input ...${val(setF, f, 'person')} /><//>`
          : html`<${Field} label=${t('contact.role')}><input placeholder=${t('contact.rolePh')} ...${val(setF, f, 'role')} /><//>
                 <${Field} label=${t('contact.org')}><input ...${val(setF, f, 'org')} /><//>`}
        <${Field} label=${t('contact.phone')}><input type="tel" ...${val(setF, f, 'phone')} /><//>
        <${Field} label=${t('contact.email')}><input type="email" ...${val(setF, f, 'email')} /><//>
        <${Field} label=${t('company.website')} class="span2"><input inputmode="url" placeholder="www.…" ...${val(setF, f, 'website')} /><//>
        <${Field} label=${t('company.address')} class="span2"><input ...${val(setF, f, 'address')} /><//>
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Trade                                                               */
/* ------------------------------------------------------------------ */

export const editTrade = (id) =>
  openModal((close) => html`<${TradeForm} trade=${id && store.get('trades', id)} close=${close} />`);

function TradeForm({ trade, close }) {
  const [f, setF] = useState(() => trade ? { ...trade, budget: trade.budget ?? '' } : { name: '', icon: 'tools', color: TRADE_COLORS[store.list('trades').length % TRADE_COLORS.length], status: 'planning', budget: '', notes: '' });
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return;
    const data = { name: f.name.trim(), icon: f.icon, color: f.color, status: f.status, budget: parseAmount(f.budget), notes: f.notes };
    const item = trade ? store.update('trades', trade.id, data) : store.create('trades', { ...data, order: store.list('trades').length });
    close(item);
    if (!trade) go('/trade/' + item.id);
  };
  const del = async () => {
    close();
    if (await confirmDialog(t('trade.confirmDelete', { name: trade.name }))) {
      for (const c of store.companiesOfTrade(trade.id)) store.update('companies', c.id, { tradeIds: c.tradeIds.filter((x) => x !== trade.id) });
      store.remove('trades', trade.id);
      go('/home');
    }
  };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${trade ? t('trade.edit') : t('trade.new')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} onDelete=${trade && del} />`}>
      <div class="form-grid">
        <${Field} label=${t('trade.name')} class="span2"><input required autofocus ...${val(setF, f, 'name')} /><//>
        <${Field} label=${t('trade.icon')} class="span2" group>
          <div class="icon-picker">${TRADE_ICONS.map((i) => html`<button type="button" class=${cx('icon-btn', f.icon === i && 'on')} onClick=${() => setF({ ...f, icon: i })} style=${f.icon === i ? `color:${f.color}` : ''}><${Icon} name=${i} size=${18} /></button>`)}</div>
        <//>
        <${Field} label=${t('trade.color')} class="span2" group>
          <div class="color-picker">${TRADE_COLORS.map((c) => html`<button type="button" class=${cx('swatch', f.color === c && 'on')} style=${`background:${c}`} onClick=${() => setF({ ...f, color: c })} aria-label=${c}></button>`)}</div>
        <//>
        <${Field} label=${t('trade.status')}>
          <select value=${f.status} onChange=${(e) => setF({ ...f, status: e.target.value })}>${TRADE_STATUS.map((s) => html`<option value=${s}>${t('tstatus.' + s)}</option>`)}</select>
        <//>
        <${Field} label=${t('trade.budget')}><input inputmode="decimal" ...${val(setF, f, 'budget')} /><//>
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Document metadata                                                   */
/* ------------------------------------------------------------------ */

export const editDocument = (id) =>
  openModal((close) => html`<${DocForm} doc=${store.get('documents', id)} close=${close} />`);

function DocForm({ doc, close }) {
  const [f, setF] = useState({ ...doc, tags: doc.tags || [], date: store.itemDate(doc), dateSource: doc.dateSource || '' });
  const [draft, setDraft] = useState('');
  const [reading, setReading] = useState(false);
  const known = store.tagNames('documents');
  const readDate = async () => {
    setReading(true);
    try {
      const found = await readFileDate(await getDocumentBlob(doc));
      if (!found) toast(t('docs.noDate'));
      else {
        setF((prev) => ({ ...prev, date: found.date, dateSource: found.source }));
        toast(found.source === 'file' ? t('docs.dateFound', { d: fmtDate(found.date) }) : t('docs.dateModified', { d: fmtDate(found.date) }));
      }
    } catch { toast(t('docs.missing')); }
    setReading(false);
  };
  const save = (e) => {
    e.preventDefault();
    close(store.update('documents', doc.id, {
      name: f.name.trim() || doc.name, tradeId: f.tradeId || null, companyId: f.companyId || null,
      contactId: f.contactId || null, tags: withDraft(f.tags, draft, known), notes: f.notes || '',
      date: f.date || store.itemDate(doc), dateSource: f.dateSource || '',
    }));
  };
  const del = async () => { close(); if (await confirmDialog(t('docs.confirmDelete', { name: doc.name }))) { store.remove('documents', doc.id); toast(t('common.deleted')); } };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${t('docs.edit')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} onDelete=${del} />`}>
      <div class="form-grid">
        <${Field} label=${t('docs.name')} class="span2"><input required ...${val(setF, f, 'name')} /><//>
        <${Field} label=${t('docs.date')} group hint=${t('docs.dateHint') + ' ' + t('docs.uploadedOn', { d: fmtDate(doc.createdAt) }) + '.'}>
          <div class="input-with-btn">
            <input type="date" value=${f.date} onInput=${(e) => setF({ ...f, date: e.target.value, dateSource: 'manual' })} aria-label=${t('docs.date')} />
            <${Btn} small kind="ghost" icon="sparkle" title=${t('docs.readDate')} label=${t('docs.readDateShort')} disabled=${reading} onClick=${readDate} />
          </div>
        <//>
        <${Field} label=${t('common.trade')}><${TradeSelect} value=${f.tradeId} onChange=${(v) => setF({ ...f, tradeId: v })} /><//>
        <${Field} label=${t('common.company')} class="span2" hint=${!f.companyId && !f.contactId ? t('docs.internalHint') : ''}><${CompanySelect} value=${f.companyId} onChange=${(v) => setF({ ...f, companyId: v })} /><//>
        ${(store.generalContacts().length > 0 || f.contactId) && html`<${Field} label=${t('docs.general')} class="span2" hint=${t('docs.generalHint')}>
          <${GeneralSelect} value=${f.contactId} onChange=${(v) => setF({ ...f, contactId: v })} />
        <//>`}
        <${Field} label=${t('tags.label')} class="span2" group hint=${t('tags.hint')}>
          <${TagInput} value=${f.tags} onChange=${(tags) => setF({ ...f, tags })} draft=${draft} setDraft=${setDraft} known=${known} suggestions=${tagSuggestions('documents')} />
        <//>
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="2" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Photo folder                                                        */
/* ------------------------------------------------------------------ */

/** New or existing photo folder. `defaults`: { tradeIds, companyIds, tags }. A new one opens afterwards. */
export const editAlbum = (id, defaults = {}) =>
  openModal((close) => html`<${AlbumForm} album=${id && store.get('albums', id)} defaults=${defaults} close=${close} />`);

function AlbumForm({ album, defaults, close }) {
  const [f, setF] = useState(album
    ? { ...album, tradeIds: album.tradeIds || [], companyIds: album.companyIds || [], tags: album.tags || [], date: album.date || '' }
    : { title: '', date: todayStr(), notes: '', tradeIds: defaults.tradeIds || [], companyIds: defaults.companyIds || [], tags: defaults.tags || [] });
  const [draft, setDraft] = useState('');
  const known = store.tagNames('albums');
  const toggleTrade = (id) => setF({ ...f, tradeIds: f.tradeIds.includes(id) ? f.tradeIds.filter((x) => x !== id) : [...f.tradeIds, id] });
  const companies = store.list('companies').sort((a, b) => a.name.localeCompare(b.name));
  const save = (e) => {
    e.preventDefault();
    const data = {
      title: f.title.trim(), date: f.date || '', notes: (f.notes || '').trim(), tradeIds: f.tradeIds,
      companyIds: f.companyIds.filter((id) => store.get('companies', id)), tags: withDraft(f.tags, draft, known),
    };
    if (album) { close(store.update('albums', album.id, data)); return; }
    const created = store.create('albums', { ...data, coverId: null });
    close(created);
    go('/album/' + created.id);
  };
  const del = album && (async () => {
    const n = store.photosOf(album.id).length;
    close();
    if (await confirmDialog(t('photos.confirmDeleteAlbum', { name: album.title, n }))) { store.remove('albums', album.id); go('/photos'); toast(t('common.deleted')); }
  });
  return html`<form onSubmit=${save}>
    <${Dialog} wide title=${album ? t('photos.editAlbum') : t('photos.newAlbum')} onClose=${() => close()}
      footer=${html`<${Footer} onCancel=${() => close()} onDelete=${del} />`}>
      <div class="form-grid">
        <${Field} label=${t('photos.title')} class="span2"><input required autofocus placeholder=${t('photos.titlePh')} ...${val(setF, f, 'title')} /><//>
        <${Field} label=${t('common.date')} hint=${t('photos.dateHint')}><input type="date" ...${val(setF, f, 'date')} /><//>
        <${Field} label=${t('company.trades')} class="span2" group>
          <div class="chip-select">
            ${store.tradesSorted().map((tr) => html`<button type="button" class=${cx('chip', f.tradeIds.includes(tr.id) && 'on')} onClick=${() => toggleTrade(tr.id)}>
              <span class="dot" style=${`background:${tr.color}`}></span>${tr.name}</button>`)}
          </div>
        <//>
        ${companies.length > 0 && html`<${Field} label=${t('photos.companies')} class="span2" group hint=${t('photos.companiesHint')}>
          <div class="chip-select">
            ${f.companyIds.map((id) => store.get('companies', id)).filter(Boolean).map((c) => html`<button type="button" class="chip on" key=${c.id}
              title=${t('common.delete')} onClick=${() => setF({ ...f, companyIds: f.companyIds.filter((x) => x !== c.id) })}>
              <${Icon} name="building" size=${11} />${c.name}<${Icon} name="x" size=${11} /></button>`)}
            <select class="select-sm" value="" aria-label=${t('photos.addCompany')}
              onChange=${(e) => { const id = e.target.value; e.target.value = ''; if (id) setF({ ...f, companyIds: [...f.companyIds, id] }); }}>
              <option value="">${t('photos.addCompany')}</option>
              ${companies.filter((c) => !f.companyIds.includes(c.id)).map((c) => html`<option value=${c.id}>${c.name}</option>`)}
            </select>
          </div>
        <//>`}
        <${Field} label=${t('tags.label')} class="span2" group hint=${t('tags.hint')}>
          <${TagInput} value=${f.tags} onChange=${(tags) => setF({ ...f, tags })} draft=${draft} setDraft=${setDraft} known=${known} suggestions=${tagSuggestions('albums')} />
        <//>
        <${Field} label=${t('photos.description')} class="span2"><textarea rows="3" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}

/** Tags of one photo (e.g. the room or what it shows). */
export const editPhotoTags = (id) =>
  openModal((close) => html`<${PhotoTagsForm} photo=${store.get('photos', id)} close=${close} />`);

function PhotoTagsForm({ photo, close }) {
  const [tags, setTags] = useState(photo.tags || []);
  const [draft, setDraft] = useState('');
  const known = store.tagNames('photos');
  const save = (e) => { e.preventDefault(); close(store.update('photos', photo.id, { tags: withDraft(tags, draft, known) })); };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${t('photos.tagsTitle')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} />`}>
      <${Field} label=${t('tags.label')} group hint=${t('photos.tagsHint')}>
        <${TagInput} value=${tags} onChange=${setTags} draft=${draft} setDraft=${setDraft} known=${known} suggestions=${tagSuggestions('photos')} />
      <//>
    <//>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Link                                                                */
/* ------------------------------------------------------------------ */

export const editLink = (id, defaults = {}) =>
  openModal((close) => html`<${LinkForm} link=${id && store.get('links', id)} defaults=${defaults} close=${close} />`);

function LinkForm({ link, defaults, close }) {
  const [f, setF] = useState(() => ({ url: '', title: '', tradeId: null, notes: '', tags: [], ...(link || defaults) }));
  const [draft, setDraft] = useState('');
  const known = store.tagNames('links');
  const save = (e) => {
    e.preventDefault();
    const url = normalizeUrl(f.url.trim());
    if (!url) return;
    const data = { url, title: f.title.trim(), tradeId: f.tradeId || null, notes: f.notes || '', tags: withDraft(f.tags || [], draft, known) };
    close(link ? store.update('links', link.id, data) : store.create('links', data));
  };
  const del = async () => { close(); if (await confirmDialog(t('links.confirmDelete', { name: link.title || hostOf(link.url) }))) { store.remove('links', link.id); toast(t('common.deleted')); } };
  return html`<form onSubmit=${save}>
    <${Dialog} title=${link ? t('links.edit') : t('links.new')} onClose=${() => close()} footer=${html`<${Footer} onCancel=${() => close()} onDelete=${link && del} />`}>
      <div class="form-grid">
        <${Field} label=${t('links.url')} class="span2"><input required autofocus=${!link} inputmode="url" autocapitalize="off" placeholder="https://…" ...${val(setF, f, 'url')} /><//>
        <${Field} label=${t('links.title')} class="span2"><input placeholder=${hostOf(f.url) || t('links.titlePh')} ...${val(setF, f, 'title')} /><//>
        <${Field} label=${t('tags.label')} class="span2" group hint=${t('tags.hint')}>
          <${TagInput} value=${f.tags || []} onChange=${(tags) => setF({ ...f, tags })} draft=${draft} setDraft=${setDraft} known=${known} suggestions=${tagSuggestions('links')} />
        <//>
        <${Field} label=${t('common.trade')} class="span2"><${TradeSelect} value=${f.tradeId} onChange=${(v) => setF({ ...f, tradeId: v })} /><//>
        <${Field} label=${t('common.notes')} class="span2"><textarea rows="2" ...${val(setF, f, 'notes')}></textarea><//>
      </div>
    <//>
  </form>`;
}
