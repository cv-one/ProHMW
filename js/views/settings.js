// Settings: language, theme, people, project, data backup, sync, about.
import { html, useState, useEffect, useReducer } from '../vendor/preact-htm.js';
import { Icon } from '../icons.js';
import { t, lang, setLang, fmtDate, fmtClock, relDays, personName } from '../i18n.js';
import * as sync from '../sync.js';
import * as store from '../store.js';
import { getPrefs, setPrefs, ACCENTS, ACCENT_SWATCH, PHOTO_CACHE_MODES, photoCacheMode } from '../prefs.js';
import { mirror, mirrorPhotos, localPhotoStats, photosChanged } from '../photos.js';
import { toast, ui } from '../ui.js';
import { download, pickFiles, todayStr, fileSize, copyText, mailtoHref } from '../utils.js';
import { ViewHeader, Section, Btn, Field, Segmented, confirmDialog } from '../components/common.js';
import { applyUpdate } from '../components/layout.js';
import { UPDATE_MODES, updateMode, checkForUpdatesNow } from '../updates.js';

/** Copies the current server script (to paste into the Apps Script editor). */
async function copyScript() {
  try { const code = await (await fetch('server/Code.gs', { cache: 'no-cache' })).text(); toast((await copyText(code)) ? t('sync.scriptCopied') : t('common.error')); }
  catch { toast(t('common.error')); }
}

