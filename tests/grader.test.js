// 실행: node --test   (Node 18 이상, 설치할 것 없음)
const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/grader.js');
const Q = require('../data/questions.json');

const TYPES = ['error-fix', 'arrange', 'condition', 'transform', 'blank', 'ox-fix'];

test('questions.json: 형식이 올바르고 id가 겹치지 않음', () => {
  const ids = new Set();
  for (const q of Q) {
    assert.ok(q.id && !ids.has(q.id), `id 중복/누락: ${q.id}`); ids.add(q.id);
    assert.ok(TYPES.includes(q.type), `${q.id}: type`);
    assert.ok(q.prompt && q.topic, `${q.id}: prompt/topic`);
    assert.ok(Array.isArray(q.fields) && q.fields.length, `${q.id}: fields`);
    for (const f of q.fields) assert.ok(f.answers?.length, `${q.id}: answers`);
  }
});

test('questions.json: 모든 모범 답안이 자기 문제의 조건을 통과함', () => {
  for (const q of Q) for (const f of q.fields) for (const a of f.answers) {
    const r = G.gradeField(f, a);
    assert.equal(r.status, 'correct', `${q.id} "${a}"`);
    for (const c of r.checks) assert.ok(c.pass, `${q.id} "${a}" 조건 불통과: ${c.label}`);
  }
});

test('normalize: 대소문자·끝 문장부호·쉼표·축약형 무시', () => {
  assert.equal(G.normalize('  If I were you , I’d go. '), G.normalize("if i were you i'd go"));
  assert.equal(G.normalize("He doesn't know."), 'he does not know');
});

test('countWords: 축약형은 1단어', () => {
  assert.equal(G.countWords("I don't know, really."), 4);
  assert.equal(G.countWords('   '), 0);
});

test('채점: 정답 / 확인 필요 / 오답 / 부분 점수', () => {
  const g004 = Q.find(q => q.id === 'g004');
  assert.equal(G.gradeQuestion(g004, ['If I were you, I would accept the offer']).status, 'correct');
  assert.equal(G.gradeQuestion(g004, ['If I were you, I would accept the suggestion.']).status, 'review');
  assert.equal(G.gradeQuestion(g004, ['If I am you, I will accept it.']).status, 'wrong');
  const g001 = Q.find(q => q.id === 'g001');
  const r = G.gradeQuestion(g001, ['are', 'were']);
  assert.equal(r.status, 'wrong'); assert.equal(r.score, g001.points / 2);   // 두 칸 중 한 칸: 배점의 절반
});

test('배열 영작: 단어를 빼먹거나 더하면 조건 불통과', () => {
  const f = Q.find(q => q.id === 'g003').fields[0];
  assert.equal(G.gradeField(f, 'What I need is your support').checks[0].pass, false);
  assert.equal(G.gradeField(f, 'Now what I need is your support').status, 'review');
});

test('배열 단어 섞기: 어떤 seed에서도 정답 순서·원래 순서로 나오지 않음', () => {
  for (const q of Q.filter(x => x.words)) {
    const keys = q.fields[0].answers.map(a => G.normalize(a).replace(/[.!?]/g, ''));
    for (let seed = 1; seed <= 500; seed++) {
      const o = G.shuffleOrder(q.words, q.fields[0].answers, seed);
      assert.deepEqual([...o].sort((a, b) => a - b), [...q.words.keys()], `${q.id}: 단어 누락`);
      assert.ok(!keys.includes(G.normalize(o.map(i => q.words[i]).join(' '))), `${q.id} seed ${seed}: 정답 순서`);
      assert.ok(!o.every((v, i) => v === i), `${q.id} seed ${seed}: 원래 순서`);
    }
  }
  const id = 'g003', q = Q.find(x => x.id === id);
  assert.deepEqual(G.shuffleOrder(q.words, q.fields[0].answers, G.seedOf(id)), G.shuffleOrder(q.words, q.fields[0].answers, G.seedOf(id)), '같은 seed는 같은 결과');
});

test('계정: test / 1111 로그인, 틀린 비밀번호 거부', () => {
  const Auth = require('../js/auth.js');
  Auth.setUsers(require('../data/users.json'));
  // Node에는 localStorage가 없지만 Auth는 예외 없이 동작해야 함
  assert.ok(Auth.login('test', '1111', false), '정상 로그인');
  assert.ok(Auth.login(' TEST ', '1111', false), '아이디 대소문자·공백 무시');
  assert.equal(Auth.login('test', '1112', false), null);
  assert.equal(Auth.login('nobody', '1111', false), null);
  assert.equal(Auth.login('', '', false), null);
});

