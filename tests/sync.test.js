// Sync tests: runs the real server script (server/Code.gs) against an
// in-memory fake of Google Drive, with the app's sync code talking to it.

const mem = {};
if (!globalThis.localStorage) globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
if (!globalThis.navigator) globalThis.navigator = { language: 'en-GB' };
const log = globalThis.console?.log ? (...a) => console.log(...a) : (...a) => print(...a);

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; }
  catch (e) { failed++; log('✗ ' + name + '\n    ' + ((e && e.message) || e)); }
}
const eq = (a, b, msg = '') => { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error(`${msg} expected ${B} but got ${A}`); };
const ok = (v, msg = 'expected truthy') => { if (!v) throw new Error(msg); };
const later = (iso, ms) => new Date(new Date(iso).getTime() + ms).toISOString();

/* ---------------- fake Apps Script services ---------------- */

function fakeGoogle() {
  let n = 0;
  const files = new Map(), folders = new Map(), props = {};
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const folder = (id) => ({
    getId: () => id, getUrl: () => 'https://drive.google.com/drive/folders/' + id, isTrashed: () => folders.get(id).trashed,
    getName: () => folders.get(id).name, setName: (v) => { folders.get(id).name = v; }, setTrashed: (v) => { folders.get(id).trashed = v; },
    setDescription: (d) => { folders.get(id).description = d; },
    getParents: () => iter(folders.get(id).parent ? [folder(folders.get(id).parent)] : []),
    getFoldersByName: (name) => iter([...folders].filter(([, f]) => f.parent === id && f.name === name && !f.trashed).map(([fid]) => folder(fid))),
    getFilesByName: (name) => iter([...files].filter(([, f]) => f.parents.includes(id) && f.name === name && !f.trashed).map(([fid]) => file(fid))),
    getFiles: () => iter([...files].filter(([, f]) => f.parents.includes(id) && !f.trashed).map(([fid]) => file(fid))),
    createFolder: (name) => { const fid = 'folder' + (++n); folders.set(fid, { name, parent: id, trashed: false }); return folder(fid); },
    createFile: (a, content, mime) => {
      const fid = 'file' + (++n);
      files.set(fid, typeof a === 'string' ? { name: a, content, mime, parents: [id], trashed: false } : { name: a.name, content: a.bytes, mime: a.mime, parents: [id], trashed: false });
      return file(fid);
    },
  });
  const file = (id) => {
    const f = files.get(id);
    return {
      getId: () => id, getName: () => f.name, getUrl: () => 'https://drive.google.com/file/d/' + id,
      getBlob: () => ({ getDataAsString: () => f.content, getBytes: () => f.content, getContentType: () => f.mime }),
      setContent: (c) => { f.content = c; }, setDescription: (d) => { f.description = d; }, setTrashed: (v) => { f.trashed = v; },
      getParents: () => iter(f.parents.map(folder)),
    };
  };
  // Google Calendar: calendars with events (times in UTC, like Session/calendar time zone below).
  const cals = new Map();
  let evn = 0;
  const eventObj = (cal, e) => ({
    getId: () => e.id, getTitle: () => e.title, getLocation: () => e.location || '', getDescription: () => e.description || '',
    setTitle: (v) => { e.title = v; }, setDescription: (v) => { e.description = v; }, setLocation: (v) => { e.location = v; },
    setTime: (st, en) => { Object.assign(e, { allDay: false, start: st, end: en }); }, setAllDayDate: (d) => { Object.assign(e, { allDay: true, start: d, end: null }); },
    setTag: (k, v) => { e.tags[k] = v; }, getTag: (k) => e.tags[k] ?? null, deleteEvent: () => { cal.events.delete(e.id); },
    isAllDayEvent: () => e.allDay, getStartTime: () => e.start, getEndTime: () => e.end,
    getAllDayStartDate: () => new Date(e.start.toISOString().slice(0, 10) + 'T00:00:00Z'),
    getAllDayEndDate: () => new Date(new Date(e.start.toISOString().slice(0, 10) + 'T00:00:00Z').getTime() + 86400000),
  });
  const calendarObj = (id) => {
    const cal = cals.get(id);
    const add = (e) => { const ev = { id: 'ev' + (++evn) + '@google.com', tags: {}, ...e }; cal.events.set(ev.id, ev); return eventObj(cal, ev); };
    return {
      getId: () => id, getName: () => cal.name, isOwnedByMe: () => cal.owned, getTimeZone: () => 'UTC',
      getEventById: (eid) => (cal.events.has(eid) ? eventObj(cal, cal.events.get(eid)) : null),
      createEvent: (title, start, end) => add({ title, start, end, allDay: false }),
      createAllDayEvent: (title, date) => add({ title, start: date, end: null, allDay: true }),
      getEvents: (from, to) => [...cal.events.values()].filter((e) => e.start >= from && e.start < to).map((e) => eventObj(cal, e)),
    };
  };
  const addCalendar = (id, name, owned = true) => { cals.set(id, { name, owned, events: new Map() }); return calendarObj(id); };
  const services = {
    CalendarApp: {
      getAllCalendars: () => [...cals.keys()].map(calendarObj),
      getCalendarById: (id) => (cals.has(id) ? calendarObj(id) : null),
    },
    Session: { getScriptTimeZone: () => 'UTC' },
    DriveApp: {
      createFolder: (name) => { const fid = 'folder' + (++n); folders.set(fid, { name, parent: null, trashed: false }); return folder(fid); },
      getFolderById: (id) => { if (!folders.has(id)) throw new Error('not found'); return folder(id); },
      getFileById: (id) => { if (!files.has(id)) throw new Error('not found'); return file(id); },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { createTextOutput: (text) => ({ text, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    Utilities: {
      getUuid: () => Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2),
      base64Decode: (s) => 'bytes:' + s, base64Encode: (b) => String(b).replace(/^bytes:/, ''),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }), formatDate: (d) => d.toISOString().slice(0, 10),
      parseDate: (str) => new Date(str.replace(' ', 'T') + ':00Z'), base64EncodeWebSafe: (str) => 'b64-' + str.replace(/\W/g, ''),
    },
    Logger: { log: () => {} },
  };
  return { services, files, folders, cals, addCalendar };
}

async function readText(path) {
  if (typeof readFile === 'function') return readFile(path); // JavaScriptCore
  const fs = await import('node:fs');
  return fs.readFileSync(path, 'utf8');
}

const src = await readText('server/Code.gs');
const fake = fakeGoogle();
const names = Object.keys(fake.services);
const gas = new Function(...names, src + '\nreturn { setup, resetKey, doPost, handle_, applyChanges_, changesSince_, eventFor_, planCalendar_ };')(...names.map((k) => fake.services[k]));
const KEY = gas.setup();
const URL_ = 'https://script.google.com/macros/s/test/exec';
// What a device sends/receives goes through JSON, like over the network:
const server = (body) => JSON.parse(JSON.stringify(gas.handle_(JSON.parse(JSON.stringify(body)))));
const viaPost = (body) => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(body) } }).text);

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
store.disablePersistence();
sync.setTransport(async (url, body) => { eq(url, URL_, 'url'); return viaPost(body); });

