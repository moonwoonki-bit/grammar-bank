#!/usr/bin/env node
/* members/*.json.enc 를 풀어 회원 전용 은행(Firestore passages·readingQuestions)에 올린다. Actions 전용.
 * 환경값: MEMBER_PRIVATE_KEY(비밀키 PEM), ENPEAK_ID·ENPEAK_PW(선생님 계정), 선택 EMULATOR=1(연습 서버)
 * 같은 지문·문항은 Reading.prepare가 건너뛰므로 여러 번 돌려도 안전하다.
 * 공개 저장소의 Actions 기록은 누구나 볼 수 있으므로 문항 내용은 출력하지 않는다 (개수·오류 종류만). */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const Reading = require('../../js/reading.js');
const CFG = (() => { const s = fs.readFileSync(path.join(__dirname, '../../js/config.js'), 'utf8'); const w = {}; new Function('window', s)(w); return w.GQ_CONFIG || {}; })();
const env = k => process.env[k] || '';
const emu = env('EMULATOR') ? { auth: 'http://127.0.0.1:9099', firestore: 'http://127.0.0.1:8080' } : null;
const projectId = emu ? 'demo-enpeak' : CFG.firebase.projectId, apiKey = emu ? 'fake' : CFG.firebase.apiKey;
const AUTH = `${emu ? emu.auth + '/' : 'https://'}identitytoolkit.googleapis.com/v1`;
const DB = `${emu ? emu.firestore : 'https://firestore.googleapis.com'}/v1/projects/${projectId}/databases/(default)/documents`;
const HEAD = { 'Content-Type': 'application/json', Referer: 'https://moonwoonki-bit.github.io/grammar-bank/' };
const hide = s => String(s).replace(/"[^"]*"/g, '"…"');   // 오류 문구 속 인용(교재 문장 가능)은 가림

