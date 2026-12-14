// 화면 코드 지킴이 (docs/검수-체크리스트.md의 U- 항목)
// js/app.js는 화면과 섞여 있어 직접 돌려 보기 어려우므로, 검수에서 고친 장치가 코드에 남아 있는지 확인합니다.
// 코드를 고쳐 이 테스트가 깨지면, 같은 안전장치가 다른 방식으로 남아 있는지 확인한 뒤 테스트를 함께 고치세요.
const test = require('node:test');
const assert = require('node:assert');
const src = require('fs').readFileSync(require('path').join(__dirname, '../js/app.js'), 'utf8');
const fn = name => { const i = src.indexOf(name); assert.ok(i >= 0, name + ' 없음'); return src.slice(i, i + 4000); };

test('U-01 시험 제출 직후 저장을 기다림 (탭을 바로 닫아도 클리닉이 남음)', () => assert.match(fn('async function submitExam'), /saveDrafts\(\); saveAttempts\(\);\s*\n\s*await Backend\.flush\(\)/));
test('U-02 분석표·주간 리포트는 저장된 점수 대신 답안으로 다시 채점', () => {
  assert.match(fn('async function openAnalysis'), /results: results\.map\(regrade\)/);
  assert.match(fn('async function openWeekly'), /results: results\.map\(regrade\)/);
});
test('U-03 주간 리포트 PNG: 포커스 해제·글꼴 대기·no-print 제외', () => assert.match(fn('async function wkPng'), /blur\(\)[\s\S]*fonts\?\.ready[\s\S]*ignoreElements[\s\S]*no-print/));
test('U-04 PNG 파일 이름에 분반·이름·아이디 (동명이인 덮어쓰기 방지)', () => assert.match(src, /wkFile = \(a, start\) => `\$\{\[a\.dataset\.wkClass, a\.dataset\.wkName, a\.dataset\.wkId\]/));
test("U-05 '맞은 것으로 처리'는 선생님만", () => assert.match(src, /t\.id === 'accept' && user\?\.role === 'teacher'/));
test('U-06 로그아웃 때 학생 기록 캐시도 비움', () => assert.match(fn('function showLogin'), /attCache\.clear\(\)[\s\S]*stuStat/));
test('U-07 삭제된 문항은 재시험 남은 확인 수에서 빠짐', () => assert.match(src, /const rtLeft = rt => Clinic\.left\(rt, i =>/));
test('U-08 통과 기준 80% 초과 (구글 시트·독해와 같음)', () => { assert.match(src, /const PASS = 80;/); assert.doesNotMatch(src, />= PASS/); });
