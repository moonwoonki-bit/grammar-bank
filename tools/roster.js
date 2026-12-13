// 원생 명단으로 학생 계정 일괄 생성
//   node tools/roster.js 명단.csv            (미리보기만: 아무것도 만들지 않음)
//   node tools/roster.js 명단.csv --apply    (실제로 생성)
// 명단: 한 줄에 한 명. "분반,이름" 또는 "이름,분반" (쉼표·탭 모두 가능, 첫 줄에 '이름','분반' 머리글이 있으면 그걸 따름)
// 아이디는 enpeak001부터 이어서, 비밀번호는 무작위 6자리 숫자.
// 결과: private/accounts-날짜.csv (엑셀용), private/accounts-날짜.html (인쇄용 계정표)
//   서버 모드(firebase): 선생님 비밀번호를 TEACHER_PW 환경변수로 주세요.
//   로컬 모드(local)  : data/users.json 에 추가합니다.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PREFIX = 'enpeak';

function parseRoster(text) {
  const rows = text.replace(/^﻿/, '').split(/\r?\n/).map(l => l.split(/[,\t]/).map(c => c.trim().replace(/^"|"$/g, ''))).filter(r => r.some(Boolean));
  if (!rows.length) return [];
  let iName = -1, iClass = -1;
  const head = rows[0].map(c => c.replace(/\s/g, ''));
  head.forEach((c, i) => { if (/^(이름|성명|학생명|name)$/i.test(c)) iName = i; if (/^(분반|반|클래스|class)$/i.test(c)) iClass = i; });
  let body = rows;
  if (iName >= 0) body = rows.slice(1);
  else if (/반$/.test(rows[0][0]) || /^[A-Za-z0-9]{1,3}$/.test(rows[0][0])) { iClass = 0; iName = 1; }
  else { iName = 0; iClass = 1; }
  return body.map((r, n) => ({ line: n + 1, name: r[iName] || '', class: r[iClass] || '' }));
}

function nextNumbers(existingIds, count) {
  let max = 0;
  for (const id of existingIds) { const m = String(id).match(new RegExp(`^${PREFIX}(\\d{3,})$`)); if (m) max = Math.max(max, +m[1]); }
  return Array.from({ length: count }, (_, i) => `${PREFIX}${String(max + 1 + i).padStart(3, '0')}`);
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function writeOutputs(list, siteUrl) {
  const dir = path.join(__dirname, '../private'); fs.mkdirSync(dir, { recursive: true });
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const csv = '﻿아이디,비밀번호,이름,분반\n' + list.map(s => [s.loginId, s.password, s.name, s.class].join(',')).join('\n') + '\n';
  const html = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><title>학생 계정표</title>
<style>body{font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;margin:20px}h1{font-size:20px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.c{border:1.5px dashed #999;border-radius:10px;padding:14px;break-inside:avoid}
.c b{font-size:18px}.c small{color:#666}.c dl{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin:10px 0 0}.c dt{color:#666}.c dd{margin:0;font:600 17px/1.3 ui-monospace,Menlo,monospace}
@media print{h1,p{display:none}body{margin:0}}</style>
<h1>학생 계정표 (${list.length}명)</h1><p>잘라서 학생에게 나눠 주세요. 처음 로그인한 뒤 비밀번호를 바꾸게 하세요.</p>
<div class="g">${list.map(s => `<div class="c"><b>${esc(s.name)}</b> <small>${esc(s.class)}</small><dl><dt>아이디</dt><dd>${esc(s.loginId)}</dd><dt>비밀번호</dt><dd>${esc(s.password)}</dd></dl>${siteUrl ? `<small>${esc(siteUrl)}</small>` : ''}</div>`).join('')}</div></html>`;
  const f1 = path.join(dir, `accounts-${stamp}.csv`), f2 = path.join(dir, `accounts-${stamp}.html`);
  fs.writeFileSync(f1, csv); fs.writeFileSync(f2, html);
  return [f1, f2];
}

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) { console.error('사용법: node tools/roster.js 명단.csv [--apply] [--site=https://...]'); process.exit(1); }
  const apply = flags.includes('--apply'), site = (flags.find(f => f.startsWith('--site=')) || '').slice(7);
  const people = parseRoster(fs.readFileSync(file, 'utf8'));
  const bad = people.filter(p => !p.name || !p.class);
  if (bad.length) { console.error('이름이나 분반이 빈 줄:', bad.map(b => b.line).join(', ')); process.exit(1); }
  const { loadConfig } = require('./fb.js'); const cfg = loadConfig();

  let existing = [], create;
  if (cfg.backend === 'firebase') {
    const fb = require('./fb.js').client(cfg);
    if (!process.env.TEACHER_PW) { console.error('서버 모드: TEACHER_PW 환경변수에 선생님 비밀번호를 주세요.'); process.exit(1); }
    const li = await fb.signIn('teacher', process.env.TEACHER_PW); if (!li.ok) { console.error('선생님 로그인 실패'); process.exit(1); }
    const users = await fb.listUsers(); existing = users.map(u => u.loginId);
    const dup = people.filter(p => users.some(u => u.name === p.name && u.class === p.class));
    if (dup.length) console.warn('이미 같은 이름·분반이 있는 학생(건너뜀):', dup.map(d => `${d.name}(${d.class})`).join(', '));
    people.splice(0, people.length, ...people.filter(p => !dup.includes(p)));
    create = async list => {
      const out = [];
      for (const s of list) {
        const r = await fb.signUp(s.loginId, s.password);
        if (!r.ok) { out.push({ ...s, ok: false, error: r.body?.error?.message }); continue; }
        const w = await fb.setDoc(`users/${r.body.localId}`, { loginId: s.loginId, name: s.name, class: s.class, role: 'student' });
        out.push({ ...s, ok: w.ok, error: w.ok ? '' : w.body?.error?.message });
      }
      return out;
    };
  } else {
    const Auth = require('../js/auth.js'), uf = path.join(__dirname, '../data/users.json');
    const users = JSON.parse(fs.readFileSync(uf, 'utf8')); existing = users.map(u => u.id);
    create = async list => {
      fs.writeFileSync(uf, '[\n' + [...users, ...list.map(s => ({ id: s.loginId, name: s.name, role: 'student', class: s.class, pw: Auth.hashPw(s.loginId, s.password) }))].map(u => JSON.stringify(u)).join(',\n') + '\n]\n');
      return list.map(s => ({ ...s, ok: true }));
    };
  }
  const ids = nextNumbers(existing, people.length);
  const list = people.map((p, i) => ({ loginId: ids[i], password: String(crypto.randomInt(0, 1e6)).padStart(6, '0'), name: p.name, class: p.class }));
  console.log(`${cfg.backend === 'firebase' ? '서버' : '로컬'} 모드 · ${list.length}명`);
  list.forEach(s => console.log(`  ${s.loginId}  ${s.class}  ${s.name}`));
  if (!apply) { console.log('\n미리보기입니다. 실제로 만들려면 --apply 를 붙이세요.'); return; }
  const done = await create(list);
  const ok = done.filter(d => d.ok), fail = done.filter(d => !d.ok);
  if (fail.length) console.error('실패:', fail.map(f => `${f.loginId} ${f.name}: ${f.error}`).join('\n'));
  if (ok.length) console.log(`\n${ok.length}명 생성. 계정표:\n  ${writeOutputs(ok, site).join('\n  ')}`);
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { parseRoster, nextNumbers };