// 붙여 넣다 줄바꿈이 사라지거나 \n 글자로 바뀌어도 받아 줌. 머리·꼬리 줄을 떼고 본문만 64자씩 다시 맞춘다.
function fixKey(raw) {
  const s = String(raw).replace(/\\n/g, '\n').replace(/\r/g, '');
  const kind = (/-----BEGIN ([A-Z ]+?)-----/.exec(s) || [])[1] || 'PRIVATE KEY';
  const body = s.replace(/-----(BEGIN|END) [A-Z ]+?-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  return `-----BEGIN ${kind}-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END ${kind}-----\n`;
}
// 키 값은 찍지 않고 모양만 알려 줌 (공개 로그)
function keyShape(raw) {
  const s = String(raw).replace(/\\n/g, '\n'), body = s.replace(/-----(BEGIN|END) [A-Z ]+?-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  let ok = 'O'; try { crypto.createPrivateKey(fixKey(s)); } catch { ok = 'X'; }
  return `머리줄 ${/-----BEGIN /.test(s) ? 'O' : 'X'} · 꼬리줄 ${/-----END /.test(s) ? 'O' : 'X'} · 본문 ${body.length}자(정상 2392자) · 키로 읽힘 ${ok}`;
}

function open(file, pem) {
  const x = JSON.parse(fs.readFileSync(file, 'utf8'));
  const key = crypto.privateDecrypt({ key: fixKey(pem), oaepHash: 'sha256' }, Buffer.from(x.key, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(x.iv, 'base64'));
  d.setAuthTag(Buffer.from(x.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(x.data, 'base64')), d.final()]).toString('utf8').replace(/^﻿/, ''));
}
const str = v => ({ stringValue: v });
async function main() {
  const pem = env('MEMBER_PRIVATE_KEY'), id = env('ENPEAK_ID'), pw = env('ENPEAK_PW');
  if (!pem || !id || !pw) { console.log('건너뜀: 저장소 비밀값 MEMBER_PRIVATE_KEY · ENPEAK_ID · ENPEAK_PW 가 아직 없습니다.'); return; }
  const dir = path.join(__dirname, '../../members');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json.enc')).sort() : [];
  if (!files.length) { console.log('올릴 파일 없음'); return; }

  const domain = CFG.loginDomain || 'enpeak.example.com';
  const sign = await fetch(`${AUTH}/accounts:signInWithPassword?key=${apiKey}`, { method: 'POST', headers: HEAD, body: JSON.stringify({ email: `${id.trim().toLowerCase()}@${domain}`, password: `enpeak#${pw}`, returnSecureToken: true }) }).then(r => r.json());
  if (!sign.idToken) throw new Error('선생님 계정 로그인 실패: ' + (sign.error?.message || '알 수 없음'));
  const auth = { ...HEAD, Authorization: `Bearer ${sign.idToken}` };
  const call = async (url, opts = {}) => { const r = await fetch(url, { ...opts, headers: auth }); const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`서버 ${r.status}: ${b.error?.status || ''}`); return b; };
  const list = async coll => { const out = []; let page = ''; do { const b = await call(`${DB}/${coll}?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`); out.push(...(b.documents || [])); page = b.nextPageToken || ''; } while (page); return out; };
  const rows = ds => ds.map(d => ({ ...JSON.parse(d.fields?.data?.stringValue || '{}'), id: d.name.split('/').pop() }));
  const bank = { passages: rows(await list('passages')), questions: rows(await list('readingQuestions')) };
  console.log(`서버 은행(올리기 전): 지문 ${bank.passages.length} · 문항 ${bank.questions.length} (교재 문법 ${bank.questions.filter(Reading.isGrammar).length})`);
  const T = require('../../data/taxonomy.json'), topics = T.units.flatMap(u => u.topics.map(t => t.name));

  let bad = 0;
  for (const f of files) {
    let bundle;
    try { bundle = open(path.join(dir, f), pem); } catch (e) { console.log(`✗ ${f}: 풀 수 없음 (비밀키가 맞는지 확인) — ${keyShape(pem)}`); bad++; continue; }
    const r = Reading.prepare(bundle, bank, topics);
    if (r.errors.length) { console.log(`✗ ${f}: 오류 ${r.errors.length}개 — 하나도 올리지 않음`); r.errors.slice(0, 15).forEach(e => console.log('   - ' + hide(e))); bad++; continue; }
    const jobs = [...r.passages.map(p => [`passages/${p.id}`, p]), ...r.questions.map(q => [`readingQuestions/${q.id}`, q])];
    for (let i = 0; i < jobs.length; i += 10) await Promise.all(jobs.slice(i, i + 10).map(([p, x]) => { const { id: _, ...rest } = x; return call(`${DB}/${p}`, { method: 'PATCH', body: JSON.stringify({ fields: { data: str(JSON.stringify(rest)) } }) }); }));
    const put = (list, xs) => xs.forEach(x => { const i = list.findIndex(y => y.id === x.id); if (i >= 0) list[i] = x; else list.push(x); });
    const upd = new Set(r.updated || []), oldP = new Set(bank.passages.map(p => p.id));
    const fresh = r.questions.filter(q => !upd.has(q.id)), g = fresh.filter(Reading.isGrammar).length;
    put(bank.passages, r.passages); put(bank.questions, r.questions);
    console.log(`✓ ${f}: 새 지문 ${r.passages.filter(p => !oldP.has(p.id)).length} · 새 독해 ${fresh.length - g} · 새 교재 문법 ${g}${fresh.length ? ` (${fresh[0].id}~${fresh.at(-1).id})` : ''} · 고친 문항 ${upd.size}${r.questions.length ? '' : ' (이미 모두 최신)'}`);
  }
  const stray = [...new Set(bank.questions.flatMap(q => Reading.isGrammar(q) ? [q.topic] : (Array.isArray(q.grammar) ? q.grammar : [])).filter(x => x && !topics.includes(x)))];
  console.log(`서버 은행(올린 뒤): 지문 ${bank.passages.length} · 문항 ${bank.questions.length} (교재 문법 ${bank.questions.filter(Reading.isGrammar).length})`);
  console.log(stray.length ? `분류표에 없는 문법 항목: ${stray.length}개 (${stray.join(', ')})` : '분류표에 없는 문법 항목: 없음');
  if (bad) process.exit(1);
}
main().catch(e => { console.error('실패: ' + hide(e.message)); process.exit(1); });
