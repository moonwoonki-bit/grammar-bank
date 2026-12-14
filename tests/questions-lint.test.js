// 문항 데이터 자동 점검 (tools/qlint.js · docs/검수-체크리스트.md의 Q- 항목)
const test = require('node:test');
const assert = require('node:assert');
const L = require('../tools/qlint.js');
const Q = require('../data/questions.json'), tax = require('../data/taxonomy.json');
const base = require('./baseline/narrow-includes.json');

test('Q-01 배점이 유형·난이도 기준과 같음', () => assert.deepEqual(L.points(Q), []));
test('Q-02 같은 문장(소문항 한 줄 단위 포함)이 두 번 나오지 않음', () => assert.deepEqual(L.duplicates(Q), []));
test('Q-03 난이도 1~5, 분류표 난이도 설명도 5단계', () => assert.deepEqual(L.levels(Q, tax), []));
test('Q-04 어법 수정: 첫 틀린 부분 + 각 고친 표현이 짝맞춤 채점에서 정답', () => assert.deepEqual(L.pairs(Q), []));
test('Q-05 좁은 includes 의심 문항이 늘지 않음 (고치면 기준 목록에서 빼기)', () => {
  const now = L.narrowIncludes(Q), added = now.filter(id => !base.ids.includes(id)), fixed = base.ids.filter(id => !now.includes(id));
  assert.deepEqual(added, [], `새로 걸린 문항: 관사·소유격 없이 핵심 구문만 includes로 검사하거나, 다른 자연스러운 답을 answers에 넣으세요`);
  assert.deepEqual(fixed, [], `고쳐진 문항: tests/baseline/narrow-includes.json에서 빼 주세요`);
});
