// The data store. All project data lives in one plain object:
//
//   { schema, settings, trades, companies, entries, todos, contacts, notes, documents }
//
// Every collection is a map id -> item. Every item carries `updatedAt`, and
// deleting only sets `deleted: true` (a "tombstone"). That makes it possible
// to merge two copies of the data item by item (newest wins), which is what
// import does today and what Google Drive sync will do in phase 2.

import { emitter } from './emitter.js';
import { uid, nowIso, debounce, todayStr, addDays, byKey, daysFromToday, fold, docKind } from './utils.js';
import { kvGet, kvSet, fileSet, fileDel, fileClear } from './db.js';
import { nextCompanyStatus, entryType } from './model.js';

export const SCHEMA = 1;
export const COLLECTIONS = ['trades', 'companies', 'entries', 'todos', 'contacts', 'notes', 'documents', 'links', 'albums', 'photos'];

/** Local key of a photo's preview image (the photo itself is stored under its id). */
export const thumbKey = (photoId) => 't:' + photoId;

export const emptyState = () => ({
  schema: SCHEMA,
  settings: { updatedAt: '', myName: '', myEmail: '', partnerName: '', partnerEmail: '', projectName: '', address: '', currency: 'EUR' },
  ...Object.fromEntries(COLLECTIONS.map((c) => [c, {}])),
});

let state = emptyState();
let fresh = true;
let persistEnabled = true;

export const changed = emitter();
/** Fires only for changes made on this device (not for data received from sync). */
export const localChanged = emitter();
export const saveStatus = { value: 'saved' }; // 'saved' | 'saving' | 'error'

export const getState = () => state;
export const isFresh = () => fresh;

/* ---------------- persistence ---------------- */

export async function load() {
  const saved = await kvGet('state');
  if (saved && saved.schema) {
    state = migrate(saved);
    fresh = false;
  }
  changed.emit();
}

const persist = debounce(async () => {
  try {
    await kvSet('state', state);
    saveStatus.value = 'saved';
  } catch (e) {
    console.error(e);
    saveStatus.value = 'error';
  }
  changed.emit();
}, 300);

export const flush = () => persist.flush();

/** For tests: keep everything in memory. */
export function disablePersistence() { persistEnabled = false; }

function commit(next, { local = true } = {}) {
  state = next;
  fresh = false;
  if (persistEnabled) { saveStatus.value = 'saving'; persist(); }
  changed.emit();
  if (local) localChanged.emit();
}

function migrate(s) {
  const base = emptyState();
  const out = { ...base, ...s, settings: { ...base.settings, ...(s.settings || {}) } };
  for (const c of COLLECTIONS) out[c] = out[c] || {};
  out.schema = SCHEMA;
  return out;
}

/* ---------------- generic CRUD ---------------- */

/**
 * Timestamp for a local change of an item: now, but always later than the version
 * being changed. So an edit wins against the version it was based on even if the
 * other device's clock runs ahead.
 */
function stamp(prev) {
  const now = nowIso();
  if (!prev || now > prev) return now;
  return new Date(Date.parse(prev) + 1).toISOString();
}

export function list(col) {
  return Object.values(state[col]).filter((x) => !x.deleted);
}

export function get(col, id) {
  const x = id && state[col][id];
  return x && !x.deleted ? x : null;
}

export function create(col, data) {
  const now = nowIso();
  const item = { id: uid(), createdAt: now, ...data, updatedAt: now };
  commit({ ...state, [col]: { ...state[col], [item.id]: item } });
  return item;
}

/** Change several items of one collection in one go. `fn(item)` returns the patch (or null to skip). */
export function updateMany(col, ids, fn) {
  let items = null, n = 0;
  for (const id of ids) {
    const cur = state[col][id];
    const patch = cur && !cur.deleted && fn(cur);
    if (!patch) continue;
    items = items || { ...state[col] };
    items[id] = { ...cur, ...patch, updatedAt: stamp(cur.updatedAt) };
    n++;
  }
  if (items) commit({ ...state, [col]: items });
  return n;
}

export function update(col, id, patch) {
  const cur = state[col][id];
  if (!cur) return null;
  const item = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), updatedAt: stamp(cur.updatedAt) };
  commit({ ...state, [col]: { ...state[col], [id]: item } });
  return item;
}

