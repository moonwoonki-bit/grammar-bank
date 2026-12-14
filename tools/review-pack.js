/* 외부 검수(Gemini 등)용 꾸러미 만들기: 파일 이름은 영어, 글은 .txt (압축 파일은 못 읽는 곳이 많음)
 *   node tools/review-pack.js 출력폴더 [화면캡처폴더]
 * 만드는 것
 *   review_00_request.txt    붙여 넣을 요청 문구
 *   review_01_report.txt     docs/검수-보고서.md
 *   review_02_checklist.txt  docs/검수-체크리스트.md (이미 처리한 것·보류 이유)
 *   review_03_code.txt       코드·규칙·도구·테스트 (파일마다 ===== 경로 ===== 머리말)
 *   review_04_questions.txt  data/questions.json
 *   review_05_docs.txt       분류표·개념 카드·설계 문서
 *   shot_01.png …            화면캡처폴더의 png (있으면)
 * 계정·비밀번호·학생 정보가 든 private/ 와 js/config.js 는 넣지 않습니다.
 */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), out = process.argv[2], shots = process.argv[3];
if (!out) { console.log('사용법: node tools/review-pack.js 출력폴더 [화면캡처폴더]'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const rd = p => fs.readFileSync(path.join(R, p), 'utf8');
const ls = (d, re) => fs.readdirSync(path.join(R, d)).filter(f => re.test(f)).sort().map(f => `${d}/${f}`);
const bundle = files => files.map(f => `\n\n==================== ${f} ====================\n${rd(f)}`).join('');
const code = ['index.html', 'css/style.css', ...ls('js', /\.js$/).filter(f => f !== 'js/config.js'), 'firestore.rules', 'firebase.json', '.github/workflows/test.yml',
  ...ls('tools', /\.js$/), ...ls('tools/sheets', /\.gs$/), ...ls('tests', /\.js$/), 'tests/baseline/narrow-includes.json'];
const docs = ['data/taxonomy.json', 'data/concepts.json', ...ls('docs', /\.md$/).filter(f => !/검수-(보고서|체크리스트)/.test(f))];
const n = require(path.join(R, 'data/questions.json')).length;
const w = (f, s) => fs.writeFileSync(path.join(out, f), s);
w('review_00_request.txt', `# 검수 요청 (이 문구를 채팅창에 붙여 넣으세요)

첨부한 파일들은 학원용 영어 문법 서술형 문제은행 사이트(정적 사이트 + Firebase)의 코드, 데이터, 설계, 화면 캡처입니다.

1. review_01_report.txt(보고서)를 먼저 읽고, "검수 요청 사항"을 항목별로 검수해 주세요.
2. review_02_checklist.txt는 지난 검수의 처리 결과입니다.
   - ✅(고침)인 항목은 연결된 테스트가 지키고 있으니 다시 지적하지 마세요. 고친 방식에 문제가 있을 때만 지적해 주세요.
   - ⏸(보류)·🕒(시범 뒤) 항목은 적힌 이유에 반박할 근거가 있을 때만 다시 다뤄 주세요.
   - 새 우려를 찾는 데 집중해 주세요.

규칙:
- 문제마다 [심각도 높음/중간/낮음] · 파일·위치 · 무엇이 문제인지 · 어떻게 고칠지 · 이 문제를 잡을 테스트 아이디어를 적어 주세요.
- 추측이면 "추측"이라고 표시하고, 코드에서 확인한 것만 단정해 주세요.
- 문항 품질은 review_04_questions.txt(${n}문항)에서 30문항 이상을 표본으로 보고 문항 id를 적어 주세요. 지난번에 본 g001~g636 말고 다른 범위를 우선 봐 주세요.
- 마지막에 "당장 고칠 것 5개"를 우선순위대로 정리해 주세요.

| 파일 | 내용 |
|---|---|
| review_01_report.txt | 검수 보고서 |
| review_02_checklist.txt | 지난 검수 처리 결과 (테스트 이름 포함) |
| review_03_code.txt | 전체 코드 (파일마다 ===== 경로 ===== 머리말) |
| review_04_questions.txt | 문항 데이터 (JSON) |
| review_05_docs.txt | 분류표, 개념 카드, 설계 문서 |
| shot_*.png | 화면 캡처 (테스트용 가짜 학생 데이터) |
`);
w('review_01_report.txt', rd('docs/검수-보고서.md'));
w('review_02_checklist.txt', rd('docs/검수-체크리스트.md'));
w('review_03_code.txt', bundle(code));
w('review_04_questions.txt', rd('data/questions.json'));
w('review_05_docs.txt', bundle(docs));
let k = 0;
if (shots) for (const f of fs.readdirSync(shots).filter(f => /\.png$/i.test(f)).sort()) fs.copyFileSync(path.join(shots, f), path.join(out, `shot_${String(++k).padStart(2, '0')}.png`));
console.log(`${out}에 만들었습니다: 글 6개${k ? ` · 화면 ${k}장` : ''}. 글 파일을 먼저 올리고 review_00_request.txt 문구를 붙여 넣으세요.`);
