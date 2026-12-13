const test = require('node:test');
const assert = require('node:assert');
const { mergeAttempts: M } = require('../js/backend.js');

test('두 기기 기록 합치기: 문제별 최신 기록, 학습량은 큰 값', () => {
  const pc = { a: { status: 'wrong', at: 100, tries: 1 }, b: { status: 'correct', at: 300, tries: 1 }, _log: { '2026-12-20': 2 } };
  const phone = { a: { status: 'correct', at: 200, tries: 2 }, c: { status: 'review', at: 150, tries: 1 }, _log: { '2026-12-20': 3, '2026-12-21': 1 } };
  const m = M(pc, phone);
  assert.equal(m.a.status, 'correct'); assert.equal(m.a.tries, 2);
  assert.ok(m.b && m.c);
  assert.deepEqual(m._log, { '2026-12-20': 3, '2026-12-21': 1 });
  assert.deepEqual(M(phone, pc), m);
});

test('기록 지우기 이후에는 지우기 전 기록이 되살아나지 않음', () => {
  const server = { a: { at: 100 }, b: { at: 500 }, _log: { d1: 4 } };
  const local = { _reset: 400, _log: {} };
  const m = M(server, local);
  assert.deepEqual(Object.keys(m).sort(), ['_reset', 'b']);
  assert.equal(m._reset, 400);
  // 반대로, 다른 기기가 지웠으면 이 기기의 옛 기록도 버림
  const m2 = M({ _reset: 400 }, { a: { at: 100 }, c: { at: 450 }, _log: { d1: 9 } });
  assert.deepEqual(Object.keys(m2).sort(), ['_reset', 'c']);
});

test('빈 값·이상한 값도 안전', () => {
  assert.deepEqual(M(null, undefined), {});
  assert.deepEqual(M({ x: 'bad' }, { y: { at: 1 } }), { y: { at: 1, tries: 0 } });
});
