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
    { passage: 'A', type: '요약문 빈칸 영작', level: 4, prompt: '요약문의 빈칸에 들어갈 말을 쓰시오.', display: 'Trying to ________ information without looking makes memory stronger.', fields: [{ label: '(A)', answers: ['recall'] }], explanation: '떠올리기(recall)가 핵심.' }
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
  assert.match(all, /선택지\(choices\) 5개/); assert.match(all, /answer는 정답 번호/); assert.doesNotMatch(all, /evidence/);   // 근거 문장은 있으면 보여 주고, 없어도 됨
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

// 교재 문항 한 파일(Duet 형식): 독해는 지문+문항으로, 문법은 지문 없는 회원 전용 문법 문항으로
const duet = () => [
  { kind: 'reading', qtype: 'order', level: 4, source: '수특B 03강 02번', pid: 'L03-02', prompt: '순서로 가장 적절한 것은?', intro: TEXT, parts: { A: 'Alpha part.', B: 'Beta part.', C: 'Gamma part.' }, choices: ['(A)-(C)-(B)', '(B)-(A)-(C)', '(B)-(C)-(A)', '(C)-(A)-(B)', '(C)-(B)-(A)'], answer: 4, explanation: '해설', no: 'R001' },
  { kind: 'reading', qtype: 'main-idea', level: 5, source: '수특B 03강 02번', pid: 'L03-02', prompt: '요지로 가장 적절한 것은?', passage: TEXT.replace('However', 'It’s true; however'), choices: ['a', 'b', 'c', 'd', 'e'], answer: 1, explanation: '해설', note: '교재 표기 고침', no: 'R002' },
  { source: '수특B 03강 02번', pid: 'L03-02', type: 'blank', topic: '수동태', level: 4, prompt: '괄호 안의 말을 알맞은 형태로 쓰시오.', sentence: 'The bridge ______ (build) in 1990.', fields: [{ label: '빈칸', answers: ['was built'] }], explanation: '과거 수동태', no: 'G001' }
];
test('fromList: Duet 형식을 지문·문항으로 바꾸고 source·pid·note는 그대로 둠', () => {
  const r = R.prepare(duet(), {}, ['수동태']);
  assert.deepEqual(r.errors, []);
  assert.equal(r.passages.length, 2);
  assert.deepEqual(r.passages[0].source, { kind: 'ebs', lesson: 3, number: 2, book: 'B', label: '수특B 03강 02번' });
  const [o, m, g] = r.questions;
  assert.equal(o.type, '글의 순서'); assert.match(o.display, /^\(A\) Alpha part\.\n\n\(B\)/);
  assert.equal(m.type, '요지'); assert.equal(m.note, '교재 표기 고침'); assert.equal(m.pid, 'L03-02');
  assert.ok(r.passages[1].text.includes('It’s true'));
  assert.equal(o.points, 3);   // 객관식 2 + 난이도 4 이상 1
  assert.equal(g.kind, 'grammar'); assert.equal(g.passage, undefined); assert.equal(g.points, 3);
  const item = R.toItem(g);
  assert.equal(item.kind, 'grammar'); assert.equal(item.topic, '수동태');
  assert.equal(G.gradeQuestion(item, ['was built']).status, 'correct');
});
test('교재 문법 문항: 분류표 밖 항목·틀린 모범답안은 막음, 시험 묶음에는 든 것만', () => {
  const b = duet(); b[2].topic = 'the 비교급'; b.push({ ...duet()[2], sentence: 'x ______ (go)', fields: [{ answers: ['went'], checks: [{ type: 'includes', value: 'goes' }] }] });
  const errs = R.prepare(b, {}, ['수동태']).errors.join('\n');
  assert.match(errs, /"the 비교급"이\(가\) 분류표에 없음/); assert.match(errs, /모범답안/);
  const bank = R.prepare(duet(), {}, ['수동태']);
  bank.questions.push({ ...bank.questions[2], id: 'r099' });
  const pack = R.makePack(['r003'], bank);
  assert.deepEqual(pack.questions.map(q => q.id), ['r003']);
  assert.deepEqual(pack.passages, []);
});
test('고친 판 다시 올리기: 같은 no·source 문항은 같은 id에 덮어쓰고, 바뀐 지문 글도 예전 지문 id로', () => {
  const tp = ['수동태'], bank = R.prepare(duet(), {}, tp);
  const fixed = duet(); fixed[1].passage = fixed[1].passage + ' Extra sentence.'; fixed[1].choices[4] = 'e2'; fixed[2].explanation = '해설 고침';
  const r = R.prepare(fixed, bank, tp);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.updated.sort(), ['r002', 'r003']);
  assert.deepEqual(r.questions.map(q => q.id).sort(), ['r002', 'r003']);
  assert.deepEqual(r.passages.map(p => p.id), [bank.questions[1].passage]);
  assert.ok(r.passages[0].text.endsWith('Extra sentence.'));
  const again = R.prepare(duet(), { passages: bank.passages, questions: bank.questions }, tp);
  assert.equal(again.questions.length, 0);
});

