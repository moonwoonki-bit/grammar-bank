// 독해: 객관식 채점, 올리기 전 검사, 시험별 묶음
// (예시 지문은 이 테스트를 위해 직접 쓴 글. 수특·모고 원문은 저장소에 넣지 않음)
const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/grader.js');
const R = require('../js/reading.js');

const TEXT = 'Many students believe that rereading a chapter is the best way to remember it. However, research suggests that trying to recall the material without looking is far more effective. When we struggle to bring information back, the memory becomes stronger and easier to reach later.';
const bundle = () => ({
  passages: [{ id: 'A', source: { kind: 'mock', year: 2025, grade: 2, month: 9, number: 22 }, text: TEXT, card: { topic: '인출 연습의 효과' } }],
  questions: [
    { passage: 'A', type: '요지', level: 2, prompt: '다음 글의 요지로 가장 적절한 것은?', choices: ['다시 읽기가 가장 좋다.', '떠올리려 애쓰는 것이 기억을 강화한다.', '공부 시간을 늘려야 한다.', '교과서는 요약해야 한다.', '친구와 공부해야 한다.'], answer: 2, evidence: 'trying to recall the material without looking is far more effective', explanation: '보지 않고 떠올리는 연습이 더 효과적이라는 내용이다.' },
    { passage: 'A', type: '요약문 빈칸 영작', level: 3, prompt: '요약문의 빈칸에 들어갈 말을 쓰시오.', fields: [{ label: '(A)', answers: ['recall'] }], explanation: '떠올리기(recall)가 핵심.' }
  ]
});

test('객관식: 정답 번호만 맞으면 정답, 빈칸은 오답', () => {
  const q = R.toItem({ ...bundle().questions[0], id: 'r001' });
  assert.equal(G.gradeQuestion(q, ['2']).status, 'correct');
  assert.equal(G.gradeQuestion(q, ['2']).score, 2);
  assert.equal(G.gradeQuestion(q, ['3']).status, 'wrong');
  const e = G.gradeQuestion(q, ['']);
  assert.equal(e.status, 'wrong'); assert.equal(e.fields[0].status, 'empty');
});

test('우리말 쓰기는 선생님 확인(review)', () => {
  const q = R.toItem({ id: 'r9', passage: 'p1', type: '요지 우리말 쓰기', level: 2, prompt: 'p', fields: [{ answers: ['기억'] }], explanation: 'e' });
  assert.equal(G.gradeQuestion(q, ['떠올리면 오래 기억한다']).status, 'review');
  assert.equal(G.gradeQuestion(q, ['']).status, 'wrong');
});

test('prepare: 새 id를 붙이고 지문 연결', () => {
  const r = R.prepare(bundle(), { passages: [{ id: 'p007', text: 'x'.repeat(50) }], questions: [{ id: 'r012' }] });
  assert.deepEqual(r.errors, []);
  assert.equal(r.passages[0].id, 'p008');
  assert.deepEqual(r.questions.map(q => q.id), ['r013', 'r014']);
  assert.ok(r.questions.every(q => q.passage === 'p008'));
  assert.equal(r.questions[0].points, 2); assert.equal(r.questions[1].points, 5);
});

test('prepare: 잘못된 문항은 이유와 함께 막음', () => {
  const b = bundle();
  b.questions[0].choices.pop(); b.questions[0].answer = '2'; delete b.questions[0].evidence;
  b.questions[1].fields[0].checks = [{ type: 'words', min: 3 }];
  b.questions.push({ passage: 'Z', type: '감상', level: 1, prompt: 'x', explanation: 'x' });
  const r = R.prepare(b);
  const all = r.errors.join('\n');
  assert.match(all, /선택지\(choices\) 5개/); assert.match(all, /answer는 정답 번호/); assert.match(all, /evidence/);
  assert.match(all, /조건을 못 지킴/); assert.match(all, /알 수 없는 유형/);
});

test('prepare: 같은 지문·같은 문항을 다시 올리면 붙이거나 건너뜀', () => {
  const first = R.prepare(bundle());
  const again = R.prepare(bundle(), first);
  assert.deepEqual(again.errors, []);
  assert.equal(again.passages.length, 0);
  assert.equal(again.questions.length, 0);
  assert.equal(again.warnings.length, 3);
});

test('prepare: 정답 번호 쏠림 경고', () => {
  const b = bundle(); b.questions = [];
  for (let i = 0; i < 10; i++) b.questions.push({ ...bundle().questions[0], prompt: `요지 ${i}`, answer: i < 6 ? 1 : 2 });
  assert.ok(R.prepare(b).warnings.some(w => w.includes('쏠려')));
});

test('makePack: 시험에 든 지문과 그 지문의 문항 전체(확인 문제용)', () => {
  const bank = R.prepare(bundle());
  bank.passages.push({ id: 'p002', text: 'y'.repeat(50) }); bank.questions.push({ id: 'r003', passage: 'p002' });
  const pack = R.makePack(['r001'], bank);
  assert.deepEqual(pack.passages.map(p => p.id), ['p001']);
  assert.deepEqual(pack.questions.map(q => q.id), ['r001', 'r002']);
});

test('sourceLabel', () => {
  assert.equal(R.sourceLabel({ kind: 'mock', year: 2025, grade: 2, month: 9, number: 22 }), '2025 고2 9월 모의고사 22번');
  assert.equal(R.sourceLabel({ kind: 'ebs', year: 2026, lesson: 3, number: 2 }), '2026 수능특강 3강 2번');
});
