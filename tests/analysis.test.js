const test = require('node:test');
const assert = require('node:assert');
const A = require('../js/analysis.js');

const Q = { a: { topic: '수동태', level: 1 }, b: { topic: '수동태', level: 3 }, c: { topic: '관계대명사', level: 5 }, d: { topic: '관계대명사', level: 4 }, e: { topic: '관계대명사', level: 2 }, f: { topic: '수동태', level: 2 } };
const qById = id => Q[id];
const at = 1000;

test('분석표: 시험별 난이도 3구간, 재시험은 평균에서 빼고 클리닉으로 셈', () => {
  const results = [
    { title: '1주차', self: false, score: 6, max: 10, at, questionIds: ['a', 'b', 'c'], items: [{ status: 'correct' }, { status: 'wrong' }, { status: 'correct' }] },
    { title: '재시험 1차 · 1주차', self: true, score: 2, max: 2, at: at + 1, questionIds: ['b'], items: [{ status: 'correct' }] },
    { title: '옛 시험', self: false, score: 0, max: 10, at: 1, questionIds: [], items: [] }];
  const d = A.build({ results, qById, from: 500, to: 5000 });
  assert.equal(d.tests.length, 2);
  assert.deepEqual(d.tests[0].band.map(b => [b.name, b.c, b.t]), [['하', 1, 1], ['중', 0, 1], ['상', 1, 1]]);
  assert.equal(d.kpi.tests, 1); assert.equal(d.kpi.retests, 1); assert.equal(d.kpi.avg, 60);
});

test('분석표: 항목별 정답률·반 평균·우수/보완 표시, 분류표 순서', () => {
  const attempts = { a: { status: 'correct', at }, b: { status: 'correct', at }, f: { status: 'correct', at }, c: { status: 'wrong', at }, d: { status: 'wrong', at }, e: { status: 'correct', at: 1 }, _meta: {} };
  const mate = { c: { status: 'correct', at }, d: { status: 'correct', at } };
  const d = A.build({ attempts, classAttempts: [attempts, mate], qById, order: ['관계대명사', '수동태'], from: 500, to: 5000 });
  assert.deepEqual(d.topics.map(t => [t.topic, t.n, t.p, t.mark, t.cls]), [['관계대명사', 2, 0, 'weak', 50], ['수동태', 3, 100, 'strong', 100]]);
  assert.equal(d.kpi.solved, 5);
});

test('분석표: 대단원으로 묶고 단원 안의 약한 항목 이름을 붙임', () => {
  const Q2 = { ...Q, g: { topic: '관계부사', level: 2 }, h: { topic: '관계부사', level: 2 }, i: { topic: '관계부사', level: 3 }, j: { topic: '4·5형식 수동태', level: 3 }, k: { topic: '4·5형식 수동태', level: 3 } };
  const ok = id => ({ status: 'correct', at }), no = id => ({ status: 'wrong', at });
  const attempts = { a: ok(), b: ok(), f: ok(), j: ok(), k: ok(), c: no(), d: no(), g: ok(), h: no(), i: no() };
  const units = [{ name: '수동태', topics: ['수동태', '4·5형식 수동태'] }, { name: '관계사', topics: ['관계대명사', '관계부사'] }];
  const d = A.build({ attempts, qById: id => Q2[id], units, from: 500, to: 5000 });
  assert.deepEqual(d.units.map(u => [u.unit, u.n, u.p, u.mark, u.weakTopics]), [['수동태', 5, 100, 'strong', []], ['관계사', 5, 20, 'weak', ['관계대명사', '관계부사']]]);
  assert.match(A.comment(d, '김엔픽'), /수동태 단원은 안정적.*관계사\(관계대명사, 관계부사\) 단원은 정답률이 낮아/);
});
