// Small building blocks shared by all views.
import { html } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, personName } from '../i18n.js';
import * as store from '../store.js';
import { go, back, currentRoute, DETAIL_VIEWS } from '../router.js';
import { openModal, toast, requestCloseModal } from '../ui.js';
import { cx, telHref, mailtoHref, normalizeUrl, hostOf, copyText } from '../utils.js';
import { getDocumentBlob } from '../sync.js';

export function ViewHeader({ title, icon, iconColor, subtitle, actions }) {
  const showBack = DETAIL_VIEWS.has(currentRoute().view);
  return html`<header class="view-header">
    ${showBack && html`<button class="icon-btn back-btn mobile-only" onClick=${back} aria-label=${t('common.back')}><${Icon} name="back" size=${20} /></button>`}
    ${icon && html`<span class="view-icon" style=${iconColor ? `color:${iconColor}` : ''}><${Icon} name=${icon} size=${22} /></span>`}
    <div class="view-titles">
      <h1>${title}</h1>
      ${subtitle && html`<div class="view-sub">${subtitle}</div>`}
    </div>
    <div class="view-actions">${actions}</div>
  </header>`;
}

export function Btn({ icon, label, onClick, kind = 'secondary', title, href, target, type = 'button', disabled, small }) {
  const cls = cx('btn', 'btn-' + kind, small && 'btn-sm', !label && 'btn-icon');
  const inner = html`${icon && html`<${Icon} name=${icon} size=${small ? 14 : 16} />`}${label && html`<span>${label}</span>`}`;
  if (href) return html`<a class=${cls} href=${href} target=${target} rel=${target ? 'noopener' : undefined} title=${title || label} aria-label=${title || label} onClick=${onClick}>${inner}</a>`;
  return html`<button class=${cls} type=${type} onClick=${onClick} title=${title || label} aria-label=${title || label} disabled=${disabled}>${inner}</button>`;
}

export function Section({ title, count, actions, children, class: cls }) {
  return html`<section class=${cx('section', cls)}>
    <div class="section-head">
      <h2>${title}${count != null && html` <span class="count">${count}</span>`}</h2>
      <div class="section-actions">${actions}</div>
    </div>
    ${children}
  </section>`;
}

export function Empty({ icon = 'box', text, action }) {
  return html`<div class="empty"><${Icon} name=${icon} size=${28} /><p>${text}</p>${action}</div>`;
}

export function StatusPill({ status, kind = 'c' }) {
  const s = status || (kind === 'c' ? 'new' : 'planning');
  return html`<span class=${`pill ${kind}st-${s}`}><span class="dot"></span>${t((kind === 'c' ? 'cstatus.' : 'tstatus.') + s)}</span>`;
}

export function TradeChip({ id, link = true }) {
  const tr = store.get('trades', id);
  if (!tr) return null;
  const inner = html`<span class="dot" style=${`background:${tr.color}`}></span>${tr.name}`;
  return link
    ? html`<a class="chip" href=${'#/trade/' + tr.id} onClick=${(e) => e.stopPropagation()}>${inner}</a>`
    : html`<span class="chip">${inner}</span>`;
}

export function Segmented({ value, options, onChange, small }) {
  return html`<div class=${cx('segmented', small && 'segmented-sm')} role="tablist">
    ${options.map((o) => html`<button type="button" role="tab" aria-selected=${value === o.value}
      class=${cx(value === o.value && 'active')} onClick=${() => onChange(o.value)} title=${o.label}>
      ${o.swatch && html`<span class="seg-swatch" style=${{ background: o.swatch }}></span>`}${o.icon && html`<${Icon} name=${o.icon} size=${14} />`}${o.label && html`<span>${o.label}</span>`}
      ${o.count ? html`<span class="count">${o.count}</span>` : null}
    </button>`)}
  </div>`;
}

/** Labelled form field. Use `group` when it wraps several buttons (a <label> would click the first one). */
export function Field({ label, hint, children, class: cls, group }) {
  const inner = html`<span class="field-label">${label}</span>${children}${hint && html`<span class="hint">${hint}</span>`}`;
  return group
    ? html`<div class=${cx('field', cls)} role="group" aria-label=${label}>${inner}</div>`
    : html`<label class=${cx('field', cls)}>${inner}</label>`;
}

export function Avatar({ name, color }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return html`<span class="avatar" style=${color ? `background:${color}` : ''}>${initials}</span>`;
}

