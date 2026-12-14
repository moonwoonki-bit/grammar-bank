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

test('A-01 분석표: 보완은 3문항 이상, 반 평균은 반 전체 5문항 이상일 때만, 표본 적으면 판단 미룸', () => {
  const attempts = { a: { status: 'correct', at }, b: { status: 'correct', at }, f: { status: 'correct', at }, c: { status: 'wrong', at }, d: { status: 'wrong', at }, e: { status: 'correct', at: 1 }, _meta: {} };
  const mate = { c: { status: 'correct', at }, d: { status: 'correct', at }, e: { status: 'correct', at } };
  const d = A.build({ attempts: { ...attempts, e: { status: 'wrong', at } }, classAttempts: [attempts, mate, mate], qById, order: ['관계대명사', '수동태'], from: 500, to: 5000 });
  // 3문항 이상·60% 미만만 보완, 반 평균은 반 전체 5문항 이상일 때만
  assert.deepEqual(d.topics.map(t => [t.topic, t.n, t.p, t.mark, t.cls]), [['관계대명사', 3, 0, 'weak', 75], ['수동태', 3, 100, 'strong', null]]);
  assert.equal(d.kpi.solved, 6);
  const small = A.build({ attempts: { a: { status: 'wrong', at }, c: { status: 'wrong', at } }, qById, from: 500, to: 5000 });
  assert.match(A.comment(small, '김엔픽'), /푼 문제가 적어/);
});

test('분석표: 대단원으로 묶고 단원 안의 약한 항목 이름을 붙임', () => {
  const Q2 = { ...Q, g: { topic: '관계부사', level: 2 }, h: { topic: '관계부사', level: 2 }, i: { topic: '관계부사', level: 3 }, j: { topic: '4·5형식 수동태', level: 3 }, k: { topic: '4·5형식 수동태', level: 3 } };
  const ok = id => ({ status: 'correct', at }), no = id => ({ status: 'wrong', at });
  const attempts = { a: ok(), b: ok(), f: ok(), j: ok(), k: ok(), c: no(), d: no(), g: ok(), h: no(), i: no() };
  const units = [{ name: '수동태', topics: ['수동태', '4·5형식 수동태'] }, { name: '관계사', topics: ['관계대명사', '관계부사'] }];
  const d = A.build({ attempts, qById: id => Q2[id], units, from: 500, to: 5000 });
  assert.deepEqual(d.units.map(u => [u.unit, u.n, u.p, u.mark, u.weakTopics]), [['수동태', 5, 100, 'strong', []], ['관계사', 5, 20, 'weak', ['관계부사']]]);
  assert.match(A.comment(d, '김엔픽'), /수동태 단원은 안정적.*관계사\(관계부사\) 단원은 정답률이 낮아/);
});

test('W-01~05 주간: 클리닉을 id로 묶음·같은 제목 분리·지난 시험 클리닉·독해 확인 1회로 끝·자율 시험 제외·표본 적으면 4주 대비 안 함·정답률 표기', () => {
  const D = 864e5, w = 100 * D;   // 그 주 월요일
  const ok = t => ({ status: 'correct', at: t }), no = t => ({ status: 'wrong', at: t });
  const Q2 = { ...Q, g: { topic: '수동태', level: 1 }, h: { topic: '수동태', level: 1 }, i: { topic: '수동태', level: 1 }, r: { topic: '독해', kind: 'reading' } };
  const results = [
    { testId: 't3', title: '문법 평가', self: false, score: 6, max: 10, at: w + D },
    { testId: 'retest-t3~a', title: '재시험 1차 · 문법 평가', self: true, score: 3, max: 4, at: w + D + 9, questionIds: ['a', 'b'], items: [ok(), no()] },
    { testId: 'retest-t3~b', title: '재시험 2차 · 문법 평가', self: true, score: 1, max: 1, at: w + 2 * D, questionIds: ['b'], items: [ok()] },
    { testId: 't4', title: '단어', self: false, score: 9, max: 10, at: w + 3 * D },
    { testId: 't5', title: '문법 평가', self: false, score: 5, max: 10, at: w + 4 * D },   // 같은 제목이지만 다른 시험
    { testId: 'self-x', title: '내 시험지', self: true, score: 0, max: 10, at: w + 4 * D },   // 자율 시험은 빠짐
    { testId: 't0', title: '지난주 독해', self: false, score: 2, max: 10, at: w - D },
    { testId: 'retest-t0~c', title: '재시험 1차 · 지난주 독해', self: true, score: 0, max: 2, at: w + D, questionIds: ['r'], items: [no()] }];
  const attempts = { a: ok(w + D), b: ok(w + D), f: ok(w + D), c: no(w + D), g: ok(w + D), h: ok(w + D), d: no(w - 3 * D), e: no(w - 3 * D), i: no(w - 3 * D), x: {} };
  const r = A.weekly({ results, attempts, qById: id => Q2[id], weekStart: w, now: w + 6 * D });
  assert.deepEqual(r.tests.map(t => [t.title, t.steps, t.state, t.carried]), [['문법 평가', [60, 75, 100], 'done', false], ['단어', [90], 'pass', false], ['문법 평가', [50], 'doing', false], ['지난주 독해', [20, 0], 'done', true]]);
  assert.equal(r.kpi.tests, 3); assert.equal(r.kpi.avg, 67); assert.equal(r.kpi.clinic, 'doing');
  assert.equal(r.kpi.acc, 83); assert.equal(r.kpi.delta, null);   // 지난 4주 3문항뿐이라 비교 안 함
  const c = A.weeklyComment(r, '김엔픽');
  assert.match(c, /시험 3회, 평균 정답률은 67%.*문법 평가에서는 첫 정답률 60%에서 오답 클리닉 2차까지.*다시 다질 예정/);
  assert.doesNotMatch(c, /0%가 나와|점입니다/);
  assert.match(A.weeklyComment(A.weekly({ results: [], attempts: {}, qById, weekStart: w }), '이엔픽'), /푼 문제가 없습니다/);
});

test('A-02 분석표: 학생 자율 시험(self-)은 시험·클리닉에서 빠지고, retest-만 클리닉', () => {
  const d = A.build({ results: [
    { testId: 't1', title: '시험', score: 5, max: 10, at },
    { testId: 'self-a', title: '내 시험지', self: true, score: 0, max: 10, at },
    { testId: 'retest-t1~a', title: '재시험 1차 · 시험', self: true, score: 2, max: 2, at }], qById, from: 0, to: 5000 });
  assert.equal(d.kpi.tests, 1); assert.equal(d.kpi.retests, 1); assert.equal(d.tests.length, 2);
  assert.match(A.comment(d, '김엔픽'), /평균 정답률은 50%/);
});