/* ---------------- server ---------------- */

await test('server: key is required', async () => {
  eq(server({ op: 'ping', key: 'wrong' }).error, 'unauthorized');
  eq(server({ op: 'ping' }).error, 'unauthorized');
  const p = server({ op: 'ping', key: KEY });
  ok(p.ok, 'ping ok'); eq(p.rev, 0); ok(/drive\.google\.com/.test(p.folderUrl), 'folder url');
});

await test('server: newest change wins, revisions only grow', () => {
  const data = { rev: 0, items: {} };
  gas.applyChanges_(data, { todos: [{ id: 'a', title: 'v1', updatedAt: '2026-01-01T00:00:00Z' }] });
  gas.applyChanges_(data, { todos: [{ id: 'a', title: 'old', updatedAt: '2025-12-31T00:00:00Z' }] });
  eq(data.items.todos.a.title, 'v1', 'older change ignored');
  const r = gas.applyChanges_(data, { todos: [{ id: 'a', title: 'v2', updatedAt: '2026-01-02T00:00:00Z' }, { bad: true }] });
  eq([r.accepted, data.items.todos.a.title, data.rev], [1, 'v2', 2]);
  eq(gas.changesSince_(data, 1).todos.map((x) => x.title), ['v2']);
  eq(gas.changesSince_(data, 2), {});
});

