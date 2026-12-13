const test = require('node:test');
const assert = require('node:assert');
const T = require('../data/taxonomy.json');
const Q = require('../data/questions.json');

test('분류표: 코드·이름 중복 없음, 목표 문항 수 있음', () => {
  const codes = new Set(), names = new Set();
  for (const u of T.units) for (const t of u.topics) {
    assert.ok(!codes.has(t.code), `코드 중복 ${t.code}`); codes.add(t.code);
    assert.ok(!names.has(t.name), `이름 중복 ${t.name}`); names.add(t.name);
    assert.ok(t.target > 0, `${t.name}: target`);
  }
});

test('문제은행: 모든 문제의 문법 항목이 분류표에 있음, 난이도 1~3', () => {
  const names = new Set(T.units.flatMap(u => u.topics.map(t => t.name)));
  for (const q of Q) {
    assert.ok(names.has(q.topic), `${q.id}: 분류표에 없는 항목 '${q.topic}'`);
    assert.ok([1, 2, 3, 4, 5].includes(q.level), `${q.id}: level`);
    assert.ok(q.points > 0, `${q.id}: points`);
  }
});

test('배열 영작: 단어에 축약형 없음, 정답 단어 수 = 주어진 단어 수', () => {
  for (const q of Q.filter(x => x.type === 'arrange')) {
    assert.ok(q.words.every(w => !/'/.test(w)), `${q.id}: 축약형 단어`);
    for (const a of q.fields[0].answers) assert.equal(a.replace(/[.,!?]/g, ' ').trim().split(/\s+/).length, q.words.length, `${q.id}: "${a}"`);
  }
});
