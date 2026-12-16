/* 문항 데이터 점검 (tests/questions-lint.test.js가 자동으로 돌리고, 직접 실행하면 목록을 보여 줌)
 *   node tools/qlint.js        → 의심 문항 목록
 * 검사 (docs/검수-체크리스트.md의 Q-로 시작하는 항목)
 *   Q-01 배점: 유형 기본점(어법 2·빈칸 2·배열 3·전환 3·조건 4) + 난이도 4 이상 1점
 *   Q-02 같은 문장: 문장 전체·(1)(2) 소문항 한 줄 단위 (빈칸·괄호·문장부호·대소문자 무시)
 *   Q-03 난이도 1~5, 분류표 난이도 설명도 1~5
 *   Q-04 어법 수정 짝: 첫 '틀린 부분'과 각 '고친 표현'으로 고친 문장이 짝맞춤 채점에서 정답
 *   Q-05 좁은 includes 의심: 관사·소유격이 낀 4단어 이상 includes (자연스러운 다른 답을 오답 처리할 수 있음)
 */
const G = require('../js/grader.js');
const BASE = { 'error-fix': 2, blank: 2, arrange: 3, transform: 3, condition: 4, 'ox-fix': 3 };
const lineKeys = q => String(q.sentence || q.korean || '').split('\n')
  .map(l => l.replace(/^\(\d+\)\s*/, '').replace(/_+|\([^)]*\)/g, ' ').replace(/[^a-z0-9가-힣 ]/gi, ' ').toLowerCase().replace(/\s+/g, ' ').trim())
  .filter(l => l.split(' ').length >= 4);
const grammar = Q => Q.filter(q => !q.kind && q.fields);

function points(Q) { return grammar(Q).filter(q => BASE[q.type] && q.points !== BASE[q.type] + (q.level >= 4 ? 1 : 0)).map(q => `${q.id} ${q.type} 난이도${q.level} ${q.points}점`); }
function duplicates(Q) {
  const seen = new Map(), out = [];
  for (const q of Q) for (const k of lineKeys(q)) { if (seen.has(k) && seen.get(k) !== q.id) out.push(`${seen.get(k)}=${q.id} "${k}"`); else seen.set(k, q.id); }
  return out;
}
function levels(Q, tax) {
  const bad = Q.filter(q => ![1, 2, 3, 4, 5].includes(q.level)).map(q => `${q.id} level ${q.level}`);
  const keys = Object.keys(tax.levels || {}).sort().join(',');
  if (keys !== '1,2,3,4,5') bad.push(`taxonomy.levels 키가 ${keys}`);
  return bad;
}
function pairs(Q) {
  const out = [];
  for (const q of grammar(Q)) if (q.type === 'error-fix' && q.fields.length === 2)
    for (const b of q.fields[1].answers || []) if (G.gradeQuestion(q, [q.fields[0].answers[0], b]).status !== 'correct') out.push(`${q.id} ${q.fields[0].answers[0]} → ${b}`);
  return out;
}
const NARROW = /\b(the|a|an|his|her|their|our|my|your|its)\b/;
function narrowIncludes(Q) {
  const out = [];
  for (const q of grammar(Q)) for (const f of q.fields) for (const c of f.checks || [])
    if (c.type === 'includes' && String(c.value).split(/\s+/).length >= 4 && NARROW.test(String(c.value).toLowerCase())) out.push(q.id);
  return [...new Set(out)].sort();
}

module.exports = { lineKeys, points, duplicates, levels, pairs, narrowIncludes };
if (require.main === module) {
  const Q = require('../data/questions.json'), tax = require('../data/taxonomy.json');
  const show = (t, xs) => console.log(`\n${t}: ${xs.length}건\n${xs.slice(0, 40).join('\n')}`);
  show('Q-01 배점', points(Q)); show('Q-02 같은 문장', duplicates(Q)); show('Q-03 난이도', levels(Q, tax));
  show('Q-04 어법 수정 짝', pairs(Q)); show('Q-05 좁은 includes 의심 (다른 자연스러운 답이 있는지 사람이 확인)', narrowIncludes(Q));
}