/** Google Drive sync: setup guide + connect form, or status + invite when connected. */
function SyncSection() {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const s = store.getState().settings;

  if (!sync.isConnected()) {
    const connect = async (e) => {
      e.preventDefault(); setBusy(true); setErr('');
      try { await sync.connect(url, key); toast(t('sync.connected')); }
      catch (ex) { setErr(sync.errorText(ex)); }
      setBusy(false);
    };
    return html`<div class="card">
      <p><strong>${t('sync.introTitle')}</strong></p>
      <p class="muted">${t('sync.intro')}</p>
      <ol class="sync-steps">
        <li>${t('sync.step1')} <${Btn} small icon="copy" label=${t('sync.copyScript')} onClick=${copyScript} /></li>
        <li>${t('sync.step2')}</li>
        <li>${t('sync.step3')}</li>
        <li>${t('sync.step4')}</li>
      </ol>
      <form class="form-grid" onSubmit=${connect}>
        <${Field} label=${t('sync.url')} class="span2"><input required type="url" placeholder="https://script.google.com/macros/s/…/exec" value=${url} onInput=${(e) => setUrl(e.target.value)} /><//>
        <${Field} label=${t('sync.key')} class="span2"><input required autocomplete="off" value=${key} onInput=${(e) => setKey(e.target.value)} /><//>
        <div class="span2"><${Btn} kind="primary" type="submit" icon="cloud" label=${busy ? t('sync.connecting') : t('sync.connect')} disabled=${busy} />
          ${err && html`<div class="error-msg">${err}</div>`}</div>
      </form>
    </div>`;
  }

  const st = sync.sync.state;
  const link = sync.inviteLink();
  const inviteBody = t('sync.inviteBody', { link, name: personName('partner') });
  const disconnect = async () => {
    if (await confirmDialog(t('sync.disconnectConfirm'), { ok: t('sync.disconnect') })) await sync.disconnect();
  };
  return html`<div class="card">
    <div class=${'sync-state ' + st}>
      <${Icon} name=${st === 'error' ? 'alert' : 'cloud'} size=${22} />
      <div>
        <strong>${st === 'error' ? t('sync.error') : st === 'syncing' ? t('sync.syncing') : st === 'offline' ? t('sync.offline') : t('sync.connectedTitle')}</strong>
        <div class="muted small">${sync.sync.lastSync ? t('sync.lastSync', { d: relDays(sync.sync.lastSync), t: fmtClock(sync.sync.lastSync) }) : ''}</div>
        ${st === 'error' && html`<div class="error-msg">${sync.errorText(sync.sync.error)}</div>`}
      </div>
    </div>
    ${sync.sync.outdated && html`<div class="card warn-card" style="margin-top:12px">
      <${Icon} name="alert" size=${16} />
      <div>
        <strong>${t('sync.outdatedTitle')}</strong>
        <p class="small">${t('sync.outdatedText')}</p>
        <ol class="sync-steps small">
          <li>${t('sync.outdatedStep1')} <${Btn} small icon="copy" label=${t('sync.copyScript')} onClick=${copyScript} /></li>
          <li>${t('sync.outdatedStep2')}</li>
          <li>${t('sync.outdatedStep3')}</li>
        </ol>
      </div>
    </div>`}
    ${!sync.sync.outdated && sync.sync.version > 0 && sync.sync.version < sync.PHOTOS_NEEDED && html`<div class="card warn-card" style="margin-top:12px">
      <${Icon} name="image" size=${16} />
      <div>
        <strong>${t('photos.updateTitle')}</strong>
        <p class="small">${t('photos.updateText')}</p>
        <ol class="sync-steps small">
          <li>${t('sync.outdatedStep1')} <${Btn} small icon="copy" label=${t('sync.copyScript')} onClick=${copyScript} /></li>
          <li>${t('sync.outdatedStep2')}</li>
          <li>${t('sync.outdatedStep3')}</li>
        </ol>
      </div>
    </div>`}
    <div class="button-row" style="margin-top:12px">
      <${Btn} icon="refresh" label=${t('sync.syncNow')} onClick=${() => sync.syncNow()} disabled=${st === 'syncing'} />
      ${sync.sync.folderUrl && html`<${Btn} icon="external" label=${t('sync.openFolder')} href=${sync.sync.folderUrl} target="_blank" />`}
    </div>
    <p style="margin-top:16px"><strong>${t('sync.inviteTitle', { name: personName('partner') })}</strong></p>
    <p class="muted">${t('sync.inviteText')}</p>
    <div class="button-row">
      <${Btn} kind="primary" icon="mail" label=${t('sync.inviteMail')} href=${mailtoHref(s.partnerEmail || '', t('sync.inviteSubject'), inviteBody)} />
      <${Btn} icon="copy" label=${t('sync.copyLink')} onClick=${async () => toast((await copyText(link)) ? t('share.copied') : t('common.error'))} />
    </div>
    <p class="hint">${t('sync.keyHint')}</p>
    <div class="button-row" style="margin-top:8px"><${Btn} kind="danger-ghost" icon="x" label=${t('sync.disconnect')} onClick=${disconnect} /></div>
  </div>`;
}

/** Which photos this device keeps, how many it has, and the background download. */
function PhotoCacheSection() {
  const [stats, setStats] = useState(null);
  const [tick, bump] = useReducer((x) => x + 1, 0);
  useEffect(() => photosChanged.on(bump), []);
  useEffect(() => { localPhotoStats().then(setStats).catch(() => {}); }, [tick, store.list('photos').length]);
  const mode = photoCacheMode();
  const change = (v) => { setPrefs({ photoCache: v }); if (v !== 'thumbs') mirrorPhotos(); };
  return html`<div>
    <${Field} label=${t('photoCache.label')} group hint=${t('photoCache.hint.' + mode)}>
      <${Segmented} value=${mode} onChange=${change} options=${PHOTO_CACHE_MODES.map((m) => ({ value: m, label: t('photoCache.' + m) }))} />
    <//>
    ${stats && stats.total > 0 && html`<p class="muted small">${t('photoCache.stats', { n: stats.total, here: stats.photos })}${stats.bytes ? ' · ' + t('photoCache.used', { size: fileSize(stats.bytes) }) : ''}</p>`}
    ${mirror.running && mirror.total > 0 && html`<p class="muted small"><${Icon} name="download" size=${12} /> ${t('photos.mirroring', { i: mirror.done, n: mirror.total })}</p>`}
    ${sync.photosShared() && mode !== 'thumbs' && !mirror.running && stats && stats.photos < stats.total && html`<div class="button-row">
      <${Btn} small icon="download" label=${t('photoCache.now')} onClick=${() => mirrorPhotos()} />
    </div>`}
  </div>`;
}

