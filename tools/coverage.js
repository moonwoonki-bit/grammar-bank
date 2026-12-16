#!/usr/bin/env node
/* 문제은행 현황: 분류표(data/taxonomy.json) 기준으로 항목별·유형별·난이도별 문항 수와 목표 대비 부족분.
 *   node tools/coverage.js          표 출력
 *   node tools/coverage.js --gaps   부족한 항목만
 */
const T = require('../data/taxonomy.json');
const Q = require('../data/questions.json');
const TYPES = Object.keys(T.types);
const gapsOnly = process.argv.includes('--gaps');
const topics = T.units.flatMap(u => u.topics.map(t => ({ ...t, unit: u.name })));
const known = new Set(topics.map(t => t.name));
const pad = (s, n) => { s = String(s); const w = [...s].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 2 : 1), 0); return s + ' '.repeat(Math.max(0, n - w)); };
console.log(pad('문법 항목', 26) + TYPES.map(t => pad({ 'error-fix': '어법수정', arrange: '배열', condition: '조건', transform: '전환', blank: '빈칸', 'ox-fix': 'OX' }[t] || t, 9)).join('') + pad('난이도1/2/3/4/5', 13) + '합계/목표');
let total = 0, target = 0, short = 0, shortN = 0;
for (const t of topics) {
  const qs = Q.filter(q => q.topic === t.name);
  total += qs.length; target += t.target;
  if (qs.length < t.target) { short += t.target - qs.length; shortN++; }
  if (gapsOnly && qs.length >= t.target) continue;
  const lv = [1, 2, 3, 4, 5].map(l => qs.filter(q => q.level === l).length).join('/');
  const mark = qs.length >= t.target ? ' ✓' : ` (-${t.target - qs.length})`;
  console.log(pad(`${t.code} ${t.name}`, 26) + TYPES.map(ty => pad(qs.filter(q => q.type === ty).length || '·', 9)).join('') + pad(lv, 13) + `${qs.length}/${t.target}${mark}`);
}
const stray = [...new Set(Q.map(q => q.topic).filter(x => !known.has(x)))];
console.log(`\n전체 ${Q.length}문항 · 분류표 목표 ${target}문항 · 부족 ${short}문항 (${shortN}개 항목)`);
if (stray.length) console.log('분류표에 없는 항목:', stray.join(', '));
