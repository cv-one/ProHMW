// Directory: people (property management, architect, …) and all companies,
// with tap-to-call and tap-to-mail.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { go } from '../router.js';
import { matches, telHref, mailtoHref } from '../utils.js';
import { ViewHeader, Empty, Btn, Segmented, Avatar, ContactActions, TradeChip } from '../components/common.js';
import { editContact } from '../components/forms.js';

export function ContactsView() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const people = store.list('contacts').map((p) => ({
    kind: 'person', id: p.id, name: p.name, sub: [p.category && t('gcat.' + p.category), p.person, p.role, p.org].filter(Boolean).join(' · '),
    phones: p.phone ? [p.phone] : [], emails: p.email ? [p.email] : [], website: p.website, search: [p.role, p.org, p.person, p.number, p.phone, p.email, p.notes],
  }));
  const companies = store.list('companies').map((c) => ({
    kind: 'company', id: c.id, name: c.name, sub: store.peopleOf(c).map((p) => p.name).join(', '), tradeIds: c.tradeIds || [],
    phones: [...(c.phones || []), ...store.peopleOf(c).map((p) => p.phone).filter(Boolean)],
    emails: [...(c.emails || []), ...store.peopleOf(c).map((p) => p.email).filter(Boolean)], website: c.website,
    search: [...store.peopleOf(c).flatMap((p) => [p.name, p.role, p.phone, p.email]), ...(c.phones || []), ...(c.emails || []), ...(c.tradeIds || []).map((id) => store.get('trades', id)?.name)],
  }));
  const rows = [...(kind !== 'company' ? people : []), ...(kind !== 'person' ? companies : [])]
    .filter((r) => matches(q, r.name, r.sub, ...r.search))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  // Group by first letter, like a phone's address book.
  const groups = [];
  for (const r of rows) {
    const letter = (r.name[0] || '#').toUpperCase();
    if (!groups.length || groups[groups.length - 1].letter !== letter) groups.push({ letter, rows: [] });
    groups[groups.length - 1].rows.push(r);
  }

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.contacts')} icon="contacts" subtitle=${t('contact.subtitle', { p: people.length, c: companies.length })}
      actions=${html`<${Btn} kind="primary" icon="plus" label=${t('contact.new')} onClick=${() => editContact(null)} />`} />
    <div class="toolbar">
      <div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div>
      <${Segmented} small value=${kind} onChange=${setKind} options=${[
        { value: 'all', label: t('common.all') }, { value: 'person', label: t('contact.people'), count: people.length }, { value: 'company', label: t('contact.companies'), count: companies.length },
      ]} />
    </div>
    ${rows.length === 0 && html`<${Empty} icon="contacts" text=${q ? t('palette.noResults') : t('contact.empty')} />`}
    ${groups.map((g) => html`<div class="letter-group">
      <div class="letter">${g.letter}</div>
      <div class="list">${g.rows.map((r) => html`<div class="row contact-row clickable" key=${r.kind + r.id} role="button" tabindex="0"
          onClick=${() => (r.kind === 'person' ? editContact(r.id) : go('/company/' + r.id))}
          onKeyDown=${(e) => e.key === 'Enter' && e.target === e.currentTarget && (r.kind === 'person' ? editContact(r.id) : go('/company/' + r.id))}>
        <${Avatar} name=${r.name} color=${r.kind === 'company' ? 'var(--bg-3)' : null} />
        <div class="contact-main">
          <div class="strong">${r.name} ${r.kind === 'company' && html`<${Icon} name="building" size=${12} />`}</div>
          <div class="muted small contact-sub">
            ${r.sub}
            ${r.phones[0] && html`<a href=${telHref(r.phones[0])} onClick=${(e) => e.stopPropagation()}>${r.phones[0]}</a>`}
            ${r.emails[0] && html`<a href=${mailtoHref(r.emails[0])} onClick=${(e) => e.stopPropagation()}>${r.emails[0]}</a>`}
            ${r.tradeIds?.map((id) => html`<${TradeChip} id=${id} />`)}
          </div>
        </div>
        <${ContactActions} phones=${r.phones} emails=${r.emails} website=${r.website} small=${false} />
      </div>`)}</div>
    </div>`)}
  </div>`;
}
