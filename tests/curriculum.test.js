const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/curriculum.js');
const Q = require('../data/questions.json');

test('회차 날짜: 주 2회(월·목) × 8주 = 16회, 모두 월/목', () => {
  const ds = C.dates('2026-12-21', [1, 4], 8);
  assert.equal(ds.length, 16);
  ds.forEach(d => assert.ok([1, 4].includes(C.parse(d).getDay()), d));
  assert.equal(ds[0], '2026-12-21'); assert.equal(ds[1], '2026-12-24');
});

test('과제 구성: 회당 25문항, 한 회차 안에 중복 없음, 같은 seed면 같은 결과', () => {
  const o = { start: '2026-12-21', days: [1, 4], weeks: 8, per: 25 };
  const p = C.plan(Q, o, 'c1');
  assert.equal(p.sessions.length, 16);
  assert.equal(p.need, 400);
  p.sessions.forEach(s => { assert.equal(s.q.length, 25); assert.equal(new Set(s.q).size, 25); });
  assert.equal(p.repeats, Math.max(0, 400 - Q.length));
  assert.deepEqual(C.plan(Q, o, 'c1').sessions, p.sessions);
  // 1회차는 쉬운 문제부터
  const lv = id => Q.find(q => q.id === id).level;
  const avg = s => s.q.reduce((a, id) => a + lv(id), 0) / s.q.length;
  assert.ok(avg(p.sessions[0]) <= avg(p.sessions[1]) + 0.5);
});

test('과제 구성: 문제은행보다 회당 문항이 많으면 은행 크기로 줄임, 조건 필터', () => {
  const n = Q.filter(q => q.type === 'arrange').length;
  const p = C.plan(Q, { start: '2026-12-21', days: [2], weeks: 1, per: n + 10, types: ['arrange'] }, 'x');
  assert.equal(p.sessions[0].q.length, n);
  p.sessions[0].q.forEach(id => assert.equal(Q.find(q => q.id === id).type, 'arrange'));
});

test('진도: 과제일 이후에 푼 문제만 인정, 오늘·다음·밀린 회차', () => {
  const course = { sessions: [{ no: 1, date: '2026-12-21', q: ['a', 'b'] }, { no: 2, date: '2026-12-24', q: ['c', 'd'] }, { no: 3, date: '2026-12-28', q: ['e'] }] };
  const at = s => C.parse(s).getTime() + 3600e3;
  const attempts = { a: { at: at('2026-12-20') }, b: { at: at('2026-12-21') }, c: { at: at('2026-12-24') } };
  const pr = C.progress(course, attempts, at('2026-12-24'));
  assert.equal(pr.total, 5); assert.equal(pr.done, 2);
  assert.equal(pr.today.no, 2); assert.equal(pr.today.done, 1);
  assert.equal(pr.next.no, 3);
  assert.deepEqual(pr.overdue.map(s => s.no), [1]);
});
