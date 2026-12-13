#!/usr/bin/env node
/* 독해 JSON 검사 (올리기 전 미리 보기) — 서버에는 아무것도 보내지 않음
 *   node tools/check-reading.js 파일.json
 * 실제 올리기는 사이트 > 시험 출제 > 독해 지문 담기 > [독해 문항 올리기]에서 같은 검사를 거쳐 진행.
 * 지문·문항 원문(수특·모고)은 저작권 때문에 이 저장소에 커밋하지 않음 (private/ 또는 저장소 밖에 두기). */
const fs = require('fs');
const R = require('../js/reading.js');
const T = require('../data/taxonomy.json');
const file = process.argv[2];
if (!file) { console.log('사용법: node tools/check-reading.js 파일.json'); process.exit(1); }
let bundle;
try { bundle = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); }
catch (e) { console.error('JSON 형식 오류:', e.message); process.exit(1); }
const r = R.prepare(bundle, {}, T.units.flatMap(u => u.topics.map(t => t.name)));
const by = {}; r.questions.forEach(q => { by[q.type] = (by[q.type] || 0) + 1; });
console.log(`지문 ${r.passages.length}개 · 문항 ${r.questions.length}개`);
console.log(Object.entries(by).map(([t, n]) => `  ${t} ${n}`).join('\n'));
if (r.warnings.length) console.log(`\n확인할 점 ${r.warnings.length}개\n` + r.warnings.map(w => '  - ' + w).join('\n'));
if (r.errors.length) { console.log(`\n오류 ${r.errors.length}개 (고쳐야 올라감)\n` + r.errors.map(e => '  ✗ ' + e).join('\n')); process.exit(2); }
console.log('\n검사 통과 — 사이트에서 올리면 됩니다.');
