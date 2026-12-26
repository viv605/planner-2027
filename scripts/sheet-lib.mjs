// Pure logic for the "planner inbox" Google Sheet (used by sheet-sync.mjs, tested by sheet-lib.test.mjs).
// No network or Firebase here, so it can be tested on its own.
//
// Sheet tabs:
//   Entries  id | type | date | start | minutes | title | subject | repeat | until | status
//            One row per entry Claude manages. Change a row to change the entry, delete the row to remove it.
//            type: plan (one day), repeat, todo, countdown. The sync writes the status column.
//   Remove   id | title | status
//            Removes an entry that was added in the app. id and title come from the Planner tab.
//   Planner  A read-only copy of the planner, rewritten by the sync whenever it changes.

export const MIN = '2026-12-01', MAX = '2027-12-31';
export const ENTRY_HEAD = ['id', 'type', 'date', 'start', 'minutes', 'title', 'subject', 'repeat', 'until', 'status'];
export const REMOVE_HEAD = ['id', 'title', 'status'];
export const PLANNER_HEAD = ['id', 'type', 'date', 'start', 'minutes', 'title', 'subject', 'repeat', 'until', 'done', 'from sheet'];

const pad = n => String(n).padStart(2, '0');
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const dsUTC = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const pdUTC = s => new Date(s + 'T00:00:00Z');
export const addDays = (s, n) => { const d = pdUTC(s); d.setUTCDate(d.getUTCDate() + n); return dsUTC(d); };
export const dow = s => (pdUTC(s).getUTCDay() + 6) % 7;            // Monday = 0, like the app
export const monday = s => addDays(s, -dow(s));
export const weekKey = s => 'w' + monday(s);
const hm = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);
const clean = v => (v == null ? '' : String(v)).trim();

// Dates may arrive as text (2027-01-05 or 5/1/2027) or as a Sheets serial number (days since 1899-12-30).
export function parseDate(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return dsUTC(new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5));
  const s = clean(v);
  if (isDate(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);            // Australian order: day/month/year
  if (m) { const t = `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`; if (isDate(t) && dsUTC(pdUTC(t)) === t) return t; }
  return null;
}

// Times may be 18:30, 6:30 pm, 6pm, or a fraction of a day from Sheets.
export function parseTime(v) {
  if (typeof v === 'number' && Number.isFinite(v)) { const n = Math.round((v % 1) * 1440); return n >= 0 && n < 1440 ? n : null; }
  const s = clean(v).toLowerCase().replace(/\s+/g, '');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = +m[1]; const mi = m[2] ? +m[2] : 0;
  if (!m[2] && !m[3]) return null;
  if (m[3]) { if (h < 1 || h > 12) return null; h = h % 12 + (m[3] === 'pm' ? 12 : 0); }
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

const DAYS = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
// repeat: daily | weekdays | weekly | fortnightly | monthly, optionally followed by days for weekly/fortnightly ("weekly mon wed").
export function parseRepeat(v, from) {
  const words = clean(v).toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!words.length) return null;
  const [f, ...rest] = words;
  const days = [...new Set(rest.map(w => DAYS[w.slice(0, 3)]))];
  if (days.some(d => d === undefined)) return null;
  if (f === 'daily') return rest.length ? null : { f: 'd' };
  if (f === 'monthly') return rest.length ? null : { f: 'm' };
  if (f === 'weekdays') return rest.length ? null : { f: 'w', days: [0, 1, 2, 3, 4], n: 1 };
  if (f === 'weekly' || f === 'fortnightly') return { f: 'w', days: days.length ? days.sort() : [dow(from)], n: f === 'weekly' ? 1 : 2 };
  return null;
}
const repeatText = r => {
  if (!r) return '';
  if (r.f === 'd') return 'daily';
  if (r.f === 'm') return 'monthly';
  const days = Array.isArray(r.days) ? r.days : [];
  if ((+r.n || 1) < 2 && days.length === 5 && [0, 1, 2, 3, 4].every(d => days.includes(d))) return 'weekdays';
  const names = Object.keys(DAYS);
  return ((+r.n || 1) > 1 ? 'fortnightly' : 'weekly') + (days.length ? ' ' + days.map(d => names[d]).join(' ') : '');
};

const classList = docs => (Array.isArray(docs.tt?.classes) ? docs.tt.classes : []);
const classId = (docs, name) => { const n = clean(name).toLowerCase(); return n ? classList(docs).find(c => clean(c.name).toLowerCase() === n)?.id || null : ''; };
const className = (docs, id) => (id ? classList(docs).find(c => c.id === id)?.name || '' : '');

