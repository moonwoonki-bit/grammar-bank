// 계정 추가용: node tools/add-user.js <아이디> <비밀번호> <이름> [반] [student|teacher]
// 예) node tools/add-user.js kim 2580 "김민준" 1반
//     node tools/add-user.js lee 7777 "이선생" "" teacher
// 출력된 한 줄을 data/users.json 배열에 붙여 넣으세요.
const Auth = require('../js/auth.js');
const [id, pw, name, cls, role] = process.argv.slice(2);
if (!id || !pw) { console.error('사용법: node tools/add-user.js <아이디> <비밀번호> <이름> [반] [student|teacher]'); process.exit(1); }
const uid = id.trim().toLowerCase();
const u = { id: uid, name: name || uid, role: role === 'teacher' ? 'teacher' : 'student', pw: Auth.hashPw(uid, pw) };
if (cls) u.class = cls;
console.log(JSON.stringify(u));
