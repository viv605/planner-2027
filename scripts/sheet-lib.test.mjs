// Run with: node --test scripts/sheet-lib.test.mjs   (no install needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySheet, parseDate, parseTime, parseRepeat, snapshot, weekKey } from './sheet-lib.mjs';

const base = () => ({
  tt: { classes: [{ id: 'mm', name: 'Maths Methods', color: '#2f55d4' }] },
  todo: { list: [{ id: 'own1', t: 'Read chapter 3', due: '2027-01-10', cls: '', done: false, steps: [] }] },
});

test('parses dates and times', () => {
  assert.equal(parseDate('2027-01-05'), '2027-01-05');
  assert.equal(parseDate('5/1/2027'), '2027-01-05');
  assert.equal(parseDate(46392), '2027-01-05');
  assert.equal(parseDate('31/2/2027'), null);
  assert.equal(parseTime('18:30'), 1110);
  assert.equal(parseTime('6:30 pm'), 1110);
  assert.equal(parseTime('9am'), 540);
  assert.equal(parseTime(0.75), 1080);
  assert.equal(parseTime('25:00'), null);
  assert.deepEqual(parseRepeat('weekly', '2027-01-01'), { f: 'w', days: [4], n: 1 });
  assert.deepEqual(parseRepeat('weekly mon wed', '2027-01-01'), { f: 'w', days: [0, 2], n: 1 });
  assert.equal(parseRepeat('yearly', '2027-01-01'), null);
});

test('adds, keeps, changes and removes entries', () => {
  const docs = base();
  const rows = [
    ['cpr', 'plan', '2027-01-05', '9:00', '90', 'CPR course', '', '', '', ''],
    ['tuition', 'repeat', '2027-01-01', '18:30', '120', 'Ed Atlas Methods', 'maths methods', 'weekly', '', ''],
    ['exam', 'todo', '2027-01-04', '', '', 'Finish CPR online exam', '', '', '', ''],
    ['sac', 'countdown', '2027-02-15', '', '', 'Physics SAC', '', '', '', ''],
  ];
  let r = applySheet(docs, rows, [], {});
  assert.deepEqual(r.entryStatus, ['added', 'added', 'added', 'added']);
  const wk = weekKey('2027-01-05');
  assert.equal(wk, 'w2027-01-04');
  assert.deepEqual(docs[wk].days['2027-01-05'], [{ t: 'CPR course', sx: 'cpr', at: '09:00', dur: 90, done: false }]);
  const rep = docs.rep.list[0];
  assert.equal(rep.cls, 'mm');
  assert.deepEqual([rep.f, rep.days, rep.n, rep.from, rep.at, rep.dur], ['w', [4], 1, '2027-01-01', '18:30', 120]);
  assert.equal(docs.todo.list.length, 2);
  assert.equal(docs.cd.list[0].date, '2027-02-15');

  // Nothing changed: nothing is rewritten, and a tick made in the app stays.
  docs.todo.list[1].done = true;
  const map = r.map;
  r = applySheet(docs, rows.map((x, i) => [...x.slice(0, 9), r.entryStatus[i]]), [], map);
  assert.equal(r.touched.size, 0);
  assert.equal(docs.todo.list[1].done, true);

  // Change the to-do's date: still ticked. Move the CPR course: it leaves its old day.
  const rows2 = rows.map(x => [...x]);
  rows2[2][2] = '2027-01-03';
  rows2[0][2] = '2027-01-12';
  r = applySheet(docs, rows2, [], map);
  assert.equal(docs.todo.list.find(x => x.sx === 'exam').due, '2027-01-03');
  assert.equal(docs.todo.list.find(x => x.sx === 'exam').done, true);
  assert.equal(docs[wk].days['2027-01-05'].length, 0);
  assert.equal(docs['w2027-01-11'].days['2027-01-12'][0].t, 'CPR course');

  // A typo keeps the old entry; deleting the row removes it. The to-do added in the app is never touched.
  const rows3 = rows2.map(x => [...x]);
  rows3[3][2] = 'next week';
  rows3.splice(1, 1);
  const r3 = applySheet(docs, rows3, [], r.map);
  assert.match(r3.entryStatus[2], /^error: date/);
  assert.equal(docs.cd.list.length, 1);
  assert.equal(docs.rep.list.length, 0);
  assert.ok(docs.todo.list.some(x => x.id === 'own1'));
});

test('an empty Entries tab does not wipe many entries at once', () => {
  const docs = base();
  const rows = ['a', 'b', 'c', 'd', 'e'].map(id => [id, 'todo', '', '', '', 'Thing ' + id]);
  const r = applySheet(docs, rows, [], {});
  const r2 = applySheet(docs, [], [], r.map);
  assert.equal(docs.todo.list.length, 6);
  assert.equal(Object.keys(r2.map).length, 5);
  assert.equal(r2.notes.length, 1);
});

test('rejects bad rows', () => {
  const docs = base();
  const r = applySheet(docs, [
    ['x', 'party', '2027-01-05', '', '', 'Hi'],
    ['y', 'plan', '2028-01-05', '', '', 'Too late'],
    ['z', 'todo', '', '', '', 'Homework', 'Chemistry'],
    ['z2', 'todo', '', '10:00', '', 'Homework'],
    ['q', 'plan', '2027-01-05', '', '', 'One'],
    ['q', 'plan', '2027-01-05', '', '', 'Two'],
  ], null, {});
  assert.match(r.entryStatus[0], /type/);
  assert.match(r.entryStatus[1], /between/);
  assert.match(r.entryStatus[2], /no class called/);
  assert.match(r.entryStatus[3], /no start time/);
  assert.equal(r.entryStatus[4], 'added');
  assert.match(r.entryStatus[5], /same id as row 6/);
});

test('removes entries made in the app only when the title matches', () => {
  const docs = base();
  docs['w2027-01-04'] = { days: { '2027-01-06': [{ t: 'Gym', done: false }, { t: 'Swim', done: false }] }, top: [] };
  const rows = snapshot(docs, '2027-01-01');
  assert.ok(rows.some(x => x[0] === 'plan:2027-01-06:1' && x[5] === 'Swim'));
  assert.ok(rows.some(x => x[0] === 'class:mm'));
  const r = applySheet(docs, null, [
    ['plan:2027-01-06:0', 'Swim', ''],        // index moved: found by title
    ['todo:own1', 'Wrong title', ''],
    ['todo:own1', 'Read chapter 3', ''],
    ['todo:own1', 'Read chapter 3', 'removed'],
  ], {});
  assert.deepEqual(r.removeStatus, ['removed', 'not found', 'removed', 'removed']);
  assert.deepEqual(docs['w2027-01-04'].days['2027-01-06'].map(x => x.t), ['Gym']);
  assert.equal(docs.todo.list.length, 0);
});