export function remove(col, id) {
  const cur = state[col][id];
  if (!cur) return;
  const now = nowIso();
  const next = { ...state, [col]: { ...state[col], [id]: { id, deleted: true, updatedAt: stamp(cur.updatedAt) } } };
  // Cascade: a company's log entries go with it, a photo folder's photos too; local files are freed.
  const freePhoto = (pid) => { if (globalThis.indexedDB) { fileDel(pid).catch(() => {}); fileDel(thumbKey(pid)).catch(() => {}); } };
  if (col === 'companies') {
    next.entries = { ...next.entries };
    for (const e of Object.values(state.entries)) {
      if (e.companyId === id && !e.deleted) next.entries[e.id] = { id: e.id, deleted: true, updatedAt: stamp(e.updatedAt) };
    }
  }
  if (col === 'albums') {
    next.photos = { ...next.photos };
    for (const p of Object.values(state.photos)) {
      if (p.albumId === id && !p.deleted) { next.photos[p.id] = { id: p.id, deleted: true, updatedAt: stamp(p.updatedAt) }; freePhoto(p.id); }
    }
  }
  if (col === 'photos') freePhoto(id);
  if (col === 'documents' && globalThis.indexedDB) fileDel(id).catch(() => {});
  commit(next);
}

export function updateSettings(patch) {
  commit({ ...state, settings: { ...state.settings, ...patch, updatedAt: stamp(state.settings.updatedAt) } });
}

/* ---------------- merge / import / export ---------------- */

/** Merge two data copies item by item; the newer `updatedAt` wins. */
export function mergeStates(a, b) {
  const A = migrate(a), B = migrate(b);
  const out = { ...A, settings: (B.settings.updatedAt || '') > (A.settings.updatedAt || '') ? B.settings : A.settings };
  for (const c of COLLECTIONS) {
    const merged = { ...A[c] };
    for (const [id, item] of Object.entries(B[c])) {
      const cur = merged[id];
      if (!cur || (item.updatedAt || '') > (cur.updatedAt || '')) merged[id] = item;
    }
    out[c] = merged;
  }
  return out;
}

export function exportData() {
  return JSON.stringify({ app: 'project-hmw', exportedAt: nowIso(), ...state }, null, 2);
}

export function importData(json) {
  const incoming = typeof json === 'string' ? JSON.parse(json) : json;
  if (!incoming || incoming.app !== 'project-hmw') throw new Error('not a Project HMW export');
  const before = countAll();
  commit(mergeStates(state, incoming));
  return countAll() - before;
}

const countAll = () => COLLECTIONS.reduce((n, c) => n + list(c).length, 0);

export async function resetAll() {
  state = emptyState();
  fresh = true;
  await kvSet('state', state);
  await fileClear().catch(() => {});
  changed.emit();
}

/* ---------------- sync support ---------------- */

const SYNC_COLLECTIONS = [...COLLECTIONS, 'settings'];

/**
 * Items changed at or after `cursor` (ISO time), grouped by collection. "At" matters:
 * an edit in the very millisecond a sync started must not slip through (sending an
 * item twice is harmless, the server ignores what it already has).
 */
export function changesSince(cursor = '') {
  const out = {};
  const changedSince = (x) => (cursor ? (x.updatedAt || '') >= cursor : true);
  for (const c of COLLECTIONS) {
    const items = Object.values(state[c]).filter(changedSince);
    if (items.length) out[c] = items;
  }
  if (state.settings.updatedAt && changedSince(state.settings)) out.settings = [{ ...state.settings, id: 'settings' }];
  return out;
}

/** Merge items received from the server (newest wins). Not counted as local changes. */
export function applyRemote(changes = {}) {
  let next = null, n = 0;
  for (const c of SYNC_COLLECTIONS) {
    for (const raw of changes[c] || []) {
      const { _rev, ...item } = raw;
      if (c === 'settings') {
        if ((item.updatedAt || '') > (state.settings.updatedAt || '')) {
          const { id, ...settings } = item;
          next = next || { ...state };
          next.settings = { ...emptyState().settings, ...settings };
          n++;
        }
        continue;
      }
      const cur = (next || state)[c][item.id];
      if (!cur || (item.updatedAt || '') > (cur.updatedAt || '')) {
        next = next || { ...state };
        if (next[c] === state[c]) next[c] = { ...state[c] };
        next[c][item.id] = item;
        n++;
      }
    }
  }
  if (next) commit(next, { local: false });
  return n;
}

/**
 * First connection of a device to an existing project: both sides have the
 * five default trades (with different ids). Use the server's ones and point
 * this device's companies/todos/notes/... at them, so nothing is duplicated.
 */
