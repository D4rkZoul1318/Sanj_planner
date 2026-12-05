// Run with: node --test tests/
// Uses only Node's built-in test runner. No package.json, no dependencies.
const test = require('node:test');
const assert = require('node:assert');
const LN = require('../leave-now.js');

// Fixture: Tuesday (day 1), now = 9:29:00, class 10:10. Config: walk 5, ride 14, walk 5, buffer 0, tight 2.
const NOW_MIN = 9 * 60 + 29;
const NOW_SEC = 1_000_000;                     // arbitrary epoch; only differences matter
const at = (minsFromNow) => NOW_SEC + Math.round(minsFromNow * 60);
const bus = (minsFromNow, extra) => Object.assign({ arrival_time: at(minsFromNow), is_cancelled: false }, extra || {});
const cls = (start, extra) => Object.assign({ title: 'Class', day: 1, start, end: '11:15', category: 'college', loc: '' }, extra || {});
const run = (departures, events, overrides) => LN.compute(Object.assign({
  events: events || [cls('10:10')], dayIndex: 1, nowMin: NOW_MIN, nowSec: NOW_SEC, departures
}, overrides || {}));

test('catchable: first bus that reaches class in time, minutes to leave and in hand', () => {
  // bus in 12 min: leave in 7, arrives class in 12+14+5=31 (class is in 41) -> 10 in hand
  const r = run([bus(12), bus(27)]);
  assert.strictEqual(r.state, 'catchable');
  assert.strictEqual(r.leaveInMin, 7);
  assert.strictEqual(r.inHandMin, 10);
  assert.strictEqual(r.next.boardIn, 27);
});

test('tight: exactly 2 minutes to leave is tight, 3 is catchable', () => {
  assert.strictEqual(run([bus(7)]).state, 'tight');       // leaveIn 2.0
  assert.strictEqual(run([bus(8)]).state, 'catchable');   // leaveIn 3.0
});

test('late either way: no bus gets there in time, reports minutes late', () => {
  // bus in 30: arrives 30+19=49, class in 41 -> 8 late
  const r = run([bus(30)]);
  assert.strictEqual(r.state, 'late');
  assert.strictEqual(r.minutesLate, 8);
});

test('a bus you can no longer reach is skipped, the next one is used', () => {
  // bus in 3 min: leaveIn -2, gone. bus in 12: catchable
  const r = run([bus(3), bus(12)]);
  assert.strictEqual(r.state, 'catchable');
  assert.strictEqual(r.bus.boardIn, 12);
});

test('cancelled buses are never chosen', () => {
  const r = run([bus(12, { is_cancelled: true }), bus(20)]);
  assert.strictEqual(r.bus.boardIn, 20);
});

test('departure_time is preferred over arrival_time when present', () => {
  const r = run([bus(12, { departure_time: at(14) })]);
  assert.strictEqual(r.bus.boardIn, 14);
});

test('no buses left today: none-left, not unavailable', () => {
  assert.strictEqual(run([]).state, 'none-left');
});

test('failed fetch and empty list are different states', () => {
  assert.strictEqual(run(null).state, 'unavailable');
  assert.strictEqual(run([]).state, 'none-left');
  assert.strictEqual(run(undefined).state, 'loading');
});

test('an event already under way is not the next event', () => {
  const r = run([bus(12)], [cls('09:00')]);          // started 29 min ago
  assert.strictEqual(r.state, 'no-event');
});

test('personal events are ignored; shifts count', () => {
  const personal = cls('10:10', { category: 'personal' });
  assert.strictEqual(run([bus(12)], [personal]).state, 'no-event');
  const shift = cls('10:10', { category: 'other', title: 'Work shift' });
  assert.strictEqual(run([bus(12)], [shift]).state, 'catchable');
});

test('only today\'s events count; later days are reported as "later"', () => {
  const tomorrow = cls('09:05', { day: 2 });
  const r = run([bus(12)], [tomorrow]);
  assert.strictEqual(r.state, 'no-event');
  assert.strictEqual(r.later.day, 2);
});

test('the earliest upcoming event wins', () => {
  const r = run([bus(12)], [cls('14:00'), cls('10:10')]);
  assert.strictEqual(r.startMin, 10 * 60 + 10);
});

test('buffer moves the leave time earlier', () => {
  const cfg = Object.assign({}, LN.CONFIG, { bufferMin: 3 });
  const r = run([bus(12)], null, { config: cfg });
  assert.strictEqual(r.leaveInMin, 4);                // 12 - 5 - 3
});

test('mergeFetch keeps the last good list briefly after a failed refresh', () => {
  const prev = [bus(12)];
  assert.deepStrictEqual(LN.mergeFetch(prev, 1000, null, 1000 + 60_000, 180_000).data, prev);
  assert.strictEqual(LN.mergeFetch(prev, 1000, null, 1000 + 200_000, 180_000).data, null);
  const fresh = [bus(20)];
  assert.deepStrictEqual(LN.mergeFetch(prev, 1000, fresh, 5000, 180_000).data, fresh);
  assert.strictEqual(LN.mergeFetch(undefined, 0, null, 5000, 180_000).data, null);
});
