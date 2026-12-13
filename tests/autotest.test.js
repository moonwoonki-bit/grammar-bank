const test = require('node:test'), assert = require('node:assert');
const A = require('../js/autotest.js');
const bank = require('../data/questions.json');
const qs = bank.questions || bank;
const topics = [...new Set(qs.map(q => q.topic))].slice(0, 3);

test('apportion: 합과 상한을 지킴', () => {
  const o = A.apportion({ a: 1, b: 1, c: 2 }, 10, { a: 1, b: 9, c: 9 });
  assert.equal(o.a + o.b + o.c, 10); assert.equal(o.a, 1);
  assert.deepEqual(A.apportion({ 1: 30, 2: 50, 3: 20 }, 20), { 1: 6, 2: 10, 3: 4 });
  const e = A.apportion(A.PRESETS.even, 20); assert.equal(A.LV.reduce((a, l) => a + e[l], 0), 20);
});

test('build: 고른 단원·유형 안에서 문항 수만큼, 중복 없이, 같은 seed는 같은 결과', () => {
  const o = { topics, types: ['error-fix', 'arrange', 'condition'], count: 15, mix: A.PRESETS.even, seed: 7 };
  const r = A.build(qs, o);
  assert.equal(r.ids.length, 15); assert.equal(new Set(r.ids).size, 15);
  const got = r.ids.map(id => qs.find(q => q.id === id));
  assert.ok(got.every(q => topics.includes(q.topic) && o.types.includes(q.type)));
  assert.deepEqual(A.build(qs, o).ids, r.ids);
  assert.notDeepEqual(A.build(qs, { ...o, seed: 8 }).ids, r.ids);
  assert.ok(Object.keys(r.byTopic).length === 3, '세 단원 모두 나옴');
});

test('build: 난이도 비율을 대체로 따름, 낸 문제는 빼고, 모자라면 알려 줌', () => {
  const o = { topics: [], types: [], count: 20, mix: A.PRESETS.hard, seed: 1 };
  const r = A.build(qs, o);
  assert.ok(r.byLevel[4] + r.byLevel[5] >= 9 && r.byLevel[1] + r.byLevel[2] <= 6, JSON.stringify(r.byLevel));
  const r2 = A.build(qs, { ...o, exclude: r.ids, seed: 2 });
  assert.ok(r2.ids.every(id => !r.ids.includes(id)));
  const one = [topics[0]], n = qs.filter(q => q.topic === one[0]).length;
  const r3 = A.build(qs, { topics: one, types: [], count: n + 5, mix: A.PRESETS.even, seed: 3 });
  assert.equal(r3.ids.length, n); assert.equal(r3.short, 5);
});

test('반 맞춤: 약한 단원에 더 많이, 정답률로 난이도 결정', () => {
  const att = {}; qs.filter(q => q.topic === topics[0]).slice(0, 10).forEach(q => { att[q.id] = { status: 'wrong' }; });
  qs.filter(q => q.topic === topics[1]).slice(0, 10).forEach(q => { att[q.id] = { status: 'correct' }; });
  const st = A.classStats([att], id => qs.find(q => q.id === id));
  assert.equal(st.topics[topics[0]].acc, 0); assert.equal(st.topics[topics[1]].acc, 100);
  const r = A.build(qs, { topics: topics.slice(0, 2), types: [], count: 12, mix: A.PRESETS.even, stats: st, weak: true, seed: 4 });
  assert.ok(r.byTopic[topics[0]] > r.byTopic[topics[1]], JSON.stringify(r.byTopic));
  assert.equal(A.mixFor('auto', { n: 50, acc: 90 })[5], 30);
  assert.equal(A.mixFor('auto', { n: 50, acc: 40 })[1], 30);
  assert.equal(A.mixFor('auto', { n: 3, acc: 40 })[3], 30);
});

test('swap: 같은 단원·난이도의 다른 문제로', () => {
  const r = A.build(qs, { topics, types: [], count: 6, mix: A.PRESETS.even, seed: 5 });
  const id = r.ids[0], cur = qs.find(q => q.id === id), n = A.swap(qs, r.ids, id, { seed: 1 }), nq = qs.find(q => q.id === n);
  assert.ok(n && !r.ids.includes(n)); assert.equal(nq.topic, cur.topic); assert.equal(nq.level, cur.level);
});

test('build: 새 문제가 모자라면 새 문제를 모두 쓰고 나머지만 낸 문제로', () => {
  const one = [topics[0]], ids = qs.filter(q => q.topic === one[0]).map(q => q.id);
  const used = ids.slice(0, ids.length - 3);
  const r = A.build(qs, { topics: one, types: [], count: 6, mix: A.PRESETS.even, exclude: used, seed: 9 });
  assert.equal(r.ids.length, 6); assert.ok(r.reused); assert.equal(r.fresh, 3);
  assert.ok(ids.slice(-3).every(id => r.ids.includes(id)), '새 문제 3개 모두 포함');
});
