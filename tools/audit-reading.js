#!/usr/bin/env node
/* 독해 은행 전체 점검 — 서버(Firestore)에 이미 올라간 지문·문항을 내려받아 올리기 검사와 같은 규칙 + 묶음 검사로 훑는다.
 *   Actions: 「독해 점검」 워크플로를 수동 실행 (ENPEAK_ID·ENPEAK_PW 선생님 계정 비밀값 사용)
 *   로컬:    node tools/audit-reading.js 백업파일.json   (사이트의 「독해 자료 전체 내보내기」로 받은 파일)
 * 공개 저장소의 Actions 기록은 누구나 볼 수 있으므로 지문·문항 원문은 절대 찍지 않는다.
 * 찍는 것: 문항·지문 번호, 출처 이름(예: 수특B 03강 02번), 유형, 오류 종류 (인용부호 안 내용은 …로 가림). */
const fs = require('fs'), path = require('path');
const R = require('../js/reading.js');
const T = require('../data/taxonomy.json');
const topics = T.units.flatMap(u => u.topics.map(t => t.name));
const hide = s => String(s).replace(/"[^"]*"/g, '"…"');

async function fromServer() {
  const CFG = (() => { const s = fs.readFileSync(path.join(__dirname, '../js/config.js'), 'utf8'); const w = {}; new Function('window', s)(w); return w.GQ_CONFIG || {}; })();
  const id = process.env.ENPEAK_ID || '', pw = process.env.ENPEAK_PW || '';
  if (!id || !pw) throw new Error('저장소 비밀값 ENPEAK_ID · ENPEAK_PW 가 없습니다.');
  const { projectId, apiKey } = CFG.firebase;
  const HEAD = { 'Content-Type': 'application/json', Referer: 'https://moonwoonki-bit.github.io/grammar-bank/' };
  const DB = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const sign = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, { method: 'POST', headers: HEAD,
    body: JSON.stringify({ email: `${id.trim().toLowerCase()}@${CFG.loginDomain || 'enpeak.example.com'}`, password: `enpeak#${pw}`, returnSecureToken: true }) }).then(r => r.json());
  if (!sign.idToken) throw new Error('선생님 계정 로그인 실패: ' + (sign.error?.message || '알 수 없음'));
  const auth = { ...HEAD, Authorization: `Bearer ${sign.idToken}` };
  const list = async coll => { const out = []; let page = ''; do {
    const r = await fetch(`${DB}/${coll}?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { headers: auth }); const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`서버 ${r.status}: ${b.error?.status || ''}`); out.push(...(b.documents || [])); page = b.nextPageToken || ''; } while (page); return out; };
  const rows = ds => ds.map(d => ({ ...JSON.parse(d.fields?.data?.stringValue || '{}'), id: d.name.split('/').pop() }));
  return { passages: rows(await list('passages')), questions: rows(await list('readingQuestions')) };
}

/* 점검 본체 (테스트에서도 씀): → { problems: [{ id, where, kind:'오류'|'확인', why }], stats } */
function audit(bank) {
  const P = new Map(bank.passages.map(p => [p.id, p])), out = [];
  const label = x => { try { return R.sourceLabel(x?.source) || ''; } catch { return ''; } };
  const add = (id, where, kind, why) => out.push({ id, where, kind, why: hide(why) });
  const used = new Map();
  for (const p of bank.passages) { const e = R.checkPassage(p); if (e) add(p.id, label(p), '오류', e); }
  for (const q of bank.questions) {
    const p = q.passage ? P.get(q.passage) : null, where = [label(p) || label(q), q.type].filter(Boolean).join(' · ');
    if (R.isGrammar(q)) { R.checkQuestion(q).forEach(e => add(q.id, where, '오류', e)); continue; }
    if (q.passage && !p) add(q.id, where, '오류', `지문 ${q.passage}이(가) 서버에 없음 — 학생 화면에 지문이 안 나옴`);
    if (p) used.set(p.id, (used.get(p.id) || 0) + 1);
    R.checkQuestion(q, p ? p.text : null).forEach(e => add(q.id, where, '오류', e));
  }
  for (const p of bank.passages) if (!used.has(p.id)) add(p.id, label(p), '확인', '이 지문에 딸린 독해 문항이 없음');
  // 같은 지문 안에서 정답 번호가 한쪽으로 몰렸는지 (객관식 4문항 이상)
  const ans = new Map(); bank.questions.filter(q => Number.isInteger(q.answer) && q.passage).forEach(q => { const a = ans.get(q.passage) || []; a.push(q.answer); ans.set(q.passage, a); });
  for (const [pid, a] of ans) if (a.length >= 4) { const top = Math.max(...[1, 2, 3, 4, 5].map(n => a.filter(x => x === n).length)); if (top / a.length > 0.6) add(pid, label(P.get(pid)), '확인', `객관식 ${a.length}문항 중 ${top}개가 같은 정답 번호`); }
  const all = bank.questions.filter(q => Number.isInteger(q.answer)), dist = [1, 2, 3, 4, 5].map(n => all.filter(q => q.answer === n).length);
  return { problems: out, stats: { passages: bank.passages.length, questions: bank.questions.length, grammar: bank.questions.filter(R.isGrammar).length, dist } };
}

async function main() {
  const file = process.argv[2];
  const bank = file ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) : await fromServer();
  const { problems, stats } = audit({ passages: bank.passages || [], questions: bank.questions || [] });
  const err = problems.filter(p => p.kind === '오류'), chk = problems.filter(p => p.kind === '확인');
  const lines = [`# 독해 은행 점검 (${new Date().toISOString().slice(0, 10)})`, '',
    `지문 ${stats.passages}개 · 문항 ${stats.questions}개 (교재 문법 ${stats.grammar}) · 객관식 정답 분포 ①${stats.dist[0]} ②${stats.dist[1]} ③${stats.dist[2]} ④${stats.dist[3]} ⑤${stats.dist[4]}`, '',
    `**고쳐야 할 오류 ${err.length}건 · 확인할 점 ${chk.length}건**`, ''];
  const table = (rows, h) => rows.length ? [`## ${h}`, '', '| 번호 | 출처·유형 | 내용 |', '|---|---|---|', ...rows.map(p => `| ${p.id} | ${p.where.replace(/\|/g, '/')} | ${p.why.replace(/\|/g, '/')} |`), ''] : [];
  lines.push(...table(err, '오류'), ...table(chk, '확인할 점'));
  const md = lines.join('\n');
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}
if (require.main === module) main().catch(e => { console.error('점검 실패:', hide(e.message)); process.exit(1); });
module.exports = { audit };
