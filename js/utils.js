// Small, dependency-free helpers. Nothing in here touches the DOM except
// download()/share helpers at the bottom, so it can be unit-tested headless.

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID)
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const nowIso = () => new Date().toISOString();

const z = (n) => String(n).padStart(2, '0');
export const toDateStr = (d) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());

/** Parse 'YYYY-MM-DD' as a *local* date (new Date('YYYY-MM-DD') would be UTC). */
export function parseDate(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

export function addDays(dateStr, n) {
  const d = parseDate(dateStr) || new Date();
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** Whole days from today until the given date (negative = in the past). */
export function daysFromToday(s) {
  const d = parseDate(s);
  if (!d) return null;
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 864e5);
}

export function normalizeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u;
}

export function hostOf(u) {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^/?#:]+)/i.exec(normalizeUrl(u));
  return m ? m[1].replace(/^www\./i, '').toLowerCase() : String(u || '');
}

export const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');

export function mailtoHref(to, subject, body) {
  const q = [];
  if (subject) q.push('subject=' + encodeURIComponent(subject));
  if (body) q.push('body=' + encodeURIComponent(body));
  return 'mailto:' + (to ? encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/g, ',') : '') + (q.length ? '?' + q.join('&') : '');
}

/** Lines → trimmed, non-empty list. Accepts newline, comma or semicolon separated text. */
export const splitList = (s) => String(s || '').split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean);

/** Lowercase + strip accents, for search. */
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * The date stored inside a file, from its bytes as a latin1 string: a PDF's creation
 * date (or XMP CreateDate), else the earliest EXIF date of a photo (= when it was taken),
 * else a PDF's modification date. Returns 'YYYY-MM-DD' or ''.
 */
