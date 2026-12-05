// "General": everything about the flat that isn't the renovation – property
// management, insurance, utilities, authorities, bank … Each entry is a contact
// with a category, a customer/contract/policy number and its own documents.
import { html, useState } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { toast } from '../ui.js';
import { CONTACT_CATEGORIES } from '../model.js';
import { matches, telHref, mailtoHref, normalizeUrl, hostOf, copyText } from '../utils.js';
import { ViewHeader, Empty, Btn, ContactActions } from '../components/common.js';
import { editContact } from '../components/forms.js';
import { DocList, UploadButton } from './docs.js';

function GeneralCard({ c }) {
  const docs = store.docsOfContact(c.id);
  const copy = async () => { await copyText(c.number); toast(t('general.numberCopied')); };
  return html`<div class="card general-card">
    <div class="general-head">
      <div class="grow">
        <div class="strong general-name">${c.name}</div>
        ${(c.person || c.role) && html`<div class="muted small">${[c.person, c.role].filter(Boolean).join(' · ')}</div>`}
      </div>
      <${ContactActions} phones=${c.phone ? [c.phone] : []} emails=${c.email ? [c.email] : []} website=${c.website} />
      <${Btn} small kind="ghost" icon="edit" title=${t('common.edit')} onClick=${() => editContact(c.id)} />
    </div>
    ${c.number && html`<button type="button" class="general-number" onClick=${copy} title=${t('general.copyNumber')}>
      <span class="muted small">${t('general.numberShort')}</span><span class="mono">${c.number}</span><${Icon} name="copy" size=${13} />
    </button>`}
    <div class="general-lines small">
      ${c.phone && html`<a href=${telHref(c.phone)}><${Icon} name="phone" size=${13} />${c.phone}</a>`}
      ${c.email && html`<a href=${mailtoHref(c.email)}><${Icon} name="mail" size=${13} />${c.email}</a>`}
      ${c.website && html`<a href=${normalizeUrl(c.website)} target="_blank" rel="noopener"><${Icon} name="globe" size=${13} />${hostOf(c.website)}</a>`}
      ${c.address && html`<span><${Icon} name="pin" size=${13} />${c.address}</span>`}
    </div>
    ${c.notes && html`<p class="general-notes small">${c.notes}</p>`}
    <div class="general-docs">
      <div class="general-docs-head muted small"><${Icon} name="docs" size=${13} />${t('nav.docs')} ${docs.length > 0 && html`<span class="count">${docs.length}</span>`}
        <span class="grow"></span><${UploadButton} small links=${{ contactId: c.id }} /></div>
      ${docs.length > 0 && html`<${DocList} docs=${docs} compact />`}
    </div>
  </div>`;
}

export function GeneralView() {
  const [q, setQ] = useState('');
  const all = store.generalContacts();
  const shown = all.filter((c) => matches(q, c.name, c.person, c.role, c.number, c.phone, c.email, c.website, c.notes, t('gcat.' + c.category)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const sections = CONTACT_CATEGORIES.map((cat) => ({ cat, items: shown.filter((c) => c.category === cat.id) })).filter((s) => s.items.length);
  const add = (category) => editContact(null, { category });

  return html`<div class="view">
    <${ViewHeader} title=${t('nav.general')} icon="key" subtitle=${t('general.subtitle')}
      actions=${html`<${Btn} kind="primary" icon="plus" label=${t('general.new')} onClick=${() => add('management')} />`} />
    ${all.length === 0
      ? html`<${Empty} icon="key" text=${t('general.empty')} action=${html`<div class="chip-select center">
          ${CONTACT_CATEGORIES.map((c) => html`<button type="button" class="chip" onClick=${() => add(c.id)}><${Icon} name=${c.icon} size=${12} />${t('gcat.' + c.id)}</button>`)}
        </div>`} />`
      : html`
        <div class="toolbar"><div class="search-input"><${Icon} name="search" size=${14} /><input value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${t('common.search')} /></div></div>
        ${sections.length === 0 && html`<p class="muted pad">${t('palette.noResults')}</p>`}
        ${sections.map(({ cat, items }) => html`<section class="section general-section" key=${cat.id}>
          <div class="section-head">
            <h2><${Icon} name=${cat.icon} size=${15} /> ${t('gcat.' + cat.id)} <span class="count">${items.length}</span></h2>
            <div class="section-actions"><${Btn} small kind="ghost" icon="plus" title=${t('general.new')} onClick=${() => add(cat.id)} /></div>
          </div>
          <div class="general-grid">${items.map((c) => html`<${GeneralCard} key=${c.id} c=${c} />`)}</div>
        </section>`)}
        <p class="hint pad">${t('general.hint')}</p>`}
  </div>`;
}