/**
 * Default trades introduced in a later version (`added`) are added to existing
 * projects once. They get a fixed id, so every device adds the very same trade
 * (no duplicates after syncing), and one you deleted is not added again.
 * They go first in the list. Returns how many were added.
 */
export function addNewDefaultTrades(defs, nameOf) {
  let n = 0;
  for (const d of defs.filter((x) => x.added)) {
    const id = 'trade-' + d.key;
    if (Object.values(state.trades).some((x) => x.key === d.key || x.id === id)) continue; // deleted ones count too
    const orders = list('trades').map((x) => Number(x.order) || 0);
    const now = nowIso();
    const item = { id, key: d.key, name: nameOf(d.key), icon: d.icon, color: d.color, status: 'planning', budget: null, notes: '',
      order: orders.length ? Math.min(...orders) - 1 : 0, createdAt: now, updatedAt: now };
    commit({ ...state, trades: { ...state.trades, [id]: item } });
    n++;
  }
  return n;
}

export function adoptRemoteTrades(remoteTrades = []) {
  const byKey = new Map(remoteTrades.filter((t) => t.key && !t.deleted).map((t) => [t.key, t]));
  const map = new Map();
  for (const lt of list('trades')) {
    const rt = lt.key && byKey.get(lt.key);
    if (rt && rt.id !== lt.id) map.set(lt.id, rt.id);
  }
  if (!map.size) return 0;
  const now = nowIso();
  const next = { ...state, trades: { ...state.trades } };
  for (const id of map.keys()) delete next.trades[id]; // never synced, so no tombstone needed
  const fix = (id) => map.get(id) || id;
  for (const c of ['companies', 'entries', 'todos', 'notes', 'documents', 'albums']) {
    next[c] = { ...state[c] };
    for (const x of Object.values(state[c])) {
      if ((c === 'companies' || c === 'albums') && (x.tradeIds || []).some((id) => map.has(id))) next[c][x.id] = { ...x, tradeIds: x.tradeIds.map(fix), updatedAt: now };
      else if (x.tradeId && map.has(x.tradeId)) next[c][x.id] = { ...x, tradeId: fix(x.tradeId), updatedAt: now };
    }
  }
  commit(next);
  return map.size;
}

/* ---------------- domain actions ---------------- */

/** Add a log entry to a company and move the company along its pipeline. */
export function addEntry(companyId, data, { closeOpen = false } = {}) {
  const company = get('companies', companyId);
  const entry = create('entries', { companyId, date: todayStr(), ...data });
  if (company) {
    const status = nextCompanyStatus(company.status, entry.type);
    if (status !== company.status) update('companies', companyId, { status });
  }
  if (closeOpen) {
    for (const e of openWaiting().filter((w) => w.companyId === companyId && w.id !== entry.id)) closeWaiting(e.id);
  }
  return entry;
}

export const closeWaiting = (id) => update('entries', id, { closedAt: nowIso() });
export const reopenWaiting = (id) => update('entries', id, { closedAt: null });

/** Close a waiting entry and log a follow-up that is itself waiting again. */
export function followUp(id, title) {
  const e = get('entries', id);
  if (!e) return null;
  closeWaiting(id);
  return addEntry(e.companyId, {
    type: 'followup', title: title || e.title || '', tradeId: e.tradeId || null,
    waiting: true, expectedBy: addDays(todayStr(), entryType('followup').waitDays),
  });
}

/** Store an uploaded file locally and create its document record. */
/** Adds an uploaded file. Its document date starts as today (the day it was added) and can be changed later. */
export async function addDocument(file, links = {}) {
  const doc = create('documents', {
    name: file.name || 'file', mime: file.type || '', size: file.size || 0,
    date: todayStr(), dateSource: 'upload',
    tradeId: links.tradeId || null, companyId: links.companyId || null, entryId: links.entryId || null,
    contactId: links.contactId || null, tags: normalizeTags(links.tags, tagNames('documents')), notes: '',
  });
  await fileSet(doc.id, file);
  return doc;
}

/**
 * Cleans up document tags: trims, drops a leading '#', single spaces, max 40 characters,
 * no duplicates (ignoring case and accents). A tag that already exists keeps its spelling.
 */
