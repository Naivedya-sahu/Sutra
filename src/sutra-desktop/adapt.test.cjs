const test = require('node:test'), assert = require('node:assert/strict');
const A = require('./src-sutra/adapt.cjs');
const T = '2026-12-24', day = (n) => new Date(Date.parse(T) - n * 864e5).toISOString().slice(0, 10);
const days = (n, row) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i), row(i)]));
const ask = (x) => A.proposals({ today: T, ...x });

test('day one is the same for everyone, and nothing is proposed', () => {
  assert.deepEqual(A.shape(undefined), A.DAY_ONE); assert.deepEqual(A.shape('junk'), A.DAY_ONE);
  assert.deepEqual(ask({}), []);
  assert.deepEqual(ask({ days: days(6, () => ({ 'first:evening=academics': 1, 'block:tasks': 3 })) }), []);
});
test('saved shape is cleaned: unknown blocks go, missing ones return at the end', () => {
  const s = A.shape({ right: ['tasks', 'tasks', 'bogus'], hidden: ['music', 'x'], start: { morning: 'constructor', evening: 'academics' }, density: 'huge', now: false });
  assert.deepEqual(s.right, ['tasks', 'music', 'clock', 'calendar', 'deadlines']); assert.deepEqual(s.hidden, ['music']);
  assert.deepEqual(s.start, { morning: '', afternoon: '', evening: 'academics' }); assert.equal(s.density, 'standard'); assert.equal(s.now, false);
});
test('use is counted per day and forgotten after six weeks', () => {
  const d = {}; assert.equal(A.note(d, day(50), 'block:tasks'), true); A.note(d, T, 'block:tasks'); assert.equal(A.note(d, T, 'block:tasks'), false);
  assert.deepEqual(d, { [T]: { 'block:tasks': 2 } });
});
test('start screen: proposed only when one place clearly comes first', () => {
  const p = ask({ days: days(10, (i) => ({ [`first:evening=${i < 8 ? 'academics' : 'work'}`]: 1 })) });
  assert.equal(p[0].title, 'Open Sutra on Study in the evening?'); assert.match(p[0].why, /8 of 10 evenings/); assert.deepEqual(p[0].set, { 'shape.start.evening': 'academics' });
  assert.deepEqual(ask({ days: days(10, (i) => ({ [`first:evening=${i % 2 ? 'academics' : 'work'}`]: 1 })) }), []);
  assert.deepEqual(ask({ saved: { start: { evening: 'academics' } }, days: days(10, () => ({ 'first:evening=academics': 1 })) }), []);
});
test('right side: the used block rises, an unused one is put away, a looked-at one never is', () => {
  const p = ask({ days: days(16, () => ({ 'block:tasks': 2 })) }), ids = p.map((x) => x.id);
  assert.deepEqual(ids, ['top:tasks', 'fold:music']); assert.deepEqual(p[0].set['shape.right'][0], 'tasks');
  assert.ok(!ids.some((x) => /calendar|deadlines|clock/.test(x)));
});
test('focus length follows how long sessions really run', () => {
  const s = (ran, n) => Array.from({ length: n }, () => ({ day: T, ran, planned: 50 }));
  const p = ask({ seen: { ticks: {}, sessions: [...s(50, 2), ...s(26, 6)] } });
  assert.deepEqual(p[0].set, { focusMin: 25 }); assert.match(p[0].why, /6 of your last 8/);
  assert.deepEqual(ask({ seen: { ticks: {}, sessions: [...s(50, 6), ...s(26, 2)] } }), []);
  assert.deepEqual(ask({ seen: { ticks: {}, sessions: s(46, 8) } }), []);
});
test('a slipping habit gets an easier version, never a verdict', () => {
  const [p] = ask({ rates: [{ name: 'Run', recent: 1 / 14, before: .7 }, { name: 'Read', recent: .1, before: .2 }] });
  assert.match(p.id, /^ease:[a-z0-9]+$/); assert.equal(p.open, 'periodic'); assert.equal(p.set, undefined);
  assert.doesNotMatch(p.title + p.why, /fail|miss|broke|streak|lazy/i);
});
test('ticking everything in one sitting does not count as a usual time', () => {
  const line = (t, n) => `${t}:00 · ev-1 · daily.check · ${n}`, logs = {}, bulk = {};
  for (let i = 0; i < 6; i++) { logs[day(i)] = [line('07:10', 'Run'), line('14:00', 'Call · a friend'), line('22:00', 'Read')]; bulk[day(i)] = ['Run', 'Call · a friend', 'Read'].map((n, k) => line(`22:0${k}`, n)); }
  const seen = A.digest(logs); assert.deepEqual(['Run', 'Call · a friend', 'Read'].map((n) => A.usual(seen.ticks[n])), A.PARTS);
  assert.deepEqual(A.digest(bulk).ticks, {});
  assert.equal(ask({ seen, routine: ['Run', 'Call · a friend', 'Read'] })[0].id, 'flow');
  assert.deepEqual(A.digest({ [T]: [line('07:00', 'Run'), '07:01:00 · ev-2 · daily.uncheck · Run', '09:00:00 · ev-3 · pomodoro.stop · Lab ·  → 27/50 min'] }), { ticks: {}, sessions: [{ day: T, ran: 27, planned: 50 }] });
});
test('one proposal a day; not now rests two weeks, never stays', () => {
  const list = [{ id: 'a' }, { id: 'b' }];
  assert.equal(A.next(list, {}, T).id, 'a'); assert.equal(A.next(list, { last: T }, T), null);
  assert.equal(A.next(list, { answers: { a: A.rest(T) } }, T).id, 'b'); assert.equal(A.next(list, { answers: { a: A.rest(T) } }, '2027-01-07').id, 'a');
  assert.equal(A.next(list, { answers: { a: 'never', b: 'never' } }, '2030-01-01'), null);
});
test('next up: due clock time, then urgent, then late, then the usual time; skipping moves on', () => {
  const items = [{ id: 'h', kind: 'habit', cadence: 'daily', usual: 'morning' }, { id: 'w', kind: 'habit', cadence: 'weekly' }, { id: 'n', kind: 'task', due: T, sort: 'normal' }, { id: 'l', kind: 'task', due: day(2), sort: 'unknown' }, { id: 'u', kind: 'task', due: day(1), sort: 'urgent' }, { id: 't', kind: 'task', due: T, at: '15:00', sort: 'unknown' }];
  const at = (minute, now, skip) => A.nextUp(items, { today: T, minute, now, skip });
  assert.equal(at(14 * 60 + 40, 'afternoon').item.id, 't'); assert.equal(at(600, 'morning').item.id, 'u'); assert.equal(at(600, 'morning').why, 'Urgent, due yesterday');
  assert.equal(at(14 * 60 + 40, 'afternoon').why, 'Set for 15:00'); assert.equal(at(16 * 60, 'afternoon').why, 'Was set for 15:00'); assert.equal(at(18 * 60, 'evening').item.id, 'u'); assert.equal(at(18 * 60, 'evening', ['u']).item.id, 't');
  assert.equal(at(600, 'morning', ['u']).why, 'Due 2 days ago'); assert.equal(at(600, 'morning', ['u', 'l']).item.id, 'h'); assert.equal(at(600, 'morning', items.map((x) => x.id)), null);
  assert.equal(A.nextUp([], { today: T, minute: 1, now: 'morning' }), null);
});
