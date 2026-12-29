// Joins up changes made in two places, so the phone, the computer and the sheet sync never wipe each other out.
//   b = the section as both sides last knew it, m = mine (this device), s = the server's version now
// Only what changed on each side is applied. If both sides changed the same thing, mine wins, except that
// a delete never beats an edit, and notes typed in two places are both kept.
// No page or Firebase code here, so it can be tested on its own: node --test scripts/merge.test.mjs
const isO = x => x !== null && typeof x === 'object' && !Array.isArray(x);

export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isO(a) || !isO(b)) return false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) return false;
  return true;
}

const canon = x => Array.isArray(x) ? '[' + x.map(canon).join() + ']'
  : isO(x) ? '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => k + ':' + canon(x[k])).join() + '}'
  : JSON.stringify(x) ?? 'null';

// What makes two list entries "the same one". Lists with ids use them; the rest go by what they are.
function idOf(x, key) {
  if (!isO(x)) return canon(x);
  if (x.id != null) return 'id:' + x.id;
  if (key === 'log') return 'd:' + x.d;                                  // one rating per topic per day
  if (key === 'f') return x.s != null ? 's:' + x.s : canon(x);           // focus sessions, by start time
  if (key === 'tdn') return 'i:' + x.i + '|' + x.d;                      // finished to-dos
  if (x.sx) return 'sx:' + x.sx;                                         // made by the sheet sync
  if (x.t != null) return 't:' + x.t;                                    // plans and steps, by name
  return canon(x);
}
function keyed(list, key) {
  const out = new Map(), n = new Map();
  for (const x of list) { const k = idOf(x, key), c = n.get(k) || 0; n.set(k, c + 1); out.set(k + '#' + c, x); }
  return out;
}

function mergeList(b, m, s, key) {
  if (key === 'top') return Array.from({ length: Math.max(m.length, s.length) }, (_, i) => merge3(b[i] ?? '', m[i] ?? '', s[i] ?? ''));
  if (key === 'items') return m;                                         // a routine's steps: the order matters
  const B = keyed(b, key), M = keyed(m, key), S = keyed(s, key), out = [];
  for (const [k, sv] of S) {
    if (M.has(k)) out.push(merge3(B.get(k), M.get(k), sv, ''));
    else if (!B.has(k) || !same(B.get(k), sv)) out.push(sv);             // they added it, or changed it after I deleted it
  }
  for (const [k, mv] of M) if (!S.has(k) && (!B.has(k) || !same(B.get(k), mv))) out.push(mv);
  return key === 'log' ? out.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)) : out;
}

const TEXT = ['notes', 'good', 'drain', 'ml'];

export function merge3(b, m, s, key = '') {
  if (same(m, s) || same(b, m)) return s;
  if (same(b, s)) return m;
  if (m === undefined) return s;
  if (s === undefined) return m;
  if (Array.isArray(m) && Array.isArray(s)) return mergeList(Array.isArray(b) ? b : [], m, s, key);
  if (isO(m) && isO(s)) {
    const o = {}, bo = isO(b) ? b : {};
    for (const k of new Set([...Object.keys(s), ...Object.keys(m)])) {
      const v = merge3(bo[k], m[k], s[k], key === 'ml' ? 'ml' : k);
      if (v !== undefined) o[k] = v;
    }
    return o;
  }
  if (TEXT.includes(key) && typeof m === 'string' && typeof s === 'string') return s.includes(m) ? s : m.includes(s) ? m : s + (key === 'ml' ? ' / ' : '\n') + m;
  return m;
}