export function normalizeTags(tags, known = []) {
  const spelling = new Map(known.map((k) => [fold(k), k]));
  const out = [], seen = new Set();
  for (const raw of tags || []) {
    const tag = String(raw || '').replace(/\s+/g, ' ').trim().replace(/^#+\s*/, '').slice(0, 40).trim();
    const key = fold(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(spelling.get(key) || tag);
  }
  return out;
}

/* ---------------- queries ---------------- */

/** Tags of a collection ('documents', 'links') with how often they're used, most used first. */
export const tagCounts = (col) => tagCountsOf(list(col));

/** Tags of some items with how often they're used, most used first. */
export function tagCountsOf(items) {
  const counts = new Map();
  for (const x of items) for (const tag of x.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
export const tagNames = (col) => tagCounts(col).map((x) => x.tag);

/** Bulk edit: add `add` and take away `drop` on the items `ids`. */
export function retag(col, ids, add = [], drop = []) {
  const known = tagNames(col);
  const gone = new Set(drop.map(fold));
  return updateMany(col, ids, (x) => {
    const before = x.tags || [];
    const tags = normalizeTags([...before.filter((tag) => !gone.has(fold(tag))), ...add], known);
    return JSON.stringify(tags) === JSON.stringify(before) ? null : { tags };
  });
}

/** Rename a tag everywhere in a collection. Renaming to an existing tag merges the two. */
export function renameTag(col, from, to) {
  const target = normalizeTags([to])[0];
  if (!target) return 0;
  const known = tagNames(col).filter((x) => x !== from);
  return updateMany(col, list(col).filter((x) => (x.tags || []).includes(from)).map((x) => x.id),
    (x) => ({ tags: normalizeTags(x.tags.map((tag) => (tag === from ? target : tag)), known) }));
}

export const deleteTag = (col, tag) => retag(col, list(col).filter((x) => (x.tags || []).includes(tag)).map((x) => x.id), [], [tag]);

export const DOC_KINDS = ['pdf', 'image', 'office', 'other'];

/** A document's (or link's) date: its own `date`, else the day it was added. 'YYYY-MM-DD'. */
export const itemDate = (x) => x.date || (x.createdAt || '').slice(0, 10);

/** Where a document belongs: 'company' | 'general' | 'internal' (neither a company nor a General entry). */
export const docOrigin = (d) => (get('companies', d.companyId) ? 'company' : get('contacts', d.contactId) ? 'general' : 'internal');

/**
 * Groups documents or links for display. `by`: 'none' | 'trade' | 'tag' | 'type' | 'month'.
 * Returns [{ key, items }]; key null = "no trade" / "no tag". With 'tag', an item with
 * several tags appears in each of their groups.
 */
export function groupItems(items, by) {
  const groups = (keys, test, rest) => [
    ...keys.map((key) => ({ key, items: items.filter((x) => test(x, key)) })),
    ...(rest ? [{ key: null, items: items.filter(rest) }] : []),
  ].filter((g) => g.items.length);
  if (by === 'trade') return groups(tradesSorted().map((tr) => tr.id), (x, id) => x.tradeId === id, (x) => !get('trades', x.tradeId));
  if (by === 'tag') {
    const tags = [...new Set(items.flatMap((x) => x.tags || []))].sort((a, b) => a.localeCompare(b));
    return groups(tags, (x, tag) => (x.tags || []).includes(tag), (x) => !(x.tags || []).length);
  }
  if (by === 'type') return groups(DOC_KINDS, (x, kind) => docKind(x) === kind);
  if (by === 'month') {
    const months = [...new Set(items.map((x) => itemDate(x).slice(0, 7)))].sort().reverse();
    return groups(months, (x, month) => itemDate(x).slice(0, 7) === month);
  }
  return items.length ? [{ key: 'all', items }] : [];
}

/* ---------------- photo folders ---------------- */

/** Photo folders, newest date first. */
export const albumsSorted = () =>
  list('albums').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

/** Photos of a folder in the order they were taken (else added). */
export const photosOf = (albumId) =>
  list('photos').filter((p) => p.albumId === albumId)
    .sort((a, b) => (a.taken || a.createdAt || '').localeCompare(b.taken || b.createdAt || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));

/** The folder's cover: the chosen one, else its first photo. */
export function albumCover(album) {
  const chosen = album && get('photos', album.coverId);
  return chosen && chosen.albumId === album.id ? chosen : photosOf(album?.id)[0] || null;
}

/** Folders linked to a trade or a company. */
export const albumsFor = ({ tradeId, companyId }) =>
  albumsSorted().filter((a) => (tradeId && (a.tradeIds || []).includes(tradeId)) || (companyId && (a.companyIds || []).includes(companyId)));

/** Name of the folder's Drive folder, e.g. "2026-12-06 Bathroom demolition" (same rule as the script). */
export function albumFolderName(a) {
  const name = ((a?.date ? a.date + ' ' : '') + String(a?.title || 'Album')).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return name.slice(0, 120) || 'Album';
}

/* ---------------- contact people of a company ---------------- */

/** A company's contact people. Data from before v0.4 only has one `contactPerson` name. */
export function peopleOf(c) {
  if (!c) return [];
  if (Array.isArray(c.people)) return c.people.filter((p) => p && p.name);
  return c.contactPerson ? [{ id: 'p0', name: c.contactPerson, role: '', phone: '', email: '' }] : [];
}

/** Tidy a list of people from a form: trimmed, ids kept, rows without a name dropped. */
export function cleanPeople(list) {
  return (list || []).map((p) => ({
    id: p.id || uid(), name: String(p.name || '').trim(), role: String(p.role || '').trim(),
    phone: String(p.phone || '').trim(), email: String(p.email || '').trim().toLowerCase(),
  })).filter((p) => p.name);
}

/** What a company stores for its people. `contactPerson` mirrors the first name for older app versions. */
export const peopleFields = (people) => ({ people, contactPerson: people[0]?.name || '' });

/** Add or change one person of a company. */
export function savePerson(companyId, person) {
  return update('companies', companyId, (c) => {
    const list = peopleOf(c);
    const [clean] = cleanPeople([person]);
    if (!clean) return {};
    const i = list.findIndex((p) => p.id === clean.id);
    return peopleFields(i >= 0 ? list.map((p, j) => (j === i ? clean : p)) : [...list, clean]);
  });
}

export function removePerson(companyId, personId) {
  return update('companies', companyId, (c) => peopleFields(peopleOf(c).filter((p) => p.id !== personId)));
}

/** The person a new log entry is most likely about: the one of the latest entry, or the only one. */
export function likelyPerson(companyId) {
  const people = peopleOf(get('companies', companyId));
  const last = entriesOfCompany(companyId).find((e) => e.personId);
  if (last && people.some((p) => p.id === last.personId)) return last.personId;
  return people.length === 1 ? people[0].id : '';
}

/** The contact person a todo is about (only if it still exists at its company). */
export function todoPerson(td) {
  return (td && td.personId && peopleOf(get('companies', td.companyId)).find((p) => p.id === td.personId)) || null;
}

/** Calendar event for a todo with a due date (all day, or 15 minutes at its time). */
export function todoEvent(td) {
  const c = get('companies', td.companyId);
  const p = todoPerson(td);
  const phone = p?.phone || c?.phones?.[0] || '';
  const description = [c && c.name, p && p.name, phone, td.notes].filter(Boolean).join('\n');
  return { uid: td.id, title: c ? `${c.name}: ${td.title}` : td.title, date: td.due, time: td.time || '', durationMin: 15, description, location: '' };
}

/* ---------------- calendar ---------------- */

/** Kinds of dates on the calendar page. Only todos and appointments can go to the shared calendar. */
export const CAL_KINDS = ['todo', 'appointment', 'deadline', 'log'];

/**
 * Every date the app manages between two days (inclusive), for the calendar page:
 * todos (due), appointments, deadlines (answer expected by, offer valid until) and
 * the activity log. `cal`: marked for the shared Google Calendar.
 */
export function calendarDates(from, to) {
  const inRange = (d) => !!d && d >= from && d <= to;
  const out = [];
  for (const td of list('todos')) {
    if (inRange(td.due)) out.push({ key: 'todo:' + td.id, kind: 'todo', col: 'todos', id: td.id, date: td.due, time: td.time || '', title: td.title, companyId: td.companyId || null, cal: !!td.cal, done: !!td.done });
  }
  for (const e of list('entries')) {
    if (!get('companies', e.companyId)) continue;
    const base = { col: 'entries', id: e.id, companyId: e.companyId, entryType: e.type };
    if (e.type === 'appointment') { if (inRange(e.date)) out.push({ ...base, key: 'appt:' + e.id, kind: 'appointment', date: e.date, time: e.time || '', title: e.title, cal: !!e.cal }); }
    else if (inRange(e.date)) out.push({ ...base, key: 'log:' + e.id, kind: 'log', date: e.date, time: e.time || '', title: e.title });
    if (isOpenWaiting(e) && inRange(e.expectedBy)) out.push({ ...base, key: 'wait:' + e.id, kind: 'deadline', deadline: 'waiting', date: e.expectedBy, time: '', title: e.title });
    if (e.type === 'offer' && inRange(e.validUntil)) out.push({ ...base, key: 'valid:' + e.id, kind: 'deadline', deadline: 'offer', date: e.validUntil, time: '', title: e.title });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}

/** Is an app item (todo or entry) still there? Used to hide calendar copies of app items. */
export const hasCalendarItem = (id) => !!(get('todos', id) || get('entries', id));

/* ---------------- general (contacts with a category) ---------------- */

export const generalContacts = () => list('contacts').filter((c) => c.category);
export const docsOfContact = (contactId) => list('documents').filter((d) => d.contactId === contactId);

export const tradesSorted = () => list('trades').sort(byKey((t) => t.order ?? 999));

export const companiesOfTrade = (tradeId) =>
  list('companies').filter((c) => (c.tradeIds || []).includes(tradeId)).sort(byKey((c) => c.name?.toLowerCase()));

export const unassignedCompanies = () => {
  const ids = new Set(list('trades').map((t) => t.id));
  return list('companies').filter((c) => !(c.tradeIds || []).some((id) => ids.has(id)));
};

const entryStamp = (e) => `${e.date || ''}T${e.time || '00:00'}|${e.createdAt || ''}`;

export const entriesOfCompany = (companyId) =>
  list('entries').filter((e) => e.companyId === companyId && get('companies', e.companyId)).sort(byKey(entryStamp, -1));

export const isOpenWaiting = (e) => !!(e && e.waiting && !e.closedAt);
export const isOverdue = (e) => isOpenWaiting(e) && e.expectedBy && daysFromToday(e.expectedBy) < 0;

/** Every open "waiting for reply" entry; overdue first, then oldest first. */
export const openWaiting = () =>
  list('entries')
    .filter((e) => isOpenWaiting(e) && get('companies', e.companyId))
    .sort((a, b) => (isOverdue(b) - isOverdue(a)) || ((a.expectedBy || a.date || '') > (b.expectedBy || b.date || '') ? 1 : -1));

export const recentlyClosed = (n = 15) =>
  list('entries').filter((e) => e.waiting && e.closedAt && get('companies', e.companyId)).sort(byKey((e) => e.closedAt, -1)).slice(0, n);

export const waitingOfCompany = (companyId) => openWaiting().filter((e) => e.companyId === companyId);

/** Trade of an entry: explicit, else the company's only/first trade. */
export function entryTradeId(e) {
  if (e.tradeId) return e.tradeId;
  const c = get('companies', e.companyId);
  return c?.tradeIds?.[0] || null;
}

export const offersOfTrade = (tradeId) =>
  list('entries')
    .filter((e) => (e.type === 'offer' || e.type === 'order') && get('companies', e.companyId))
    .filter((e) => {
      const c = get('companies', e.companyId);
      return e.tradeId ? e.tradeId === tradeId : (c.tradeIds || []).includes(tradeId);
    })
    .sort(byKey((e) => e.amount ?? Infinity));

export const upcomingAppointments = () =>
  list('entries')
    .filter((e) => e.type === 'appointment' && get('companies', e.companyId) && daysFromToday(e.date) >= 0)
    .sort(byKey(entryStamp));

export const openTodos = () => list('todos').filter((t) => !t.done);

export const docsFor = ({ tradeId, companyId, entryId }) =>
  list('documents').filter((d) =>
    (tradeId && d.tradeId === tradeId) || (companyId && d.companyId === companyId) || (entryId && d.entryId === entryId));

/** Amount committed per trade: orders, otherwise nothing. */
export function committedOfTrade(tradeId) {
  return offersOfTrade(tradeId).filter((e) => e.type === 'order').reduce((s, e) => s + (Number(e.amount) || 0), 0);
}

/** The app's name. */
export const APP_NAME = 'ProHMW';
/** The project's name as shown (the former default "Project HMW" now reads as the app's name). */
export function projectTitle() {
  const n = (state.settings.projectName || '').trim();
  return n && n !== 'Project HMW' ? n : APP_NAME;
}

/** Documents pinned for quick access (floor plan, exposé …), by name. Shared by everyone. */
export const pinnedDocuments = () => list('documents').filter((d) => d.pinned)
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
/** Pins or unpins a document. */
export function togglePin(id) {
  const d = get('documents', id);
  if (d) update('documents', id, { pinned: !d.pinned });
}
