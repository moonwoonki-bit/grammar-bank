// 처음 한 번: 선생님 계정을 만들고 등록합니다.
//   node tools/firebase-setup.js [선생님 이름]
// 비밀번호는 무작위로 만들어 private/teacher.txt 에 저장합니다. 로그인 후 '비밀번호 변경'으로 바꾸세요.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { client } = require('./fb.js');
(async () => {
  const fb = client(), name = process.argv[2] || '선생님';
  const pw = process.env.TEACHER_PW || crypto.randomBytes(9).toString('base64url');
  let r = await fb.signUp('teacher', pw);
  if (!r.ok) {
    if (String(r.body?.error?.message).includes('EMAIL_EXISTS')) { console.error('teacher 계정이 이미 있습니다. 비밀번호를 TEACHER_PW로 주면 등록만 다시 합니다.'); if (!process.env.TEACHER_PW) process.exit(1); }
    else { console.error('계정 생성 실패:', r.body?.error?.message || r.status); process.exit(1); }
  }
  // 등록이 실패해도 비밀번호를 잃지 않도록 먼저 저장
  const dir = path.join(__dirname, '../private'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'teacher.txt'), `아이디: teacher\n비밀번호: ${pw}\n로그인 후 오른쪽 위 '비밀번호 변경'으로 꼭 바꾸세요.\n`);
  r = await fb.signIn('teacher', pw);
  if (!r.ok) { console.error('로그인 실패:', r.body?.error?.message); process.exit(1); }
  const w = await fb.setDoc(`users/${r.body.localId}`, { loginId: 'teacher', name, class: '', role: 'teacher' });
  if (!w.ok) { console.error('선생님 등록 실패 (보안 규칙을 먼저 게시했는지 확인):', w.body?.error?.message || w.status); process.exit(1); }
  console.log('선생님 계정을 만들었습니다. 비밀번호: private/teacher.txt');
})().catch(e => { console.error(e.message); process.exit(1); });
