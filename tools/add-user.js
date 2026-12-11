// 계정 추가용: node tools/add-user.js <아이디> <비밀번호> [이름]
// 출력된 한 줄을 data/users.json 배열에 붙여 넣으세요.
const Auth = require('../js/auth.js');
const [id, pw, name] = process.argv.slice(2);
if (!id || !pw) { console.error('사용법: node tools/add-user.js <아이디> <비밀번호> [이름]'); process.exit(1); }
const uid = id.trim().toLowerCase();
console.log(JSON.stringify({ id: uid, name: name || uid, pw: Auth.hashPw(uid, pw) }));