// Turns one Entries row into an entry, or { error }.
export function parseEntry(row, docs) {
  const [id, type, date, start, minutes, title, subject, repeat, until] = row;
  const e = { id: clean(id), type: clean(type).toLowerCase(), t: clean(title) };
  if (!/^[A-Za-z0-9_-]{1,30}$/.test(e.id)) return { error: 'id must be 1 to 30 letters, numbers, - or _' };
  if (!['plan', 'repeat', 'todo', 'countdown'].includes(e.type)) return { error: 'type must be plan, repeat, todo or countdown' };
  if (!e.t) return { error: 'title is missing' };
  if (e.t.length > 120) return { error: 'title is longer than 120 characters' };
  const d = clean(date) === '' ? '' : parseDate(date);
  if (d === null) return { error: 'date should look like 2027-01-05' };
  if (d && (d < MIN || d > MAX)) return { error: `date must be between ${MIN} and ${MAX}` };
  if (!d && e.type !== 'todo') return { error: 'date is missing' };
  e.date = d;
  if (clean(start) !== '') {
    if (e.type === 'todo' || e.type === 'countdown') return { error: `a ${e.type} has no start time` };
    const t = parseTime(start);
    if (t == null) return { error: 'start should look like 18:30' };
    e.at = hm(Math.min(t, 23 * 60 + 45));
  }
  if (clean(minutes) !== '') {
    const n = Math.round(Number(minutes));
    if (!Number.isFinite(n) || n < 5 || n > 720) return { error: 'minutes must be a number from 5 to 720' };
    if (e.type === 'countdown') return { error: 'a countdown has no minutes' };
    e.dur = n;
  }
  if (e.at && !e.dur) e.dur = 60;
  const cls = classId(docs, subject);
  if (cls === null) return { error: `there is no class called "${clean(subject)}" in the timetable` };
  if (cls) e.cls = cls;
  if (e.type === 'repeat') {
    const spec = parseRepeat(repeat, e.date);
    if (!spec) return { error: 'repeat must be daily, weekdays, weekly, fortnightly or monthly (weekly can list days, like "weekly mon wed")' };
    e.spec = spec;
    const u = clean(until) === '' ? '' : parseDate(until);
    if (u === null) return { error: 'until should look like 2027-06-30' };
    if (u && u < e.date) return { error: 'until is before the date' };
    e.until = u;
  } else if (clean(repeat) !== '' || clean(until) !== '') {
    return { error: 'repeat and until are only for type repeat' };
  }
  return { entry: e };
}

export const hashEntry = e => JSON.stringify([e.type, e.t, e.date, e.at || '', e.dur || 0, e.cls || '', e.spec || null, e.until || '']);

const defaults = key => (key[0] === 'w' ? { days: {}, top: [] } : { list: [] });
const isPlannerKey = k => /^(todo|cd|rep|w\d{4}-\d{2}-\d{2})$/.test(k);

// Finds and removes the item made from sheet row `sx`, wherever it now sits. Returns the removed item.
function takeItem(docs, sx, touched) {
  for (const k of Object.keys(docs)) {
    if (!isPlannerKey(k) || !docs[k]) continue;
    if (k[0] === 'w') {
      for (const [day, list] of Object.entries(docs[k].days || {})) {
        const i = Array.isArray(list) ? list.findIndex(x => x && x.sx === sx) : -1;
        if (i >= 0) { const [it] = list.splice(i, 1); touched.add(k); return { kind: 'plan', item: it, day }; }
      }
    } else if (Array.isArray(docs[k].list)) {
      const i = docs[k].list.findIndex(x => x && x.sx === sx);
      if (i >= 0) { const [it] = docs[k].list.splice(i, 1); touched.add(k); return { kind: k, item: it }; }
    }
  }
  return null;
}

function putItem(docs, e, old, touched) {
  const kind = { plan: 'plan', todo: 'todo', countdown: 'cd', repeat: 'rep' }[e.type];
  const keep = old && old.kind === kind ? old.item : null;   // keep ticks and steps made in the app
  const base = { t: e.t, sx: e.id };
  if (e.at) { base.at = e.at; base.dur = e.dur; }
  if (e.cls) base.cls = e.cls;
  let key, item;
  if (kind === 'plan') {
    key = weekKey(e.date);
    item = { ...base, done: !!keep?.done };
  } else if (kind === 'todo') {
    key = 'todo';
    item = { id: 'sx' + e.id, t: e.t, due: e.date || '', cls: e.cls || '', done: !!keep?.done, steps: Array.isArray(keep?.steps) ? keep.steps : [], sx: e.id };
    if (e.dur) item.est = e.dur;
    if (keep?.dd) item.dd = keep.dd;
  } else if (kind === 'cd') {
    key = 'cd';
    item = { id: 'sx' + e.id, t: e.t, date: e.date, cls: e.cls || '', sx: e.id };
  } else {
    key = 'rep';
    item = { id: 'sx' + e.id, ...base, ...e.spec, from: e.date, until: e.until || '', sk: keep?.sk || {}, dn: keep?.dn || {} };
  }
  const d = docs[key] || (docs[key] = defaults(key));
  if (kind === 'plan') { d.days || (d.days = {}); (d.days[e.date] || (d.days[e.date] = [])).push(item); }
  else (d.list || (d.list = [])).push(item);
  touched.add(key);
  return key;
}

