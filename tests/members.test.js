// 회원 전용 교재 문항: 공개 저장소에는 암호문만 (교재 원문 저작권)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
test('M-01 members/에는 암호문(.json.enc)만 있고, 열어 보면 원문이 아님', () => {
  const dir = path.join(__dirname, '../members');
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    assert.match(f, /\.json\.enc$/, `${f}: 암호화하지 않은 파일`);
    const x = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.deepEqual(Object.keys(x).sort(), ['data', 'iv', 'key', 'tag', 'v']);
    assert.ok(!/passage|choices|answers/.test(fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 2000)));
  }
});
test('M-02 비밀키 파일이 저장소에 없음', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === '.git' || e.name === 'node_modules' || e.name === 'private' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const bad = walk(path.join(__dirname, '..')).filter(f => /\.pem$/.test(f) && /PRIVATE KEY/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