await test('server: documents upload, download, and only from our folder', () => {
  const up = server({ op: 'upload', key: KEY, docId: 'd1', name: 'Grundriss.pdf', mime: 'application/pdf', data: 'SGVsbG8=' });
  ok(up.ok && up.driveId, 'uploaded');
  const down = server({ op: 'download', key: KEY, driveId: up.driveId });
  eq([down.name, down.mime, down.data], ['Grundriss.pdf', 'application/pdf', 'SGVsbG8=']);
  // a file elsewhere in Drive can't be read with the sync key
  const other = fake.services.DriveApp.createFolder('Private').createFile('secret.txt', 'x', 'text/plain');
  eq(server({ op: 'download', key: KEY, driveId: other.getId() }).error, 'not found');
  // deleting the document (tombstone) moves the Drive file to the bin
  server({ op: 'sync', key: KEY, since: 0, changes: { documents: [{ id: 'd1', name: 'Grundriss.pdf', driveId: up.driveId, updatedAt: '2026-01-01T00:00:00Z' }] } });
  server({ op: 'sync', key: KEY, since: 0, changes: { documents: [{ id: 'd1', deleted: true, updatedAt: '2026-01-02T00:00:00Z' }] } });
  ok(fake.files.get(up.driveId).trashed, 'trashed in Drive');
});

await test('server: keeps a daily backup', () => {
  const names = [...fake.files.values()].filter((f) => !f.trashed).map((f) => f.name);
  ok(names.includes('hmw-data.json'), 'data file');
  ok(names.some((x) => /^hmw-backup-\d{4}-\d{2}-\d{2}\.json$/.test(x)), 'backup file');
});

/* ---------------- app ⇄ server ---------------- */

let bathA;
await test('device A connects and uploads its data', async () => {
  ['bathroom', 'kitchen'].forEach((key, i) => store.create('trades', { key, name: key, order: i }));
  bathA = store.tradesSorted()[0];
  store.create('companies', { name: 'Huber', tradeIds: [bathA.id] });
  store.create('todos', { title: 'Fliesen aussuchen', done: false });
  store.updateSettings({ partnerName: 'P' });
  await sync.connect(URL_, KEY);
  eq(sync.sync.state, 'idle', 'state ' + sync.sync.error);
  const all = server({ op: 'sync', key: KEY, since: 0, changes: {} }).changes;
  eq([all.trades.length, all.companies.length, all.todos.length, all.settings[0].partnerName], [2, 1, 1, 'P']);
});

await test('changes from another device arrive; newer edits win', async () => {
  const todo = store.list('todos')[0];
  // device B renames the todo (later) and adds a note
  server({ op: 'sync', key: KEY, since: 0, changes: {
    todos: [{ ...todo, title: 'Fliesen im Schauraum aussuchen', updatedAt: later(todo.updatedAt, 5000) }],
    notes: [{ id: 'n1', title: 'Maße Bad', body: '2,40 × 1,85', updatedAt: later(todo.updatedAt, 6000) }],
  } });
  await sync.syncNow();
  eq(store.get('todos', todo.id).title, 'Fliesen im Schauraum aussuchen');
  eq(store.get('notes', 'n1').title, 'Maße Bad');
  // an older edit from B does not overwrite
  server({ op: 'sync', key: KEY, since: 0, changes: { todos: [{ ...todo, title: 'stale', updatedAt: '2000-01-01T00:00:00Z' }] } });
  await sync.syncNow();
  eq(store.get('todos', todo.id).title, 'Fliesen im Schauraum aussuchen');
});

