/* 보안 규칙 회귀 테스트 (docs/검수-체크리스트.md의 R- 항목). Firebase 에뮬레이터가 있어야 해서 node --test와 따로 돌립니다.
 *   npx -y firebase-tools emulators:exec --project demo-enpeak --only auth,firestore "node tools/rules-check.js"   (저장소 맨 위 폴더에서)
 * (Java 필요. 실제 Firebase에는 접속하지 않습니다.)
 */
const P = 'demo-enpeak', DB = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`, AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const S = v => ({ stringValue: v }), N = v => ({ integerValue: String(v) }), B = v => ({ booleanValue: v }), L = a => ({ arrayValue: { values: a.map(S) } });
const json = (u, o = {}) => fetch(u, { ...o, headers: { 'Content-Type': 'application/json', ...(o.headers || {}) } });
const owner = { Authorization: 'Bearer owner' };
const signup = async (id, pw) => (await json(`${AU}/accounts:signUp?key=fake`, { method: 'POST', body: JSON.stringify({ email: `${id}@enpeak.example.com`, password: `enpeak#${pw}`, returnSecureToken: true }) })).json();
const setDoc = (path, f) => json(`${DB}/${path}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields: f }) });
let fail = 0;
const check = (name, got, want) => { const ok = got === want; if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (응답 ${got}, 기대 ${want})`); };
(async () => {
  const t = await signup('rt-teacher', 'pw1234'), s = await signup('rt-s1', '1111'), x = await signup('rt-left', '1111'), n = await signup('rt-new', '123456');
  await setDoc(`users/${t.localId}`, { loginId: S('rt-teacher'), name: S('선생님'), class: S(''), role: S('teacher') });
  await setDoc(`users/${s.localId}`, { loginId: S('rt-s1'), name: S('학생'), class: S('1반'), role: S('student') });
  await setDoc(`users/${x.localId}`, { loginId: S('rt-left'), name: S('퇴원생'), class: S('퇴원'), role: S('student') });
  await setDoc('tests/t1', { title: S('시험'), classes: L(['1반']), questions: L(['g001']), created: S('2026-12-14') });
  await setDoc('tests/t2', { title: S('다른 반 시험'), classes: L(['2반']), questions: L(['g001']), created: S('2026-12-14') });
  const H = tok => ({ Authorization: 'Bearer ' + tok });
  const result = (u, tid, self, extra = {}) => json(`${DB}/results?documentId=${tid}__${u.localId}`, { method: 'POST', headers: H(u.idToken), body: JSON.stringify({ fields: {
    uid: S(u.localId), testId: S(tid), title: S('x'), self: B(self), questionIds: L(['g001']), answers: S('[]'), items: S('[]'), score: N(1), max: N(1), at: N(Date.now()), ...extra } }) }).then(r => r.status);
  check('R-01 배정된 시험 제출', await result(s, 't1', false), 200);
  check('R-02 배정 안 된 반 시험 제출 막힘', await result(s, 't2', false), 403);
  check('R-03 가짜 self 시험 id 막힘', await result(s, 'fake1', true), 403);
  check('R-04 스스로 만든 시험(self-) 제출', await result(s, 'self-a', true), 200);
  check('R-05 오답 클리닉(retest-) 제출', await result(s, 'retest-t1~a', true), 200);
  check('R-06 점수가 숫자가 아니면 막힘', await result(s, 'self-b', true, { score: S('100') }), 403);
  check('R-07 같은 시험 두 번 제출 막힘', await result(s, 't1', false), 409);
  check('R-08 퇴원 학생은 시험을 못 읽음', (await json(`${DB}/tests/t1`, { headers: H(x.idToken) })).status, 403);
  check('R-09 학생은 다른 학생 기록을 못 읽음', (await json(`${DB}/userdata/${t.localId}`, { headers: H(s.idToken) })).status, 403);
  check('R-10 아무나 선생님 계정을 만들 수 없음', (await json(`${DB}/users?documentId=${n.localId}`, { method: 'POST', headers: H(n.idToken), body: JSON.stringify({ fields: { loginId: S('rt-new'), name: S('t'), class: S(''), role: S('teacher') } }) })).status, 403);
  check('R-11 선생님은 결과를 읽음', (await json(`${DB}/results/t1__${s.localId}`, { headers: H(t.idToken) })).status, 200);
  console.log(fail ? `\n${fail}건 실패` : '\n보안 규칙 테스트 모두 통과');
  process.exit(fail ? 1 : 0);
})();