/** Shared Google Calendar: choose it, defaults for new items, send existing ones. */
function CalendarSection() {
  const [list, setList] = useState(null); // calendars to pick from (null = not loading/picking)
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const s = store.getState().settings;

  if (!sync.isConnected()) return html`<p class="muted">${t('cal.syncFirst')}</p>`;
  if (!sync.calendarAvailable()) return html`<div class="card warn-card">
    <${Icon} name="alert" size=${16} />
    <div>
      <strong>${t('cal.updateTitle')}</strong>
      <p class="small">${t('cal.updateText')}</p>
      <ol class="sync-steps small">
        <li>${t('sync.outdatedStep1')} <${Btn} small icon="copy" label=${t('sync.copyScript')} onClick=${copyScript} /></li>
        <li>${t('cal.updateAuthorize')}</li>
        <li>${t('sync.outdatedStep2')}</li>
        <li>${t('sync.outdatedStep3')}</li>
      </ol>
    </div>
  </div>`;

  const cal = sync.sync.calendar;
  const load = async () => {
    setBusy(true); setErr('');
    try {
      const r = await sync.listCalendars();
      setList(r.calendars);
      setPick(r.current || (r.calendars.find((c) => /hmw|projekt|project|wohnung/i.test(c.name)) || r.calendars[0] || {}).id || '');
    } catch (e) { setErr(sync.errorText(e)); }
    setBusy(false);
  };
  const choose = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await sync.setCalendar(pick); setList(null); toast(t('cal.connected')); } catch (ex) { setErr(sync.errorText(ex)); }
    setBusy(false);
  };
  const stop = async () => {
    if (await confirmDialog(t('cal.disconnectConfirm'), { ok: t('cal.disconnect') })) {
      try { await sync.setCalendar(''); } catch (e) { setErr(sync.errorText(e)); }
    }
  };
  const today = todayStr();
  const todoIds = store.list('todos').filter((x) => !x.cal && !x.done && x.due && x.due >= today).map((x) => x.id);
  const apptIds = store.list('entries').filter((x) => !x.cal && x.type === 'appointment' && x.date >= today && store.get('companies', x.companyId)).map((x) => x.id);
  const sendAll = () => {
    store.updateMany('todos', todoIds, () => ({ cal: true }));
    store.updateMany('entries', apptIds, () => ({ cal: true }));
    toast(t('cal.sent', { n: todoIds.length + apptIds.length }));
  };

  const picker = list && html`<form class="form-grid" onSubmit=${choose} style="margin-top:12px">
    <${Field} label=${t('cal.choose')} class="span2">
      <select value=${pick} onChange=${(e) => setPick(e.target.value)}>
        ${list.map((c) => html`<option value=${c.id}>${c.name}${c.owned ? '' : ' · ' + t('cal.sharedWithYou')}</option>`)}
      </select><//>
    <div class="span2 button-row">
      <${Btn} kind="primary" type="submit" icon="check" label=${t('cal.use')} disabled=${busy || !pick} />
      <${Btn} label=${t('common.cancel')} onClick=${() => setList(null)} />
    </div>
  </form>`;

  if (!cal) return html`<div class="card">
    <p><strong>${t('cal.introTitle')}</strong></p>
    <p class="muted">${t('cal.intro')}</p>
    <ol class="sync-steps">
      <li>${t('cal.step1')}</li>
      <li>${t('cal.step2', { name: personName('partner') })}</li>
      <li>${t('cal.step3')}</li>
    </ol>
    ${!list && html`<${Btn} kind="primary" icon="calendar" label=${busy ? t('cal.loading') : t('cal.load')} disabled=${busy} onClick=${load} />`}
    ${picker}
    ${err && html`<div class="error-msg">${err}</div>`}
  </div>`;

  return html`<div class="card">
    <div class=${'sync-state ' + (cal.error ? 'error' : 'idle')}>
      <${Icon} name=${cal.error ? 'alert' : 'calendar'} size=${22} />
      <div>
        <strong>${cal.name || '…'}</strong>
        <div class="muted small">${cal.pending > 0 ? t('cal.pending', { n: cal.pending }) : t('cal.connectedText')}</div>
        ${cal.error && html`<div class="error-msg">${sync.errorText(cal.error)}</div>`}
      </div>
    </div>
    <div class="form-grid" style="margin-top:12px">
      <label class="check span2"><input type="checkbox" checked=${s.calAppointments !== false} onChange=${(e) => store.updateSettings({ calAppointments: e.target.checked })} /> ${t('cal.defaultAppointments')}</label>
      <label class="check span2"><input type="checkbox" checked=${s.calTodos === true} onChange=${(e) => store.updateSettings({ calTodos: e.target.checked })} /> ${t('cal.defaultTodos')}</label>
    </div>
    <p class="hint">${t('cal.defaultsHint')}</p>
    ${todoIds.length + apptIds.length > 0 && html`<div class="button-row"><${Btn} icon="upload" label=${t('cal.sendExisting', { n: todoIds.length + apptIds.length })} onClick=${sendAll} /></div>`}
    <div class="button-row" style="margin-top:8px">
      <${Btn} icon="calendar" label=${t('cal.change')} disabled=${busy} onClick=${load} />
      <${Btn} icon="calendar" label=${t('cal.open')} href="#/calendar" />
      <${Btn} kind="danger-ghost" icon="x" label=${t('cal.disconnect')} onClick=${stop} />
    </div>
    ${picker}
    ${err && html`<div class="error-msg">${err}</div>`}
  </div>`;
}