/** Call / mail / website buttons. */
export function ContactActions({ phones = [], emails = [], website, small = true }) {
  return html`<span class="contact-actions">
    ${phones[0] && html`<${Btn} small=${small} kind="ghost" icon="phone" href=${telHref(phones[0])} title=${t('common.call') + ' ' + phones[0]} onClick=${(e) => e.stopPropagation()} />`}
    ${emails[0] && html`<${Btn} small=${small} kind="ghost" icon="mail" href=${mailtoHref(emails[0])} title=${emails[0]} onClick=${(e) => e.stopPropagation()} />`}
    ${website && html`<${Btn} small=${small} kind="ghost" icon="globe" href=${normalizeUrl(website)} target="_blank" title=${hostOf(website)} onClick=${(e) => e.stopPropagation()} />`}
  </span>`;
}

export function Dialog({ title, children, footer, onClose, wide }) {
  return html`<div class=${cx('dialog', wide && 'dialog-wide')} role="dialog" aria-modal="true" aria-label=${title}>
    <div class="dialog-head"><h2>${title}</h2><button type="button" class="icon-btn" onClick=${() => requestCloseModal(() => onClose())} aria-label=${t('common.close')}><${Icon} name="x" /></button></div>
    <div class="dialog-body">${children}</div>
    ${footer && html`<div class="dialog-foot">${footer}</div>`}
  </div>`;
}

export function confirmDialog(text, { danger = true, ok } = {}) {
  return openModal((close) => html`<${Dialog} title=${t('common.confirm')} onClose=${() => close(false)}
      footer=${html`<${Btn} label=${t('common.cancel')} onClick=${() => close(false)} />
                    <${Btn} kind=${danger ? 'danger' : 'primary'} label=${ok || t('common.delete')} onClick=${() => close(true)} />`}>
      <p>${text}</p>
    <//>`);
}

/** Share a note/todo/etc: to partner by e-mail, system share sheet (Android), any e-mail, or copy. */
export function shareText({ title, text }) {
  const s = store.getState().settings;
  const subject = 'Project HMW: ' + title;
  const canShare = !!navigator.share;
  return openModal((close) => html`<${Dialog} title=${t('share.title')} onClose=${() => close()}>
    <pre class="share-preview">${title}${text ? '\n\n' + text : ''}</pre>
    <div class="menu-list">
      ${s.partnerEmail && html`<a class="menu-item" href=${mailtoHref(s.partnerEmail, subject, text)} onClick=${() => close()}>
        <${Icon} name="mail" /><span>${t('share.toPartner', { name: personName('partner') })}</span></a>`}
      ${canShare && html`<button class="menu-item" onClick=${async () => { try { await navigator.share({ title: subject, text }); } catch {} close(); }}>
        <${Icon} name="share" /><span>${t('share.system')}</span></button>`}
      <a class="menu-item" href=${mailtoHref('', subject, text)} onClick=${() => close()}><${Icon} name="send" /><span>${t('share.email')}</span></a>
      <button class="menu-item" onClick=${async () => { const ok = await copyText(title + (text ? '\n\n' + text : '')); toast(ok ? t('share.copied') : t('common.error')); close(); }}>
        <${Icon} name="copy" /><span>${t('share.copy')}</span></button>
    </div>
    ${!s.partnerEmail && html`<p class="hint">${t('share.setPartner')} <a href="#/settings" onClick=${() => close()}>${t('nav.settings')}</a></p>`}
  <//>`);
}

/** Open an uploaded document (new tab on desktop; download where tabs can't show it). */
export async function openDocument(doc, { download: forceDownload = false } = {}) {
  let blob = null;
  try { blob = await getDocumentBlob(doc); } catch (e) { console.warn(e); }
  if (!blob) { toast(t('docs.missing')); return; }
  const url = URL.createObjectURL(blob);
  const canView = /^(image\/|application\/pdf|text\/)/.test(doc.mime || blob.type || '');
  if (!forceDownload && canView) {
    const w = window.open(url, '_blank');
    if (w) { setTimeout(() => URL.revokeObjectURL(url), 60000); return; }
  }
  const a = document.createElement('a');
  a.href = url; a.download = doc.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const docIcon = (doc) => (/^image\//.test(doc.mime) ? 'image' : 'file');

/** Clickable row used in lists. */
export function Row({ onClick, href, children, class: cls }) {
  if (href) return html`<a class=${cx('row', cls)} href=${href}>${children}</a>`;
  return html`<div class=${cx('row', cls, onClick && 'clickable')} onClick=${onClick} role=${onClick ? 'button' : undefined} tabindex=${onClick ? 0 : undefined}
    onKeyDown=${onClick ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onClick(e); } : undefined}>${children}</div>`;
}

export const goTo = (path) => () => go(path);
