// Run with: node --test scripts/merge.test.mjs   (no install needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3, same } from '../js/merge.js';
const eq = assert.deepEqual, by = (l, k = 't') => l.map(x => x[k]);
const L = (...a) => ({ list: a });

test('same() ignores key order and missing-vs-undefined', () => {
  assert.ok(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, z: undefined }));
  assert.ok(!same([1, 2], [2, 1])); assert.ok(!same({ a: 1 }, null)); assert.ok(!same(undefined, {}));
});
test('one side changed: that side is used as it is', () => {
  const b = L({ id: 'a', t: 'A' }), x = L();
  eq(merge3(b, x, b), x); eq(merge3(b, b, x), x); eq(merge3(undefined, x, undefined), x);
});
test('adds, edits and deletes from both sides are all kept', () => {
  const b = L({ id: 'a', t: 'A', done: false }, { id: 'b', t: 'B' }, { id: 'c', t: 'C' });
  const m = L({ id: 'a', t: 'A', done: true }, { id: 'c', t: 'C' }, { id: 'm', t: 'Mine' });       // tick a, delete b, add
  const s = L({ id: 'a', t: 'A2', done: false }, { id: 'b', t: 'B' }, { id: 's', t: 'Theirs' });   // rename a, delete c, add
  eq(merge3(b, m, s), L({ id: 'a', t: 'A2', done: true }, { id: 's', t: 'Theirs' }, { id: 'm', t: 'Mine' }));
});
test('a delete never beats an edit', () => {
  const b = L({ id: 'a', t: 'A' }), edited = L({ id: 'a', t: 'A!' });
  eq(merge3(b, L({ id: 'z', t: 'Z' }), edited).list.length, 2); eq(by(merge3(b, edited, L({ id: 'z', t: 'Z' })).list), ['Z', 'A!']);
});
test('day plans without ids', () => {
  const w = l => ({ days: { '2027-03-10': l }, top: [] }), g = { t: 'Gym', done: false }, s = { t: 'Swim', done: false };
  eq(merge3(w([g, s]), w([{ ...g, done: true }, s]), w([g, { ...s, at: '17:00', dur: 60 }])).days['2027-03-10'],
    [{ ...g, done: true }, { ...s, at: '17:00', dur: 60 }]);
  eq(merge3(w([g, g]), w([g]), w([g, g, s])).days['2027-03-10'], [g, s]);
});
test('ticks, skips, moods and habit days are separate', () => {
  eq(merge3({ dn: { x: 1 } }, { dn: { x: 1, y: 1 } }, { dn: { z: 1 } }), { dn: { z: 1, y: 1 } });
  const r = merge3({ c: { h: [1, 2] } }, { c: { h: [1, 2, 3] }, md: { 3: 5 } }, { c: { h: [2, 4] }, md: { 4: 1 } });
  eq(r.c.h.sort(), [2, 3, 4]); eq(r.md, { 3: 5, 4: 1 });
});
test('top 3 stays in its places, routine steps keep their order', () => {
  eq(merge3({ top: ['a', '', ''] }, { top: ['a', 'b', ''] }, { top: ['a', '', 'c'] }), { top: ['a', 'b', 'c'] });
  eq(merge3({ items: ['a'] }, { items: ['b', 'a'] }, { items: ['a', 'c'] }), { items: ['b', 'a'] });
});
test('notes typed in two places are both kept, once', () => {
  const r = merge3({ notes: 'hi' }, { notes: 'hi phone' }, { notes: 'hi pc' }); eq(r, { notes: 'hi pc\nhi phone' });
  eq(merge3({ notes: 'hi' }, { notes: 'hi phone' }, r), r);
  eq(merge3({ ml: {} }, { ml: { 3: 'a' } }, { ml: { 3: 'b' } }), { ml: { 3: 'b / a' } });
});
test('topic ratings merge by day, in order; focus sessions by start', () => {
  eq(merge3({ log: [{ d: '1', c: 1 }] }, { log: [{ d: '1', c: 1 }, { d: '3', c: 3 }] }, { log: [{ d: '1', c: 1 }, { d: '2', c: 2 }] }).log, [{ d: '1', c: 1 }, { d: '2', c: 2 }, { d: '3', c: 3 }]);
  eq(merge3({ f: [] }, { f: [{ d: 1, m: 25, s: 9 }] }, { f: [{ d: 1, m: 25, s: 9 }, { d: 1, m: 25, s: 5 }] }).f.length, 2);
});
test('sending the same change twice does nothing extra', () => {
  const rnd = n => Math.floor(Math.random() * n);
  for (let i = 0; i < 3000; i++) {
    const mk = () => ({ list: Array.from({ length: rnd(5) }, () => rnd(6)).filter((x, j, a) => a.indexOf(x) === j).map(x => ({ id: 'i' + x, t: 'v' + rnd(3), done: !!rnd(2) })), map: Object.fromEntries(Array.from({ length: rnd(4) }, () => [rnd(5), rnd(3)])), c: { h: [...new Set(Array.from({ length: rnd(4) }, () => rnd(7)))] } });
    const b = mk(), m = mk(), s = mk(), r = merge3(b, m, s), again = merge3(b, m, r);
    const norm = o => ({ list: o.list.slice().sort((x, y) => (x.id < y.id ? -1 : 1)), map: o.map, c: { h: o.c.h.slice().sort() } });
    eq(norm(again).list.map(x => x.id), norm(r).list.map(x => x.id)); eq(norm(again).c, norm(r).c);
    for (const x of m.list) if (!b.list.some(y => y.id === x.id)) assert.ok(r.list.some(y => y.id === x.id), 'my new item survived');
    for (const x of s.list) if (!b.list.some(y => y.id === x.id)) assert.ok(r.list.some(y => y.id === x.id), 'their new item survived');
  }
});