test('문항 본문(display) 검사: 유형마다 꼭 있어야 하는 자리 표시가 빠지면 막음', () => {
  const T = ['수동태'];
  const base = extra => {
    const b = bundle();
    b.questions = [{ ...b.questions[0], ...extra }];
    return R.prepare(b, {}, T).errors.join(' ');
  };
  // 글의 순서: (A)(B)(C)가 모두 있어야 한다
  assert.match(base({ type: '글의 순서' }), /\(A\) \(B\) \(C\)/);
  assert.match(base({ type: '글의 순서', display: '(A) 가.\n\n(B) 나.' }), /\(A\) \(B\) \(C\)/);
  assert.deepEqual(base({ type: '글의 순서', display: '(A) 가.\n\n(B) 나.\n\n(C) 다.' }), '');
  // 문장 넣기 · 흐름에 맞지 않는 문장: ①~⑤ 다섯 자리
  assert.match(base({ type: '문장 넣기', display: 'A ① B ② C ③ D ④ E' }), /① ~ ⑤/);
  assert.deepEqual(base({ type: '문장 넣기', display: 'A ① B ② C ③ D ④ E ⑤ F' }), '');
  assert.match(base({ type: '흐름에 맞지 않는 문장', display: '① 가 ② 나' }), /① ~ ⑤/);
  // 빈칸류: 밑줄 빈칸
  assert.match(base({ type: '빈칸 채우기', display: 'No blank here at all.' }), /빈칸/);
  assert.deepEqual(base({ type: '빈칸 채우기', display: 'Familiarity is not ______.' }), '');
  // 밑줄 친 말의 뜻: <u>…</u>
  assert.match(base({ type: '밑줄 친 말의 뜻', display: 'no underline' }), /밑줄/);
  assert.deepEqual(base({ type: '밑줄 친 말의 뜻', display: 'a <u>cold fish</u> here' }), '');
  // 빈칸·①~⑤·밑줄이 지문 글 안에 있으면 display 없이도 통과 (Duet 형식은 지문에 표시를 넣음)
  const q0 = { type: '빈칸 채우기', passage: 'p001', prompt: '빈칸에 들어갈 말은?', level: 3, explanation: '해설', choices: ['a', 'b', 'c', 'd', 'e'], answer: 1 };
  assert.deepEqual(R.checkQuestion(q0, 'Memory is ________ when we test ourselves.'), []);
  assert.match(R.checkQuestion(q0, 'Memory is stronger when we test ourselves.').join(' '), /빈칸/);
  assert.deepEqual(R.checkQuestion({ ...q0, type: '문장 넣기' }, 'A ① B ② C ③ D ④ E ⑤ F'), []);
  // 본문이 필요 없는 유형은 display 없이도 통과 (요지·주제 등)
  assert.deepEqual(base({}), '');
});

test('은행 전체 점검(tools/audit-reading): 지문 없는 문항·빈 본문·안 쓰는 지문을 찾고 원문은 가림', () => {
  const { audit } = require('../tools/audit-reading.js');
  const text = 'Energy can always be injected into an organization, but only for the short term in most cases.';
  const base = { type: '글의 순서', prompt: '주어진 글 다음에 이어질 글의 순서로 가장 적절한 것은?', level: 3, explanation: '해설', choices: ['(A)-(C)-(B)', '(B)-(A)-(C)', '(B)-(C)-(A)', '(C)-(A)-(B)', '(C)-(B)-(A)'], answer: 2 };
  const r = audit({
    passages: [{ id: 'p001', text }, { id: 'p002', text }],
    questions: [
      { ...base, id: 'r001', passage: 'p001', display: '(A) a\n\n(B) b\n\n(C) c' },
      { ...base, id: 'r002', passage: 'p001', display: '"secret sentence" only' },
      { ...base, id: 'r003', passage: 'p999', display: '(A) a (B) b (C) c' }
    ]
  });
  const ids = k => r.problems.filter(p => p.kind === k).map(p => p.id);
  assert.ok(!ids('오류').includes('r001'));
  assert.ok(ids('오류').includes('r002'));
  assert.ok(ids('오류').includes('r003'));
  assert.deepEqual(ids('확인'), ['p002']);
  assert.ok(!JSON.stringify(r).includes('secret sentence'));
});

test('R-PID: 같은 원래 지문(pid)의 다른 문항은 한 시험지에 같이 담지 않음', () => {
  const cart = [{ id: 'r1', pid: 'J06-37', passage: 'L1' }, { id: 'r2', pid: 'J01-31', passage: 'L2' }];
  const add = [{ id: 'r3', pid: 'J06-37', passage: 'L3' }, { id: 'r4', pid: 'J02-20', passage: 'L4' }, { id: 'r5', pid: 'J01-31', passage: 'L2' }, { id: 'r6', passage: 'L9' }];
  assert.deepStrictEqual(R.originClash(cart, add), ['r3']);
});