await test('local edits and deletions reach the server', async () => {
  const c = store.list('companies')[0];
  store.update('companies', c.id, { phones: ['+43 1 234'] });
  store.remove('notes', 'n1');
  await sync.syncNow();
  const all = server({ op: 'sync', key: KEY, since: 0, changes: {} }).changes;
  eq(all.companies.find((x) => x.id === c.id).phones, ['+43 1 234']);
  eq(all.notes.find((x) => x.id === 'n1').deleted, true);
});

await test('a new device joining reuses the shared default trades', async () => {
  const remote = server({ op: 'sync', key: KEY, since: 0, changes: {} }).changes.trades;
  // simulate a fresh phone: own default trades (other ids) + a company on its own "bathroom"
  const own = store.create('trades', { key: 'bathroom', name: 'Bad / WC', order: 0 });
  const comp = store.create('companies', { name: 'Novak', tradeIds: [own.id] });
  const before = store.list('trades').length;
  eq(store.adoptRemoteTrades(remote), 1, 'one trade matched');
  eq(store.get('trades', own.id), null, 'local duplicate gone');
  eq(store.list('trades').length, before - 1);
  eq(store.get('companies', comp.id).tradeIds, [bathA.id], 'company now points to the shared trade');
});

await test('links sync; an old script (v1) is detected and links follow after its update', async () => {
  // Simulate the old script: it reports no version and ignores collections it doesn't know.
  const OLD = ['trades', 'companies', 'entries', 'todos', 'contacts', 'notes', 'documents', 'settings'];
  const oldScript = (body) => {
    const changes = Object.fromEntries(Object.entries(body.changes || {}).filter(([c]) => OLD.includes(c)));
    const res = viaPost({ ...body, changes });
    delete res.version;
    return res;
  };
  sync.setTransport(async (url, body) => oldScript(body));
  const link = store.create('links', { title: 'Fliesen', url: 'https://fliesen.at', tags: ['Shop'] });
  await sync.syncNow();
  eq(sync.sync.outdated, true, 'outdated detected');
  ok(!(server({ op: 'sync', key: KEY, since: 0, changes: {} }).changes.links || []).length, 'old script dropped the link');
  // The user updates the script: the next sync sends everything once.
  sync.setTransport(async (url, body) => viaPost(body));
  await sync.syncNow();
  eq(sync.sync.outdated, false);
  eq(server({ op: 'sync', key: KEY, since: 0, changes: {} }).changes.links.map((l) => l.id), [link.id], 'link arrived');
  eq(server({ op: 'ping', key: KEY }).version, 4);
});

await test('server: unknown collection names are accepted, bad ones ignored', () => {
  const data = { rev: 0, items: {} };
  const r = gas.applyChanges_(data, { recipes: [{ id: 'r1', updatedAt: '2026-01-01T00:00:00Z' }], __proto__x: [{ id: 'x', updatedAt: '2026-01-01T00:00:00Z' }], 'Bad-Name': [{ id: 'y', updatedAt: '2026-01-01T00:00:00Z' }] });
  eq([r.accepted, Object.keys(data.items)], [1, ['recipes']]);
  eq(Object.keys(gas.changesSince_(data, 0)), ['recipes']);
});

/* ---------------- shared Google Calendar ---------------- */

