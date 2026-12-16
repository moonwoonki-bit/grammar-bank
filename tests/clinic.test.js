// 오답 클리닉 회귀 테스트 (docs/검수-체크리스트.md의 C-로 시작하는 항목)
const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/clinic.js');

const Q = {
  a: { id: 'a', topic: '수동태', type: 'blank' }, a2: { id: 'a2', topic: '수동태', type: 'blank' }, a3: { id: 'a3', topic: '수동태', type: 'blank' },
  b: { id: 'b', topic: '도치', type: 'error-fix' },                        // 같은 문법 새 문제 없음
  m: { id: 'm', kind: 'reading', manual: true, passage: 'p1', type: 'summary' },
  r1: { id: 'r1', kind: 'reading', passage: 'p1', type: 'blank' }, r2: { id: 'r2', kind: 'reading', passage: 'p1', type: 'order' }
};
const ctx = { byId: id => Q[id], pool: [Q.a, Q.a2, Q.a3, Q.b], readingItems: [Q.m, Q.r1, Q.r2], today: '2026-12-14', random: () => 0 };
const res = (ids, st, extra = {}) => ({ testId: 't1', title: '3주차', questionIds: ids, items: st.map(s => ({ status: s })), score: st.filter(s => s === 'correct').length, max: st.length, ...extra });

test('C-01 첫 시험 80% 초과면 클리닉 없음, 80% 이하면 클리닉', () => {
  assert.equal(C.make(res(['a', 'a', 'a', 'a', 'a'], ['correct', 'correct', 'correct', 'correct', 'correct']), null, ctx), null);
  const rt = C.make(res(['a', 'b'], ['correct', 'wrong']), null, ctx);
  assert.ok(rt); assert.equal(rt.round, 1);
});

test('C-02 확인 필요(review)와 독해 서술(manual)은 클리닉 대상 아님 → 무한 반복 방지', () => {
  assert.equal(C.make(res(['a', 'm'], ['review', 'review']), { round: 1, chain: [] }, ctx), null);
  const rt = C.make(res(['a', 'm', 'b'], ['review', 'wrong', 'wrong'], { score: 0, max: 3 }), null, ctx);
  assert.deepEqual(rt.wrong, [2]); assert.deepEqual(rt.questions, ['b']);
});

test('C-03 같은 문법에 새 문제가 없으면 틀린 그 문제를 다시 냄, 있으면 다른 문제', () => {
  const rt = C.make(res(['a', 'b'], ['wrong', 'wrong']), null, ctx);
  assert.deepEqual(rt.questions, ['a2', 'b']);
});

test('C-04 3차부터 개념 카드, 재시험 id에 원래 시험 id, 남은 확인 수', () => {
  const r3 = C.make(res(['a2'], ['wrong'], { testId: 'retest-t1~x' }), { round: 2, chain: ['a', 'a2'], origin: 't1', baseTitle: '3주차' }, ctx);
  assert.equal(r3.round, 3); assert.deepEqual(r3.concepts, ['수동태']);
  assert.match(r3.id, /^retest-t1~/); assert.equal(r3.title, '재시험 3차 · 3주차');
  assert.equal(C.left(r3), 2);   // 해설 1 + 개념 1
  r3.studied.push(0); r3.read.push('수동태'); assert.equal(C.left(r3), 0);
});

test('C-05 삭제된 문항은 남은 확인 수에서 빠짐 → 재시험이 영원히 잠기지 않음', () => {
  const rt = { wrong: [0, 1], studied: [], concepts: [], read: [] };
  assert.equal(C.left(rt, i => i !== 1), 1);
});

test('C-06 독해는 첫 클리닉에서만, 같은 지문의 다른 유형 확인 문제', () => {
  const rt = C.make(res(['r1'], ['wrong']), null, ctx);
  assert.deepEqual(rt.questions, ['r2']);
  assert.equal(C.make(res(['r2'], ['wrong']), { round: 1, chain: ['r1', 'r2'] }, ctx), null);
});

test('C-10 쌍둥이 묶음: 같은 family의 안 본 문항을 차례로 냄 (같은 유형의 다른 문제보다 먼저)', () => {
  const F = {
    f1: { id: 'f1', topic: '수일치', type: 'error-fix', family: 'R77-R01-01', variant: 1 },
    f2: { id: 'f2', topic: '수일치', type: 'error-fix', family: 'R77-R01-01', variant: 2 },
    f3: { id: 'f3', topic: '수일치', type: 'error-fix', family: 'R77-R01-01', variant: 3 },
    o1: { id: 'o1', topic: '수일치', type: 'error-fix' }, o2: { id: 'o2', topic: '수일치', type: 'error-fix', family: 'R77-R02-04' }
  };
  const c = { byId: id => F[id], pool: [F.o1, F.o2, F.f1, F.f2, F.f3], readingItems: [], today: '2026-12-16', random: () => 0 };
  const r1 = C.make(res(['f1'], ['wrong']), null, c);
  assert.deepEqual(r1.questions, ['f2']);
  const r2 = C.make(res(['f2'], ['wrong'], { testId: r1.id }), r1, c);
  assert.deepEqual(r2.questions, ['f3']);
  const r3 = C.make(res(['f3'], ['wrong'], { testId: r2.id }), r2, c);
  assert.ok(['o1', 'o2'].includes(r3.questions[0]));   // 묶음을 다 쓰면 같은 문법·같은 유형
});
