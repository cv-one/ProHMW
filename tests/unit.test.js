// Unit tests for the non-UI logic. Run with:  ./scripts/test.sh
// (uses macOS' built-in JavaScriptCore, or Node.js if installed).

// ---- minimal browser stubs so the modules load headless ----
const mem = {};
// (Only define what's missing: newer Node versions have read-only `navigator`.)
if (!globalThis.localStorage) globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
if (!globalThis.navigator) globalThis.navigator = { language: 'en-GB' };
const log = globalThis.console?.log ? (...a) => console.log(...a) : (...a) => print(...a);

const store = await import('../js/store.js');
const utils = await import('../js/utils.js');
const model = await import('../js/model.js');
const i18n = await import('../js/i18n.js');
store.disablePersistence();

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; log('✗ ' + name + '\n    ' + (e && e.message || e)); }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} expected ${B} but got ${A}`);
}
const ok = (v, msg = 'expected truthy') => { if (!v) throw new Error(msg); };

/* ---------------- utils ---------------- */

test('extractContacts finds Austrian/German phone formats and e-mails', () => {
  const text = `Malerei Huber GmbH · Hauptstraße 12, 1010 Wien
    Tel.: +43 1 234 56 78  |  Mobil: 0664 / 123 45 67
    Fax: (01) 234-5679
    E-Mail: office@huber-malerei.at, info [at] huber [dot] at
    Öffnungszeiten 08:00 - 17:00, UID: ATU12345678, IBAN AT12 3456 7890 1234 5678
    Stand: 01.02.2024  FN 123456a`;
  const r = utils.extractContacts(text);
  eq(r.phones, ['+43 1 234 56 78', '0664 / 123 45 67', '(01) 234-5679'], 'phones');
  eq(r.emails.sort(), ['info@huber.at', 'office@huber-malerei.at'], 'emails');
});

test('extractContacts reads tel:/mailto: links from HTML source', () => {
  const r = utils.extractContacts('<a href="tel:+4312345678">Call</a> <a href="mailto:Office@Firma.AT?subject=x">mail</a> <a href="tel:0043 1 2345678">x</a>');
  eq(r.phones, ['+4312345678'], 'phones (0043… is the same number as +43…)');
  eq(r.emails, ['office@firma.at']);
});

test('parseAmount understands German and English number formats', () => {
  eq(utils.parseAmount('8.450,50'), 8450.5);
  eq(utils.parseAmount('8,450.50'), 8450.5);
  eq(utils.parseAmount('€ 12 300'), 12300);
  eq(utils.parseAmount('12.300'), 12300);
  eq(utils.parseAmount('99,9'), 99.9);
  eq(utils.parseAmount('1,250'), 1250);
  eq(utils.parseAmount(''), null);
  eq(utils.parseAmount('abc'), null);
});

test('dates: parseDate is local, addDays and daysFromToday', () => {
  const d = utils.parseDate('2026-03-01');
  eq([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 2, 1]);
  eq(utils.addDays('2026-02-27', 3), '2026-03-02');
  eq(utils.daysFromToday(utils.todayStr()), 0);
  eq(utils.daysFromToday(utils.addDays(utils.todayStr(), -4)), -4);
});

test('makeIcs builds a valid all-day and timed event', () => {
  const allDay = utils.makeIcs({ uid: 'x', title: 'Site visit; bath', date: '2026-12-10' });
  ok(allDay.includes('DTSTART;VALUE=DATE:20261210'), 'all-day start');
  ok(allDay.includes('DTEND;VALUE=DATE:20261211'), 'all-day end');
  ok(allDay.includes('SUMMARY:Site visit\\; bath'), 'escaping');
  const timed = utils.makeIcs({ uid: 'y', title: 'T', date: '2026-12-10', time: '14:30' });
  ok(/DTSTART:20261210T\d{6}Z/.test(timed), 'timed start in UTC');
  ok(timed.endsWith('END:VCALENDAR\r\n'), 'CRLF line endings');
});

test('normalizeUrl / hostOf / mailtoHref', () => {
  eq(utils.normalizeUrl('www.firma.at'), 'https://www.firma.at');
  eq(utils.normalizeUrl('http://x.at'), 'http://x.at');
  eq(utils.hostOf('https://www.firma.at/kontakt'), 'firma.at');
  eq(utils.mailtoHref('a@b.at', 'Hi there', 'Line 1\nLine 2'), 'mailto:a@b.at?subject=Hi%20there&body=Line%201%0ALine%202');
});

test('matches is accent- and case-insensitive', () => {
  ok(utils.matches('kuche', 'Küche'));
  ok(utils.matches('bad wc', 'Bad / WC'));
  ok(!utils.matches('elektro', 'Böden'));
});

/* ---------------- model ---------------- */

test('company status only moves forward, except hired/declined', () => {
  eq(model.nextCompanyStatus('new', 'inquiry'), 'contacted');
  eq(model.nextCompanyStatus('offer', 'call'), 'offer');
  eq(model.nextCompanyStatus('contacted', 'offer'), 'offer');
  eq(model.nextCompanyStatus('offer', 'order'), 'hired');
  eq(model.nextCompanyStatus('hired', 'note'), 'hired');
  eq(model.nextCompanyStatus('visit', 'rejection'), 'declined');
});

/* ---------------- store ---------------- */

test('CRUD, waiting list, follow-up and closing', () => {
  const tr = store.create('trades', { name: 'Bad', order: 0 });
  const c = store.create('companies', { name: 'Huber', tradeIds: [tr.id], status: 'new' });
  const inquiry = store.addEntry(c.id, { type: 'inquiry', waiting: true, expectedBy: utils.addDays(utils.todayStr(), -1) });
  eq(store.get('companies', c.id).status, 'contacted', 'status after inquiry');
  eq(store.openWaiting().map((e) => e.id), [inquiry.id], 'open waiting');
  ok(store.isOverdue(inquiry), 'overdue');

  const fu = store.followUp(inquiry.id);
  ok(store.get('entries', inquiry.id).closedAt, 'original closed');
  eq(store.openWaiting().map((e) => e.id), [fu.id], 'follow-up waiting');
  ok(!store.isOverdue(fu), 'follow-up not overdue');

  store.addEntry(c.id, { type: 'offer', amount: 9000 }, { closeOpen: true });
  eq(store.openWaiting().length, 0, 'offer closed waiting items');
  eq(store.get('companies', c.id).status, 'offer');
  eq(store.offersOfTrade(tr.id).map((e) => e.amount), [9000], 'offer comparison');
});

test('deleting a company removes its log entries', () => {
  const c = store.create('companies', { name: 'Temp', tradeIds: [] });
  store.addEntry(c.id, { type: 'call' });
  eq(store.entriesOfCompany(c.id).length, 1);
  store.remove('companies', c.id);
  eq(store.get('companies', c.id), null);
  eq(store.list('entries').filter((e) => e.companyId === c.id).length, 0, 'entries gone');
});

test('mergeStates: newest change wins per item, deletions propagate', () => {
  const a = store.emptyState(), b = store.emptyState();
  a.todos.x = { id: 'x', title: 'old', updatedAt: '2026-01-01T00:00:00Z' };
  b.todos.x = { id: 'x', title: 'new', updatedAt: '2026-01-02T00:00:00Z' };
  a.todos.y = { id: 'y', title: 'only in A', updatedAt: '2026-01-01T00:00:00Z' };
  b.todos.y = { id: 'y', deleted: true, updatedAt: '2026-01-03T00:00:00Z' };
  b.notes.z = { id: 'z', title: 'only in B', updatedAt: '2026-01-01T00:00:00Z' };
  b.settings = { ...b.settings, partnerName: 'Anna', updatedAt: '2026-01-05T00:00:00Z' };
  const m = store.mergeStates(a, b);
  eq(m.todos.x.title, 'new');
  eq(m.todos.y.deleted, true);
  eq(m.notes.z.title, 'only in B');
  eq(m.settings.partnerName, 'Anna');
  eq(store.mergeStates(b, a).todos.x.title, 'new', 'merge is symmetric');
});

test('export → import round-trip adds nothing twice', () => {
  const json = store.exportData();
  eq(store.importData(json), 0, 'no new items when importing own export');
  let threw = false;
  try { store.importData('{"foo":1}'); } catch { threw = true; }
  ok(threw, 'rejects foreign files');
});

/* ---------------- document tags ---------------- */

test('normalizeTags cleans up and keeps existing spellings', () => {
  eq(store.normalizeTags(['  #Angebot ', 'angebot', 'Bad   oben', '', null, 'x'.repeat(50)], ['ANGEBOT']),
    ['ANGEBOT', 'Bad oben', 'x'.repeat(40)]);
});

test('document tags: counts, filter-ready grouping by tag, trade and type', () => {
  const tr = store.create('trades', { key: 'tagtest', name: 'Tagtest', order: -1 });
  const a = store.create('documents', { name: 'angebot.pdf', mime: 'application/pdf', tags: ['Angebot', 'Bad'], tradeId: tr.id });
  const b = store.create('documents', { name: 'foto.jpg', mime: 'image/jpeg', tags: ['Bad'] });
  const c = store.create('documents', { name: 'liste.xlsx', mime: '' });
  const mine = [a, b, c];
  const counts = Object.fromEntries(store.tagCounts('documents').map((x) => [x.tag, x.count]));
  eq([counts.Bad, counts.Angebot], [2, 1]);
  const ids = (groups) => groups.map((g) => [g.key, g.items.map((d) => d.name)]);
  eq(ids(store.groupItems(mine, 'tag')), [['Angebot', ['angebot.pdf']], ['Bad', ['angebot.pdf', 'foto.jpg']], [null, ['liste.xlsx']]]);
  eq(ids(store.groupItems(mine, 'type')), [['pdf', ['angebot.pdf']], ['image', ['foto.jpg']], ['office', ['liste.xlsx']]]);
  eq(ids(store.groupItems(mine, 'trade')), [[tr.id, ['angebot.pdf']], [null, ['foto.jpg', 'liste.xlsx']]]);
  eq(store.groupItems([], 'none'), []);
  mine.forEach((d) => store.remove('documents', d.id));
  store.remove('trades', tr.id);
});

test('tags: bulk add/remove, rename (merging), delete', () => {
  const L = (title, tags) => store.create('links', { title, url: 'https://' + title + '.at', tags });
  const a = L('a', ['Shop']), b = L('b', ['shop', 'Video']), c = L('c', []);
  const tagsOf = () => [a, b, c].map((x) => store.get('links', x.id).tags);
  eq(store.retag('links', [a.id, c.id], ['inspiration'], []), 2);
  eq(tagsOf(), [['Shop', 'inspiration'], ['shop', 'Video'], ['inspiration']]);
  eq(store.retag('links', [a.id, b.id], [], ['SHOP']), 2, 'removal ignores case');
  eq(tagsOf(), [['inspiration'], ['Video'], ['inspiration']]);
  eq(store.retag('links', [c.id], ['Inspiration'], []), 0, 'no change, no update');
  store.renameTag('links', 'Video', 'Inspiration');
  eq(tagsOf(), [['inspiration'], ['inspiration'], ['inspiration']], 'merged into the existing spelling');
  store.deleteTag('links', 'inspiration');
  eq(tagsOf(), [[], [], []]);
  [a, b, c].forEach((x) => store.remove('links', x.id));
});

test('general entries are contacts with a category; documents can link to them', () => {
  const ins = store.create('contacts', { name: 'Haushaltsversicherung', category: 'insurance', number: 'P-123' });
  const person = store.create('contacts', { name: 'Architektin' });
  const doc = store.create('documents', { name: 'Polizze.pdf', contactId: ins.id });
  ok(store.generalContacts().some((x) => x.id === ins.id) && !store.generalContacts().some((x) => x.id === person.id));
  eq(store.docsOfContact(ins.id).map((d) => d.id), [doc.id]);
  ok(model.contactCategory('insurance') && !model.contactCategory('nope'));
  [ins, person].forEach((x) => store.remove('contacts', x.id)); store.remove('documents', doc.id);
});

test('company contact people: old single name, add/edit/remove, likely person for new entries', () => {
  const c = store.create('companies', { name: 'Huber', tradeIds: [], contactPerson: 'Hr. Huber' });
  eq(store.peopleOf(c).map((p) => p.name), ['Hr. Huber'], 'older data shows up as one person');
  store.savePerson(c.id, { name: '  Fr. Maier ', role: 'Projektleitung', email: 'Maier@Huber.at' });
  let people = store.peopleOf(store.get('companies', c.id));
  eq(people.map((p) => [p.name, p.role, p.email]), [['Hr. Huber', '', ''], ['Fr. Maier', 'Projektleitung', 'maier@huber.at']]);
  ok(people[1].id && people[1].id !== 'p0', 'new person gets an id');
  eq(store.likelyPerson(c.id), '', 'two people, no history: nothing preselected');
  store.addEntry(c.id, { type: 'call', date: '2026-01-02', personId: people[1].id });
  eq(store.likelyPerson(c.id), people[1].id, 'the person of the latest entry');
  store.savePerson(c.id, { ...people[1], phone: '0664 1' });
  store.removePerson(c.id, 'p0');
  const after = store.get('companies', c.id);
  eq([after.people.map((p) => [p.name, p.phone]), after.contactPerson], [[['Fr. Maier', '0664 1']], 'Fr. Maier'], 'first name mirrored for older versions');
  eq(store.cleanPeople([{ name: '' , phone: '1' }, { name: 'X' }]).length, 1, 'rows without a name are dropped');
  store.remove('companies', c.id);
});

test('company todos: contact person and calendar event', () => {
  const c = store.create('companies', { name: 'Huber', tradeIds: [], phones: ['01 234'] });
  store.savePerson(c.id, { name: 'Fr. Maier', phone: '0664 1' });
  const p = store.peopleOf(store.get('companies', c.id))[0];
  const td = store.create('todos', { title: 'Nochmal anrufen', due: '2026-12-10', time: '09:30', companyId: c.id, personId: p.id, notes: 'Angebot' });
  eq(store.todoPerson(td).name, 'Fr. Maier');
  const ev = store.todoEvent(td);
  eq([ev.title, ev.date, ev.time, ev.description], ['Huber: Nochmal anrufen', '2026-12-10', '09:30', 'Huber\nFr. Maier\n0664 1\nAngebot']);
  ok(utils.makeIcs(ev).includes('SUMMARY:Huber: Nochmal anrufen') && utils.makeIcs(ev).includes('DTSTART:'), 'timed calendar event');
  store.removePerson(c.id, p.id);
  eq(store.todoPerson(store.get('todos', td.id)), null, 'a removed person is no longer shown');
  eq(store.todoEvent({ id: 'x', title: 'Fliesen aussuchen', due: '2026-12-11' }).description, '', 'todo without company');
  store.remove('todos', td.id); store.remove('companies', c.id);
});

test('new default trade "planning" is added to existing projects once, with a fixed id', () => {
  const before = store.list('trades').length;
  const nameOf = (k) => 'Name ' + k;
  const added = store.addNewDefaultTrades(model.DEFAULT_TRADES, nameOf);
  const p = store.get('trades', 'trade-planning');
  ok(p && p.key === 'planning' && p.name === 'Name planning' && p.icon === 'plan', 'added with fixed id');
  eq(added, store.list('trades').length - before);
  ok(store.list('trades').every((x) => x.id === p.id || (Number(x.order) || 0) > p.order), 'goes first');
  eq(store.addNewDefaultTrades(model.DEFAULT_TRADES, nameOf), 0, 'only once');
  store.remove('trades', p.id);
  eq(store.addNewDefaultTrades(model.DEFAULT_TRADES, nameOf), 0, 'a deleted one stays deleted');
  ok(model.DEFAULT_TRADES.filter((d) => !d.added).length === 5, 'the original five are seeded as before');
});

test('calendar: month grid, Google event days, app dates', () => {
  const g = utils.monthGrid('2026-12');
  eq([g.from, g.to, g.days.length], ['2026-11-30', '2027-01-10', 42], 'Monday first, 6 weeks');
  eq([utils.addMonths('2026-12', 1), utils.addMonths('2026-01', -1)], ['2027-01', '2025-12']);
  eq(utils.eventDays({ allDay: true, start: '2026-12-24', end: '2026-12-27' }).days, ['2026-12-24', '2026-12-25', '2026-12-26'], 'end is exclusive');
  eq(utils.eventDays({ allDay: true, start: '2026-12-24', end: '2026-12-24' }).days, ['2026-12-24']);
  const local = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString();
  const timed = utils.eventDays({ allDay: false, start: local(2026, 12, 10, 8, 0), end: local(2026, 12, 10, 9, 30) });
  eq([timed.days, timed.time, timed.endTime], [['2026-12-10'], '08:00', '09:30']);
  eq(utils.eventDays({ allDay: false, start: local(2026, 12, 10, 22, 0), end: local(2026, 12, 11, 0, 0) }).days, ['2026-12-10'], 'ends at midnight: one day');

  const c = store.create('companies', { name: 'Huber', tradeIds: [] });
  const td = store.create('todos', { title: 'Rückruf', due: '2026-12-10', time: '09:30', cal: true, done: false });
  const ap = store.addEntry(c.id, { type: 'appointment', date: '2026-12-11', time: '14:00', title: 'Besichtigung' });
  const call = store.addEntry(c.id, { type: 'call', date: '2026-12-02', waiting: true, expectedBy: '2026-12-09' });
  const offer = store.addEntry(c.id, { type: 'offer', date: '2026-11-20', validUntil: '2026-12-31', amount: 100 });
  const list = store.calendarDates('2026-12-01', '2026-12-31').filter((x) => [td.id, ap.id, call.id, offer.id].includes(x.id));
  eq(list.map((x) => [x.kind, x.date, x.deadline || '', !!x.cal]), [
    ['log', '2026-12-02', '', false], ['deadline', '2026-12-09', 'waiting', false], ['todo', '2026-12-10', '', true],
    ['appointment', '2026-12-11', '', false], ['deadline', '2026-12-31', 'offer', false]]);
  ok(store.hasCalendarItem(td.id) && store.hasCalendarItem(ap.id) && !store.hasCalendarItem('nope'));
  [ap, call, offer].forEach((e) => store.remove('entries', e.id)); store.remove('todos', td.id); store.remove('companies', c.id);
});

test('document dates: read from PDF/EXIF bytes, periods, month groups, origin', () => {
  eq(utils.embeddedDate('%PDF-1.7 ... /Producer (Word) /CreationDate (D:20260312094500+01\'00\') /ModDate (D:20260401)'), '2026-03-12');
  eq(utils.embeddedDate('<x:xmpmeta><xmp:CreateDate>2025-11-03T10:00:00Z</xmp:CreateDate>'), '2025-11-03');
  eq(utils.embeddedDate('Exif..2026:02:14 18:30:00..2026:02:10 09:15:22..'), '2026-02-10', 'earliest EXIF date = taken');
  eq(utils.embeddedDate('/ModDate (D:20240105)'), '2024-01-05', 'modification date as last resort');
  eq(utils.embeddedDate('nothing here 1234:99:99 00:00:00 /CreationDate (D:18990101)'), '', 'implausible dates ignored');
  const today = utils.todayStr(), year = today.slice(0, 4);
  ok(utils.inPeriod(today, '30d') && !utils.inPeriod(utils.addDays(today, -40), '30d'));
  ok(utils.inPeriod(year + '-01-01', 'year') && utils.inPeriod((+year - 1) + '-06-01', 'lastYear'));
  ok(utils.inPeriod('2026-03-05', 'custom', '2026-03-01', '2026-03-31') && !utils.inPeriod('2026-04-01', 'custom', '', '2026-03-31'));
  ok(utils.inPeriod('', 'all') && !utils.inPeriod('', 'year'));
  const comp = store.create('companies', { name: 'X' });
  const a = store.create('documents', { name: 'a.pdf', date: '2026-03-12', companyId: comp.id });
  const b = store.create('documents', { name: 'b.jpg', date: '2026-03-01' });
  const c = store.create('documents', { name: 'c.pdf', date: '2025-12-24' });
  eq(store.groupItems([a, b, c], 'month').map((g) => [g.key, g.items.length]), [['2026-03', 2], ['2025-12', 1]]);
  eq([a, b].map(store.docOrigin), ['company', 'internal']);
  eq(store.itemDate({ createdAt: '2026-05-06T10:00:00Z' }), '2026-05-06', 'older documents fall back to the upload day');
  [a, b, c].forEach((d) => store.remove('documents', d.id)); store.remove('companies', comp.id);
});

/* ---------------- i18n ---------------- */

const photos = await import('../js/photos.js');

test('photos: size on import, date taken, folder names', () => {
  eq(photos.fitSize(4080, 3072, photos.PHOTO_MAX), { w: 3200, h: 2409 }, 'Pixel photo, landscape');
  eq(photos.fitSize(3072, 4080, photos.PHOTO_MAX), { w: 2409, h: 3200 }, 'portrait');
  eq(photos.fitSize(1200, 900, photos.PHOTO_MAX), { w: 1200, h: 900 }, 'never enlarged');
  eq(photos.fitSize(3200, 2409, photos.THUMB_MAX), { w: 640, h: 482 }, 'preview');
  eq(photos.photoTakenAt('Exif..2026:12:06 14:31:05..2026:12:06 14:30:59..'), '2026-12-06T14:30', 'earliest EXIF date');
  eq(photos.photoTakenAt('1980:01:01 00:00:00 2026:13:01 10:00:00'), '', 'implausible dates ignored');
  ok(photos.isImageFile({ name: 'IMG_1.HEIC', type: '' }) && photos.isImageFile({ name: 'x', type: 'image/png' }), 'images');
  ok(!photos.isImageFile({ name: 'Angebot.pdf', type: 'application/pdf' }), 'no PDFs');
  eq(store.albumFolderName({ title: 'Bad: Abbruch/Rohbau', date: '2026-12-08' }), '2026-12-08 Bad- Abbruch-Rohbau', 'same as the script');
  eq(store.albumFolderName({ title: '  ' }), 'Album');
});

test('photo folders: order, cover, links, delete with photos', () => {
  const tr = store.tradesSorted()[0];
  const co = store.create('companies', { name: 'Fliesen Huber', tradeIds: [tr.id] });
  const a1 = store.create('albums', { title: 'Bad – Abbruch', date: '2026-11-02', tradeIds: [tr.id], companyIds: [], tags: [] });
  const a2 = store.create('albums', { title: 'Bad – Fliesen', date: '2026-12-01', tradeIds: [], companyIds: [co.id], tags: ['Fortschritt'] });
  eq(store.albumsSorted().slice(0, 2).map((a) => a.id), [a2.id, a1.id], 'newest first');
  const p2 = store.create('photos', { albumId: a1.id, taken: '2026-11-02T10:05', name: 'b.webp' });
  const p1 = store.create('photos', { albumId: a1.id, taken: '2026-11-02T09:00', name: 'a.webp' });
  eq(store.photosOf(a1.id).map((p) => p.id), [p1.id, p2.id], 'in the order taken');
  eq(store.albumCover(a1).id, p1.id, 'first photo is the cover');
  store.update('albums', a1.id, { coverId: p2.id });
  eq(store.albumCover(store.get('albums', a1.id)).id, p2.id, 'chosen cover');
  eq(store.albumsFor({ tradeId: tr.id }).map((a) => a.id), [a1.id]);
  eq(store.albumsFor({ companyId: co.id }).map((a) => a.id), [a2.id]);
  ok(store.tagNames('albums').includes('Fortschritt'), 'tags per collection');
  store.remove('albums', a1.id);
  ok(!store.get('photos', p1.id) && !store.get('photos', p2.id), 'photos go with their folder');
  ok(store.getState().photos[p1.id].deleted, 'as tombstones');
  eq(store.photosOf(a1.id), []);
});

test('every t() key used in the code exists in both languages', () => {
  const used = globalThis.__usedKeys || [];
  ok(used.length > 100 || !globalThis.__usedKeys, 'key list looks incomplete: ' + used.length);
  // Keys built at runtime ('entry.' + type etc.):
  const dynamic = [
    ...model.ENTRY_TYPES.flatMap((x) => ['entry.' + x.id, 'entry.titlePh.' + x.id]),
    ...model.COMPANY_STATUS.map((x) => 'cstatus.' + x),
    ...model.TRADE_STATUS.map((x) => 'tstatus.' + x),
    ...model.DEFAULT_TRADES.map((x) => 'trade.d.' + x.key),
    ...['saved', 'saving', 'error'].map((x) => 'status.' + x),
    ...['overdue', 'today', 'week', 'later', 'someday', 'done'].map((x) => 'todo.g.' + x),
    ...['tomorrow', 'in3', 'week', 'twoWeeks'].map((x) => 'todo.dueIn.' + x),
    ...['auto', 'start'].flatMap((x) => ['update.mode.' + x, 'update.modeHint.' + x]),
    ...['bronze', 'sage', 'slate', 'rose'].map((x) => 'accent.' + x),
    ...['albums', 'photos'].map((x) => 'photos.mode.' + x),
    ...['large', 'medium'].map((x) => 'photos.size.' + x),
    ...['all', 'wifi', 'thumbs'].flatMap((x) => ['photoCache.' + x, 'photoCache.hint.' + x]),
    ...store.CAL_KINDS.flatMap((x) => ['cal.kinds.' + x, 'cal.kind.' + x]),
    ...['internal', 'synced', 'other'].map((x) => 'cal.src.' + x),
    ...['waiting', 'offer'].map((x) => 'cal.deadline.' + x),
    ...['none', 'trade', 'tag', 'type', 'month'].map((x) => 'docs.group.' + x),
    ...['all', 'company', 'general', 'internal'].map((x) => 'docs.origin.' + x),
    ...['all', '30d', '12m', 'year', 'lastYear', 'custom'].map((x) => 'docs.period.' + x),
    ...['new', 'old', 'name'].map((x) => 'docs.sort.' + x),
    ...store.DOC_KINDS.map((x) => 'docs.type.' + x),
    ...['name', 'new', 'site'].map((x) => 'links.sort.' + x),
    ...model.CONTACT_CATEGORIES.map((x) => 'gcat.' + x.id),
    ...['home', 'explorer', 'waiting', 'todos', 'general', 'contacts', 'docs', 'links', 'notes', 'settings', 'more', 'calendar'].map((x) => 'nav.' + x),
  ];
  const missing = [...used, ...dynamic].filter((k) => !i18n.hasKey(k));
  eq(missing, [], 'missing translation keys');
});

test('no unused translation keys (keeps the dictionary tidy)', () => {
  if (!globalThis.__usedKeys) return;
  const used = new Set(globalThis.__usedKeys);
  const dynamicPrefixes = ['docs.origin.', 'docs.period.', 'docs.sort.', 'docs.group.', 'docs.type.', 'links.sort.', 'gcat.', 'entry.', 'cstatus.', 'tstatus.', 'trade.d.', 'status.', 'todo.g.', 'todo.dueIn.', 'update.mode.', 'update.modeHint.', 'accent.', 'photos.mode.', 'photos.size.', 'photoCache.', 'cal.kinds.', 'cal.kind.', 'cal.src.', 'cal.deadline.', 'nav.'];
  const unused = i18n.allKeys().filter((k) => !used.has(k) && !dynamicPrefixes.some((p) => k.startsWith(p)));
  eq(unused, [], 'unused keys');
});

test('plural and placeholders', () => {
  eq(i18n.t('home.nCompanies', { n: 1 }), '1 company');
  eq(i18n.t('home.nCompanies', { n: 3 }), '3 companies');
});

log(`\n${passed} passed, ${failed} failed`);
if (failed) { if (globalThis.process) process.exit(1); else throw new Error(failed + ' test(s) failed'); }