await test('calendar: which items become events', () => {
  const items = { companies: { c1: { id: 'c1', name: 'Huber', address: 'Hauptstr. 1', phones: ['01 234'], people: [{ id: 'p1', name: 'Fr. Maier', phone: '0664 1' }] } } };
  eq(gas.eventFor_('todos', { id: 't', title: 'Anrufen', due: '2026-12-10', cal: false }, items), null, 'not ticked');
  eq(gas.eventFor_('todos', { id: 't', title: 'Anrufen', due: '', cal: true }, items), null, 'no date');
  eq(gas.eventFor_('todos', { id: 't', title: 'Anrufen', due: '2026-12-10', cal: true, done: true }, items), null, 'done');
  const td = gas.eventFor_('todos', { id: 't', title: 'Anrufen', due: '2026-12-10', time: '09:30', cal: true, companyId: 'c1', personId: 'p1' }, items);
  eq([td.title, td.date, td.time, td.minutes, td.description], ['Huber: Anrufen', '2026-12-10', '09:30', 15, 'Huber\nFr. Maier · 0664 1\n\n— Project HMW']);
  const ap = gas.eventFor_('entries', { id: 'e', type: 'appointment', title: 'Besichtigung', date: '2026-12-11', time: '', cal: true, companyId: 'c1' }, items);
  eq([ap.title, ap.time, ap.location, ap.description], ['Huber: Besichtigung', '', 'Hauptstr. 1', 'Huber\n01 234\n\n— Project HMW']);
  eq(gas.eventFor_('entries', { id: 'e', type: 'call', date: '2026-12-11', cal: true, companyId: 'c1' }, items), null, 'only appointments');
});

await test('calendar: script without calendar answers as before', async () => {
  const p = server({ op: 'ping', key: KEY });
  eq([p.version, p.calendar], [4, null]);
  eq(server({ op: 'events', key: KEY, from: '2026-12-01', to: '2026-12-31' }).events, []);
  await sync.syncNow();
  eq([sync.sync.version, sync.sync.calendar, sync.calendarAvailable(), sync.calendarOn()], [4, null, true, false]);
});

let calTodo, calAppt, shared;
await test('calendar: choose it, ticked todos and appointments become events', async () => {
  shared = fake.addCalendar('shared@group.calendar.google.com', 'Project HMW');
  fake.addCalendar('me@gmail.com', 'Christian');
  const { calendars } = await sync.listCalendars();
  eq(calendars.map((c) => c.name), ['Project HMW', 'Christian']);
  const c = store.list('companies')[0];
  calTodo = store.create('todos', { title: 'Rückruf', due: '2026-12-10', time: '09:30', cal: true, companyId: c.id, done: false });
  calAppt = store.addEntry(c.id, { type: 'appointment', date: '2026-12-11', time: '14:00', title: 'Besichtigung', cal: true });
  store.create('todos', { title: 'Nur in der App', due: '2026-12-12', cal: false, done: false });
  await sync.setCalendar(shared.getId());
  eq(sync.sync.calendar.name, 'Project HMW');
  ok(sync.calendarOn(), 'calendar on');
  await sync.syncNow();
  const evs = [...fake.cals.get(shared.getId()).events.values()];
  eq(evs.map((e) => [e.title, e.tags.hmw, e.allDay]).sort(), [['Huber: Besichtigung', calAppt.id, false], ['Huber: Rückruf', calTodo.id, false]]);
  eq(evs.find((e) => e.tags.hmw === calAppt.id).start.toISOString(), '2026-12-11T14:00:00.000Z');
});

await test('calendar: edits update the same event; done or unticked removes it', async () => {
  const before = [...fake.cals.get(shared.getId()).events.keys()];
  store.update('entries', calAppt.id, { time: '15:30' });
  await sync.syncNow();
  const evs = fake.cals.get(shared.getId()).events;
  eq([...evs.keys()], before, 'same events');
  eq([...evs.values()].find((e) => e.tags.hmw === calAppt.id).start.toISOString(), '2026-12-11T15:30:00.000Z');
  store.update('todos', calTodo.id, { done: true });
  store.update('entries', calAppt.id, { cal: false });
  await sync.syncNow();
  eq(evs.size, 0, 'both removed');
  store.update('todos', calTodo.id, { done: false, time: '' });
  await sync.syncNow();
  eq([...evs.values()].map((e) => [e.title, e.allDay]), [['Huber: Rückruf', true]], 'back, as all-day event');
});