// One row per planner entry, for the read-only Planner tab. Plans from a week ago onwards.
export function snapshot(docs, today) {
  const rows = [];
  const from = addDays(today, -7);
  const dayKeys = Object.keys(docs).filter(k => /^w\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  for (const k of dayKeys) {
    for (const [day, list] of Object.entries(docs[k]?.days || {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (day < from || !Array.isArray(list)) continue;
      list.forEach((x, i) => { if (x && x.t && !x.star) rows.push([`plan:${day}:${i}`, 'plan', day, x.at || '', x.dur || '', x.t, className(docs, x.cls), '', '', x.done ? 'yes' : '', x.sx || '']); });
    }
  }
  for (const x of docs.rep?.list || []) if (x && x.t) rows.push([`rep:${x.id}`, 'repeat', x.from || '', x.at || '', x.dur || '', x.t, className(docs, x.cls), repeatText(x), x.until || '', '', x.sx || '']);
  for (const x of docs.todo?.list || []) if (x && x.t) rows.push([`todo:${x.id}`, 'todo', x.due || '', '', x.est || '', x.t, className(docs, x.cls), x.rp || '', '', x.done ? 'yes' : '', x.sx || '']);
  for (const x of docs.cd?.list || []) if (x && x.t) rows.push([`cd:${x.id}`, 'countdown', x.date || '', '', '', x.t, className(docs, x.cls), '', '', '', x.sx || '']);
  for (const c of classList(docs)) if (c && c.name) rows.push([`class:${c.id}`, 'class', '', '', '', c.name, c.name, '', '', '', '']);
  return rows;
}

// Removes an entry that was added in the app, by its id from the Planner tab. The title must match,
// so a row can't remove the wrong entry if the list has moved on.
function removeById(docs, id, title, touched) {
  const want = clean(title).toLowerCase();
  if (!want) return 'error: title is missing';
  const same = x => x && clean(x.t).toLowerCase() === want;
  let m = id.match(/^plan:(\d{4}-\d{2}-\d{2}):(\d+)$/);
  if (m) {
    const k = weekKey(m[1]), list = docs[k]?.days?.[m[1]];
    if (!Array.isArray(list)) return 'not found';
    let i = +m[2];
    if (!same(list[i])) i = list.findIndex(same);              // the day's order may have changed
    if (i < 0) return 'not found';
    list.splice(i, 1); touched.add(k); return 'removed';
  }
  m = id.match(/^(rep|todo|cd):(.+)$/);
  if (m) {
    const list = docs[m[1]]?.list;
    const i = Array.isArray(list) ? list.findIndex(x => x && x.id === m[2] && same(x)) : -1;
    if (i < 0) return 'not found';
    list.splice(i, 1); touched.add(m[1]); return 'removed';
  }
  return 'error: use an id from the Planner tab';
}

// Applies the sheet to the planner docs (changed in place).
//   entryRows / removeRows: data rows (no header), or null when the tab is missing.
//   map: { [sheetId]: hash } of what the last run applied.
// Returns { touched, map, entryStatus, removeStatus, notes }.
export function applySheet(docs, entryRows, removeRows, map) {
  const touched = new Set(), next = { ...map }, notes = [];
  let entryStatus = null, removeStatus = null;
  if (entryRows) {
    entryStatus = [];
    const seen = new Map(), live = new Set();
    entryRows.forEach((row, i) => {
      if (!row.slice(0, 9).some(v => clean(v) !== '')) { entryStatus.push(''); return; }
      const r = parseEntry(row, docs);
      if (r.error) {
        // Keep whatever an earlier good version of this row made, so a typo doesn't delete it.
        if (/^[A-Za-z0-9_-]{1,30}$/.test(clean(row[0])) && map[clean(row[0])]) live.add(clean(row[0]));
        entryStatus.push('error: ' + r.error); return;
      }
      const e = r.entry;
      if (seen.has(e.id)) { entryStatus.push(`error: same id as row ${seen.get(e.id) + 2}`); return; }
      seen.set(e.id, i); live.add(e.id);
      const h = hashEntry(e);
      if (map[e.id] === h) { entryStatus.push(clean(row[9]).startsWith('error') ? 'added' : clean(row[9]) || 'added'); return; }
      const old = takeItem(docs, e.id, touched);
      putItem(docs, e, old, touched);
      next[e.id] = h;
      entryStatus.push(map[e.id] ? 'updated' : 'added');
    });
    const gone = Object.keys(map).filter(id => !live.has(id));
    if (gone.length >= 5 && !seen.size) {
      notes.push(`skipped removing ${gone.length} entries because the Entries tab came back empty`);
    } else {
      for (const id of gone) { takeItem(docs, id, touched); delete next[id]; }
    }
  }
  if (removeRows) {
    removeStatus = removeRows.map(row => {
      const id = clean(row[0]), st = clean(row[2]);
      if (!id && !clean(row[1])) return '';
      if (st === 'removed' || st === 'not found') return st;
      return removeById(docs, id, row[1], touched);
    });
  }
  return { touched, map: next, entryStatus, removeStatus, notes };
}

export const headerOk = (row, head) => Array.isArray(row) && head.every((h, i) => clean(row[i]).toLowerCase() === h);