function SettingsInput({ k, label, type = 'text', placeholder }) {
  const s = store.getState().settings;
  return html`<${Field} label=${label}>
    <input type=${type} value=${s[k] || ''} placeholder=${placeholder} onChange=${(e) => store.updateSettings({ [k]: e.target.value.trim() })} />
  <//>`;
}

export function SettingsView() {
  const prefs = getPrefs();
  const [usage, setUsage] = useState(null);
  useEffect(() => { navigator.storage?.estimate?.().then(setUsage).catch(() => {}); }, []);

  const doExport = () => { download(`project-hmw-${todayStr()}.json`, store.exportData(), 'application/json'); toast(t('settings.exported')); };
  const doImport = async () => {
    const [file] = await pickFiles({ multiple: false, accept: '.json,application/json' });
    if (!file) return;
    try { const n = store.importData(await file.text()); toast(t('settings.imported', { n })); }
    catch (e) { toast(t('settings.importError')); console.error(e); }
  };
  const doReset = async () => {
    if (await confirmDialog(t('settings.resetConfirm'), { ok: t('settings.reset') })) { await sync.disconnect(); await store.resetAll(); location.reload(); }
  };

  return html`<div class="view view-narrow">
    <${ViewHeader} title=${t('nav.settings')} icon="settings" />

    <${Section} title=${t('settings.appearance')}>
      <div class="form-grid">
        <${Field} label=${t('settings.language')} group>
          <${Segmented} value=${lang()} onChange=${setLang} options=${[{ value: 'en', label: 'English' }, { value: 'de', label: 'Deutsch' }]} />
        <//>
        <${Field} label=${t('settings.theme')} group>
          <${Segmented} value=${prefs.theme} onChange=${(v) => setPrefs({ theme: v })} options=${[
            { value: 'system', label: t('settings.themeSystem'), icon: 'monitor' }, { value: 'dark', label: t('settings.themeDark'), icon: 'moon' }, { value: 'light', label: t('settings.themeLight'), icon: 'sun' }]} />
        <//>
        <${Field} label=${t('settings.accent')} group>
          <${Segmented} value=${prefs.accent} onChange=${(v) => setPrefs({ accent: v })}
            options=${ACCENTS.map((a) => ({ value: a, label: t('accent.' + a), swatch: ACCENT_SWATCH[a] }))} />
        <//>
      </div>
      <p class="hint">${t('settings.deviceHint')}</p>
    <//>

    <${Section} title=${t('settings.people')}>
      <div class="form-grid">
        <${SettingsInput} k="myName" label=${t('settings.myName')} placeholder=${t('people.me')} />
        <${SettingsInput} k="myEmail" type="email" label=${t('settings.myEmail')} />
        <${SettingsInput} k="partnerName" label=${t('settings.partnerName')} placeholder=${t('people.partner')} />
        <${SettingsInput} k="partnerEmail" type="email" label=${t('settings.partnerEmail')} />
      </div>
      <p class="hint">${t('settings.peopleHint')}</p>
    <//>

    <${Section} title=${t('settings.project')}>
      <div class="form-grid">
        <${SettingsInput} k="projectName" label=${t('settings.projectName')} placeholder="Project HMW" />
        <${SettingsInput} k="address" label=${t('settings.address')} />
        <${Field} label=${t('settings.currency')}>
          <select value=${store.getState().settings.currency || 'EUR'} onChange=${(e) => store.updateSettings({ currency: e.target.value })}>
            ${['EUR', 'CHF', 'USD', 'GBP'].map((c) => html`<option value=${c}>${c}</option>`)}
          </select>
        <//>
      </div>
    <//>

    <${Section} title=${t('settings.sync')}>
      <${SyncSection} />
    <//>

    <${Section} title=${t('cal.section')}>
      <${CalendarSection} />
    <//>

    <${Section} title=${t('photoCache.section')}>
      <${PhotoCacheSection} />
    <//>

    <${Section} title=${t('settings.data')}>
      <div class="button-row">
        <${Btn} icon="download" label=${t('settings.export')} onClick=${doExport} />
        <${Btn} icon="upload" label=${t('settings.import')} onClick=${doImport} />
        <${Btn} kind="danger-ghost" icon="trash" label=${t('settings.reset')} onClick=${doReset} />
      </div>
      <p class="hint">${t('settings.dataHint')}</p>
      ${usage && html`<p class="hint">${t('settings.storage', { used: fileSize(usage.usage), quota: fileSize(usage.quota) })}</p>`}
    <//>

    <${Section} title=${t('settings.about')}>
      <p>Project HMW <strong>v${self.HMW_VERSION}</strong>
        ${ui.update ? html` · <button class="link-btn" onClick=${applyUpdate}>${t('update.short')}</button>` : ''}</p>
      <div class="form-grid">
        <${Field} label=${t('update.mode')} class="span2" group hint=${t('update.modeHint.' + updateMode())}>
          <${Segmented} value=${updateMode()} onChange=${(v) => setPrefs({ updateCheck: v })} options=${UPDATE_MODES.map((m) => ({ value: m, label: t('update.mode.' + m) }))} />
        <//>
      </div>
      <div class="button-row"><${Btn} icon="refresh" label=${t('update.check')} onClick=${checkForUpdatesNow} /></div>
      <p class="hint">${t('settings.shortcuts')}</p>
      <div class="changelog">${(self.HMW_RELEASES || []).map((r) => html`<div class="release">
        <div class="strong">v${r.version} <span class="muted small">${fmtDate(r.date)}</span></div>
        <ul>${(r[lang()] || r.en).map((n) => html`<li>${n}</li>`)}</ul>
      </div>`)}</div>
    <//>
  </div>`;
}