test('users.json: 비밀번호가 원문이 아닌 해시로 저장됨', () => {
  for (const u of require('../data/users.json')) assert.match(u.pw, /^[0-9a-f]{64}$/, `${u.id}: 해시 아님`);
});

test('문법 항목마다 비슷한 문제가 2개 이상 있음', () => {
  const by = {};
  for (const q of Q) by[q.topic] = (by[q.topic] || 0) + 1;
  for (const [t, n] of Object.entries(by)) assert.ok(n >= 3, `${t}: ${n}문항`);
});

test('tests.json: 시험의 문제 id가 모두 문제 파일에 있고, 배정 반이 계정 파일에 있음', () => {
  const T = require('../data/tests.json'), U = require('../data/users.json');
  const qids = new Set(Q.map(q => q.id)), classes = new Set(U.map(u => u.class).filter(Boolean)), ids = new Set();
  for (const t of T) {
    assert.ok(t.id && !ids.has(t.id), `시험 id 중복/누락: ${t.id}`); ids.add(t.id);
    assert.ok(t.questions.length, `${t.id}: 문항 없음`);
    for (const id of t.questions) assert.ok(qids.has(id), `${t.id}: 없는 문제 ${id}`);
    for (const c of t.classes) assert.ok(c === '전체' || classes.has(c), `${t.id}: 계정에 없는 반 ${c}`);
  }
});

test('계정: 역할과 반이 올바름', () => {
  const Auth = require('../js/auth.js');
  Auth.setUsers(require('../data/users.json'));
  assert.equal(Auth.login('teacher', '1111').role, 'teacher');
  const s = Auth.login('test', '1111');
  assert.equal(s.role, 'student'); assert.equal(s.class, '1반');
  assert.deepEqual(Auth.classes(), ['1반', '2반']);
});

test('G-01 약어 마침표(Mr. = Mr)·can not = cannot·includes 값의 마침표', () => {
  assert.equal(G.normalize('Mr. Kim can not come.'), G.normalize('Mr Kim cannot come'));
  assert.ok(G.runCheck({ type: 'includes', value: 'Mt. Everest' }, 'They climbed Mt Everest.'));
});

test('G-02 배열 단어에 두 단어 이상 구가 있어도 usesAll 통과', () => {
  assert.ok(G.runCheck({ type: 'usesAll', value: ['in order', 'to', 'win'] }, 'in order to win'));
});

test('G-03 어법 수정 두 칸 짝맞춤: me become → to become 같은 엇갈린 답은 오답', () => {
  const ef = { type: 'error-fix', sentence: 'My parents want me become a doctor.', points: 2, fields: [{ answers: ['become', 'me become'] }, { answers: ['to become', 'me to become'] }] };
  assert.equal(G.gradeQuestion(ef, ['me become', 'to become']).status, 'wrong');
  assert.equal(G.gradeQuestion(ef, ['me become', 'me to become']).status, 'correct');
  assert.equal(G.gradeQuestion(ef, ['become', 'to become']).status, 'correct');
});

test('G-04 정답 문장과 같아도 조건(단어 수)을 어기면 오답 (축약형은 1단어)', () => {
  const cond = { fields: [{ answers: ['If I had not been sick, I could have gone.'], checks: [{ type: 'words', min: 10, max: 10 }] }] };
  assert.equal(G.gradeQuestion(cond, ["If I hadn't been sick, I could have gone."]).status, 'wrong');
  assert.equal(G.gradeQuestion(cond, ['If I had not been sick, I could have gone.']).status, 'correct');
});

test('G-OX O/X 고치기: 옳은 자리는 O(○, 0, ㅇ 등), 틀린 자리는 고친 말', () => {
  const G = require('../js/grader.js');
  const q = { type: 'ox-fix', points: 3, fields: [{ label: '(a)', answers: ['O'] }, { label: '(b)', answers: ['are'] }] };
  for (const o of ['O', 'o', '○', '0', 'ㅇ']) assert.equal(G.gradeQuestion(q, [o, 'are']).status, 'correct');
  assert.equal(G.gradeQuestion(q, ['X', 'are']).status, 'wrong');
  assert.equal(G.gradeQuestion(q, ['O', 'O']).status, 'wrong');
});

test('A-KB: 한글 자판으로 친 아이디·비밀번호를 영문으로 되돌림', () => {
  const Auth = require('../js/auth.js');
  assert.strictEqual(Auth.fixKeyboard('ㅁ으ㅑㅜ'), 'admin');
  assert.strictEqual(Auth.fixKeyboard('admin'), 'admin');
  assert.strictEqual(Auth.fixKeyboard('0507'), '0507');
  assert.strictEqual(Auth.fixKeyboard('ㅅㄷㅁ촏ㄱ01'), 'teacher01');
});