await test('calendar: the app reads all events and knows which came from the app', async () => {
  shared.createEvent('Zahnarzt', new Date('2026-12-10T08:00:00Z'), new Date('2026-12-10T09:00:00Z'));
  const events = await sync.fetchEvents('2026-12-01', '2026-12-31', { force: true });
  eq(events.map((e) => [e.title, e.item, e.allDay, e.start]).sort(), [['Huber: Rückruf', calTodo.id, true, '2026-12-10'], ['Zahnarzt', '', false, '2026-12-10T08:00:00.000Z']]);
  ok(events.every((e) => e.url.startsWith('https://calendar.google.com/')), 'links');
  eq(server({ op: 'events', key: KEY, from: '2026-01-01', to: '2027-12-31' }).error, 'bad range', 'range limit');
});

await test('calendar: many items go in over several syncs', async () => {
  for (let i = 0; i < 30; i++) store.create('todos', { title: 'T' + i, due: '2026-12-20', cal: true, done: false });
  await sync.syncNow();
  ok(sync.sync.calendar.pending > 0, 'some still pending');
  await sync.syncNow();
  eq(sync.sync.calendar.pending, 0);
  eq(fake.cals.get(shared.getId()).events.size, 32, '30 todos + Rückruf + the dentist');
});

await test('calendar: stop using it', async () => {
  await sync.setCalendar('');
  eq([sync.sync.calendar, sync.calendarOn()], [null, false]);
  eq(server({ op: 'setCalendar', key: KEY, id: 'nope' }).error, 'calendar not found');
});

/* ---------------- photos (script v4) ---------------- */

await test('photos: folder per photo folder, previews in batches, only our files', () => {
  const folderOf = (fileId) => fake.folders.get(fake.files.get(fileId).parents[0]);
  const up = (photoId, folder = '2026-12-06 Bad - Abbruch') => server({ op: 'uploadPhoto', key: KEY, photoId, albumId: 'alb1', folder,
    name: photoId + '.webp', mime: 'image/webp', data: 'SGVsbG8=', thumb: 'VGh1bWI=', thumbMime: 'image/webp' });
  const a = up('p1'), b = up('p2', 'ignored: the folder exists already');
  ok(a.ok && a.driveId && a.thumbId, 'uploaded');
  eq(folderOf(a.driveId).name, '2026-12-06 Bad - Abbruch');
  eq(fake.files.get(a.driveId).parents, fake.files.get(b.driveId).parents, 'same Drive folder');
  const photosRoot = fake.folders.get(folderOf(a.driveId).parent);
  eq(photosRoot.name, 'Photos');
  eq(folderOf(a.thumbId).name, '_thumbnails');
  // previews: several per call, unknown and foreign ids are left out
  const other = fake.services.DriveApp.createFolder('Private').createFile('secret.txt', 'x', 'text/plain');
  const th = server({ op: 'thumbs', key: KEY, ids: [a.thumbId, b.thumbId, 'nope', other.getId()] });
  eq(Object.keys(th.files).sort(), [a.thumbId, b.thumbId].sort());
  eq(th.files[a.thumbId].data, 'VGh1bWI=');
  eq(server({ op: 'download', key: KEY, driveId: a.driveId }).data, 'SGVsbG8=', 'full photo readable');
  eq(server({ op: 'uploadPhoto', key: KEY, photoId: 'p3', albumId: '../x', folder: 'x', name: 'a', data: 'SGVsbG8=' }).error, 'bad folder');

  // renaming the folder in the app renames it in Drive
  const t0 = '2026-12-06T10:00:00.000Z';
  const albumItem = (patch, at) => ({ albums: [{ id: 'alb1', title: 'Bad – Abbruch', date: '2026-12-06', updatedAt: at, ...patch }] });
  server({ op: 'sync', key: KEY, since: 0, changes: { ...albumItem({}, t0), photos: [
    { id: 'p1', albumId: 'alb1', driveId: a.driveId, thumbId: a.thumbId, updatedAt: t0 },
    { id: 'p2', albumId: 'alb1', driveId: b.driveId, thumbId: b.thumbId, updatedAt: t0 }] } });
  server({ op: 'sync', key: KEY, since: 0, changes: albumItem({ title: 'Bad: Abbruch/Rohbau', date: '2026-12-08' }, '2026-12-07T10:00:00.000Z') });
  eq(folderOf(a.driveId).name, '2026-12-08 Bad- Abbruch-Rohbau');
  // deleting a photo trashes the photo and its preview; the tombstone keeps the ids
  const r = server({ op: 'sync', key: KEY, since: 0, changes: { photos: [{ id: 'p1', deleted: true, updatedAt: '2026-12-08T10:00:00.000Z' }] } });
  ok(fake.files.get(a.driveId).trashed && fake.files.get(a.thumbId).trashed, 'photo + preview trashed');
  eq(r.changes.photos.find((x) => x.id === 'p1').driveId, a.driveId);
  // deleting the folder trashes the Drive folder
  server({ op: 'sync', key: KEY, since: 0, changes: { albums: [{ id: 'alb1', deleted: true, updatedAt: '2026-12-09T10:00:00.000Z' }],
    photos: [{ id: 'p2', deleted: true, updatedAt: '2026-12-09T10:00:00.000Z' }] } });
  ok(folderOf(b.driveId).trashed, 'Drive folder trashed');
  ok(fake.files.get(b.driveId).trashed, 'its photo trashed');
});

