// 분류표 3단(영역 > 단원 > 항목)과 개념 카드 연결 확인 (v3, 12/14)
const test = require('node:test'), assert = require('node:assert');
const T = require('../data/taxonomy.json'), Q = require('../data/questions.json'), C = require('../data/concepts.json');
const names = T.units.flatMap(u => u.topics.map(t => t.name));

test('T-01 영역마다 단원 코드가 실제로 있고, 모든 단원이 영역 하나에만 속함', () => {
  const codes = T.units.map(u => u.code), inAreas = T.areas.flatMap(a => a.units);
  assert.deepEqual(inAreas.filter(c => !codes.includes(c)), []);
  assert.deepEqual([...inAreas].sort(), [...codes].sort());
  for (const u of T.units) assert.ok(T.areas.find(a => a.code === u.area)?.units.includes(u.code), u.code);
});
test('T-02 항목 이름·코드 중복 없음', () => {
  assert.equal(new Set(names).size, names.length);
  const codes = T.units.flatMap(u => u.topics.map(t => t.code));
  assert.equal(new Set(codes).size, codes.length);
});
test('T-03 모든 문항의 항목이 분류표에 있음', () => {
  assert.deepEqual([...new Set(Q.map(q => q.topic))].filter(t => !names.includes(t)), []);
});
test('T-04 모든 항목에 개념 카드가 있고, 분류표에 없는 카드는 없음', () => {
  assert.deepEqual(names.filter(t => !C[t]), []);
  assert.deepEqual(Object.keys(C).filter(t => !names.includes(t)), []);
});
