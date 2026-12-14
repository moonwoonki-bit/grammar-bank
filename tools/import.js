#!/usr/bin/env node
// Duet 등에서 받은 문항 JSON을 검사한 뒤 data/questions.json에 이어 붙인다.
// 사용: node tools/import.js 받은파일.json          (검사만)
//       node tools/import.js 받은파일.json --write  (검사 통과 시 추가)
'use strict';
const fs = require('fs'), path = require('path');
const G = require('../js/grader.js');
const root = path.join(__dirname, '..');
const qPath = path.join(root, 'data/questions.json');
const bank = JSON.parse(fs.readFileSync(qPath, 'utf8'));
const tax = JSON.parse(fs.readFileSync(path.join(root, 'data/taxonomy.json'), 'utf8'));
const topics = new Set(tax.units.flatMap(u => u.topics.map(t => t.name)));
const P = { 'error-fix': 2, blank: 2, arrange: 3, transform: 3, condition: 4 };

let raw = fs.readFileSync(process.argv[2], 'utf8');
const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) raw = m[1];
const items = JSON.parse(raw);
// 중복 검사: 문장 전체뿐 아니라 (1)(2) 소문항 한 줄 단위로도 (빈칸·괄호·문장부호·대소문자 무시)
const lineKeys = q => String(q.sentence || q.korean || '').split('\n').map(l => l.replace(/^\(\d+\)\s*/, '').replace(/_+|\([^)]*\)/g, ' ').replace(/[^a-z0-9가-힣 ]/gi, ' ').toLowerCase().replace(/\s+/g, ' ').trim()).filter(l => l.split(' ').length >= 4);
const errs = [], seen = new Set(bank.map(q => (q.sentence || q.korean || '').trim())), seenLine = new Map();
bank.forEach(q => lineKeys(q).forEach(k => seenLine.set(k, q.id)));
let n = Math.max(...bank.map(q => +q.id.slice(1)));
const out = items.map((q, i) => {
  const tag = `#${i + 1} ${q.topic || ''}`;
  const bad = s => errs.push(`${tag}: ${s}`);
  if (!P[q.type]) bad('type 오류 ' + q.type);
  if (!topics.has(q.topic)) bad('분류표에 없는 topic');
  if (![1, 2, 3, 4, 5].includes(q.level)) bad('level은 1~5');
  if (!q.explanation) bad('해설 없음');
  if (!Array.isArray(q.fields) || !q.fields.length) bad('fields 없음');
  const key = (q.sentence || q.korean || '').trim();
  if (seen.has(key)) bad('기존 문항과 같은 문장'); seen.add(key);
  for (const k of lineKeys(q)) { if (seenLine.has(k)) bad(`${seenLine.get(k)}와 같은 문장: ${k}`); seenLine.set(k, `#${i + 1}`); }
  if (q.type === 'arrange') {
    if ((q.words || []).some(w => /['’]/.test(w))) bad('배열 단어에 아포스트로피');
  }
  (q.fields || []).forEach((f, k) => {
    if (!f.answers || !f.answers.length) return bad(`field${k + 1} 답 없음`);
    f.answers.forEach(a => {
      if (q.type === 'arrange' && /['’]/.test(a)) bad('배열 정답에 축약형');
      const r = G.gradeField ? G.gradeField(f, a) : null;
      if (r && r.status !== 'correct') bad(`모범답 채점 실패: "${a}"`);
      (f.checks || []).forEach(c => {
        if (G.runCheck && !G.runCheck(c, a)) bad(`체크 불통과 [${c.type} ${JSON.stringify(c.value ?? [c.min, c.max])}]: "${a}"`);
      });
    });
  });
  const { id, ...rest } = q;
  return { id: 'g' + String(++n).padStart(3, '0'), ...rest, points: P[q.type] + (q.level >= 4 ? 1 : 0) };
});
if (errs.length) { console.log(`문제 ${errs.length}건:\n- ` + errs.join('\n- ')); process.exit(1); }
console.log(`검사 통과: ${out.length}문항 (${out[0].id}~${out[out.length - 1].id})`);
if (process.argv.includes('--write')) {
  // 기존 줄은 그대로 두고 새 문항만 한 줄씩 덧붙인다 (기존 형식: ", " / ": " 구분자)
  const ser = v => Array.isArray(v) ? '[' + v.map(ser).join(', ') + ']'
    : v && typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + ser(x)).join(', ') + '}'
    : JSON.stringify(v);
  const text = fs.readFileSync(qPath, 'utf8').replace(/\s*\]\s*$/, '');
  fs.writeFileSync(qPath, text + ',\n' + out.map(ser).join(',\n') + '\n]\n');
  console.log('data/questions.json에 추가 완료');
}