await test('photos: the app uses them only with script v4', async () => {
  eq([sync.sync.version, sync.photosShared()], [4, true]);
  // Let a sync that is still running finish, then sync once.
  const settle = async () => { await sync.settled(); await sync.syncNow(); };
  await settle(); // a sync may still be running from before
  sync.setTransport(async (url, body) => { const res = viaPost(body); if (body.op === 'sync' || body.op === 'ping') res.version = 3; return res; });
  await settle();
  eq(sync.photosShared(), false, 'v3: photos stay on the device');
  eq(await sync.fetchThumbs(['x']), {});
  sync.setTransport(async (url, body) => viaPost(body));
  await settle();
  eq(sync.photosShared(), true);
});

await test('after an update, kinds of data the old version skipped are fetched once', async () => {
  // Another device adds a photo folder; this device still ran an old version that didn't know
  // photo folders: it skipped them but moved its revision past them.
  await sync.settled(); // let a running sync finish
  const r = server({ op: 'sync', key: KEY, since: 0, changes: { albums: [{ id: 'alb-old', title: 'Wohnzimmer', date: '2026-12-01', updatedAt: '2026-12-06T12:00:00.000Z' }] } });
  const cfg = sync.configForTests();
  cfg.rev = r.rev;
  cfg.known = store.COLLECTIONS.filter((c) => c !== 'albums' && c !== 'photos');
  await sync.syncNow();
  eq(store.get('albums', 'alb-old')?.title, 'Wohnzimmer', 'fetched after the update');
  eq(cfg.known, store.COLLECTIONS);
  const before = cfg.rev;
  await sync.syncNow();
  eq(cfg.rev, before, 'only once');
});

await test('wrong key gives a clear error and keeps the device usable', async () => {
  let msg = '';
  try { await sync.connect(URL_, 'nope'); } catch (e) { msg = sync.errorText(e); }
  ok(/key|Schlüssel/.test(msg), 'message: ' + msg);
  try { await sync.connect('https://example.com/x', KEY); } catch (e) { msg = sync.errorText(e); }
  ok(/URL/.test(msg), 'message: ' + msg);
});

log(`\nsync: ${passed} passed, ${failed} failed`);
if (failed) { if (globalThis.process) process.exit(1); else throw new Error(failed + ' sync test(s) failed'); }