export function embeddedDate(text) {
  const ymd = (y, m, d) => (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${z(m)}-${z(d)}` : '');
  const first = (re) => { const m = re.exec(text); return m ? ymd(+m[1], +m[2], +m[3]) : ''; };
  const created = first(/\/CreationDate\s*\(D:(\d{4})(\d{2})(\d{2})/) || first(/xmp:CreateDate(?:>|=["'])(\d{4})-(\d{2})-(\d{2})/);
  if (created) return created;
  const exif = [...text.matchAll(/(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/g)].map((m) => ymd(+m[1], +m[2], +m[3])).filter(Boolean).sort();
  return exif[0] || first(/\/ModDate\s*\(D:(\d{4})(\d{2})(\d{2})/);
}

/**
 * Best guess for a document's date: { date, source: 'file' | 'modified' } or null.
 * 'file' = found inside the file (PDF metadata, photo EXIF); 'modified' = the file's last-modified time.
 */
export async function readFileDate(blob) {
  if (!blob) return null;
  try {
    const decode = async (part) => new TextDecoder('latin1').decode(await part.arrayBuffer());
    // The PDF info dictionary is often at the end, EXIF at the start.
    let text = await decode(blob.slice(0, 256 * 1024));
    if (blob.size > 256 * 1024) text += await decode(blob.slice(Math.max(256 * 1024, blob.size - 128 * 1024)));
    const date = embeddedDate(text);
    if (date) return { date, source: 'file' };
  } catch { /* unreadable: fall back below */ }
  return blob.lastModified ? { date: toDateStr(new Date(blob.lastModified)), source: 'modified' } : null;
}

/** Is 'YYYY-MM-DD' inside a period? period: 'all' | '30d' | '12m' | 'year' | 'lastYear' | 'custom' (from/to, both optional). */
export function inPeriod(date, period, from = '', to = '') {
  if (!period || period === 'all') return true;
  if (!date) return false;
  const today = todayStr(), year = today.slice(0, 4);
  switch (period) {
    case '30d': return date >= addDays(today, -30) && date <= today;
    case '12m': return date >= addDays(today, -365) && date <= today;
    case 'year': return date.startsWith(year);
    case 'lastYear': return date.startsWith(String(+year - 1));
    case 'custom': return (!from || date >= from) && (!to || date <= to);
    default: return true;
  }
}

/** Rough file type of a document, for grouping: 'pdf' | 'image' | 'office' | 'other'. */
export function docKind(doc) {
  const mime = doc.mime || '', name = String(doc.name || '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|heif|svg)$/.test(name)) return 'image';
  if (/word|excel|spreadsheet|presentation|powerpoint|opendocument|csv/.test(mime)
    || /\.(docx?|xlsx?|pptx?|od[tsp]|csv|pages|numbers|key)$/.test(name)) return 'office';
  return 'other';
}

export function matches(query, ...fields) {
  const q = fold(query).trim();
  if (!q) return true;
  const hay = fold(fields.filter(Boolean).join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function fileSize(n) {
  if (n == null) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

export const cx = (...xs) => xs.filter(Boolean).join(' ');

/** Delay calls until `ms` of quiet. `flush()` runs a pending call right away (if any). */
export function debounce(fn, ms) {
  let timer, pending = null;
  const d = (...a) => {
    pending = a; clearTimeout(timer);
    timer = setTimeout(() => { const args = pending; pending = null; fn(...args); }, ms);
  };
  d.flush = () => { clearTimeout(timer); const args = pending; pending = null; if (args) fn(...args); };
  return d;
}

export const byKey = (fn, dir = 1) => (a, b) => {
  const x = fn(a), y = fn(b);
  return (x > y ? 1 : x < y ? -1 : 0) * dir;
};

/* ------------------------------------------------------------------ */
/* Contact extraction: paste the text (or HTML source) of a company's  */
/* contact page and get phone numbers and e-mail addresses out of it.  */
/* ------------------------------------------------------------------ */

export function extractContacts(input) {
  const text = String(input || '');
  const phones = new Map(); // digits key -> display string
  const emails = new Set();

  const addPhone = (raw) => {
    let p = raw.trim().replace(/\s+/g, ' ').replace(/[\s/.-]+$/, '');
    p = p.replace(/^\(([^)]*)\)$/, '$1');
    let digits = p.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return;
    if (/^\d{1,4}[./-]\d{1,2}[./-]\d{2,4}$/.test(p)) return; // a date
    if (/^\d{4}\s*[-–]\s*\d{4}$/.test(p)) return;            // a year range
    if (/^0\d{3}\.\d{2}\.\d{2}/.test(p)) return;               // other dates
    const key = p.startsWith('+') ? digits : digits.replace(/^00/, '');
    if (!phones.has(key)) phones.set(key, p.replace(/^00(?=[1-9])/, '+'));
  };

  for (const m of text.matchAll(/tel:\s*([+\d][\d\s().\/-]*)/gi)) addPhone(decodeURIComponentSafe(m[1]));
  for (const m of text.matchAll(/mailto:([^"'?>\s]+)/gi)) emails.add(decodeURIComponentSafe(m[1]).toLowerCase());

  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s*[\[(]\s*(?:at|ät|@)\s*[\])]\s*/gi, '@')
    .replace(/\s*[\[(]\s*(?:dot|punkt)\s*[\])]\s*/gi, '.');

  for (const m of plain.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) emails.add(m[0].toLowerCase());

  const re = /(?:\+|\b00)?\(?\d[\d \t\/().-]{5,}\d/g;
  for (const m of plain.matchAll(re)) {
    const before = plain[m.index - 1] || ' ';
    if (/[A-Za-z0-9@]/.test(before)) continue; // part of an ID/IBAN/e-mail, not a phone number
    addPhone(m[0]);
  }
  return { phones: [...phones.values()], emails: [...emails] };
}

function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/* ------------------------------------------------------------------ */
/* Calendar helpers                                                    */
/* ------------------------------------------------------------------ */

/** The 6 weeks (Monday first) shown for a month 'YYYY-MM': { from, to, days }. */
export function monthGrid(ym) {
  const first = parseDate(ym + '-01');
  const from = addDays(ym + '-01', -((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  return { from, to: days[41], days };
}

/** 'YYYY-MM' plus n months. */
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}`;
}

/**
 * Days (local 'YYYY-MM-DD') a Google Calendar event covers, with its local start time.
 * All-day events end on an exclusive date; timed ones end at a moment.
 */
export function eventDays(ev) {
  if (ev.allDay) {
    const last = ev.end && ev.end > ev.start ? addDays(ev.end, -1) : ev.start;
    const out = [];
    for (let d = ev.start; d <= last && out.length < 62; d = addDays(d, 1)) out.push(d);
    return { days: out, time: '', endTime: '' };
  }
  const start = new Date(ev.start), end = new Date(ev.end || ev.start);
  const hhmm = (d) => `${z(d.getHours())}:${z(d.getMinutes())}`;
  const first = toDateStr(start);
  const last = end > start ? toDateStr(new Date(end.getTime() - 1)) : first;
  const out = [];
  for (let d = first; d <= last && out.length < 62; d = addDays(d, 1)) out.push(d);
  return { days: out, time: hhmm(start), endTime: hhmm(end) };
}

const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
const utcStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function eventRange({ date, time, durationMin = 60 }) {
  if (time) {
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    const start = new Date(y, mo - 1, d, h, mi);
    const end = new Date(start.getTime() + durationMin * 60000);
    return { allDay: false, start, end };
  }
  return { allDay: true, start: date.replace(/-/g, ''), end: addDays(date, 1).replace(/-/g, '') };
}

export function makeIcs(ev) {
  const r = eventRange(ev);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Project HMW//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${ev.uid || uid()}@project-hmw`,
    `DTSTAMP:${utcStamp(new Date())}`,
    r.allDay ? `DTSTART;VALUE=DATE:${r.start}` : `DTSTART:${utcStamp(r.start)}`,
    r.allDay ? `DTEND;VALUE=DATE:${r.end}` : `DTEND:${utcStamp(r.end)}`,
    `SUMMARY:${icsEsc(ev.title)}`,
  ];
  if (ev.description) lines.push(`DESCRIPTION:${icsEsc(ev.description)}`);
  if (ev.location) lines.push(`LOCATION:${icsEsc(ev.location)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/** Link that opens Google Calendar's "new event" screen, prefilled (app on Android). */
export function googleCalendarUrl(ev) {
  const r = eventRange(ev);
  const dates = r.allDay ? `${r.start}/${r.end}` : `${utcStamp(r.start)}/${utcStamp(r.end)}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: ev.title || '', dates });
  if (ev.description) q.set('details', ev.description);
  if (ev.location) q.set('location', ev.location);
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

/* ------------------------------------------------------------------ */
/* Browser-only helpers                                                */
/* ------------------------------------------------------------------ */

export function download(filename, data, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function pickFiles({ multiple = true, accept = '' } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = multiple; if (accept) input.accept = accept;
    input.onchange = () => resolve([...(input.files || [])]);
    input.click();
  });
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export const isMobile = () => matchMedia('(max-width: 760px)').matches;

/** "8.450,50" / "8,450.50" / "8450" / "8 450" -> 8450.5 ; '' -> null */
export function parseAmount(v) {
  let s = String(v ?? '').replace(/[\s€$£'’]|EUR/gi, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return isFinite(n) ? n : null;
}
