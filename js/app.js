{
/* =========================================================
   문법 서술형 문제은행 — 화면 동작
   저장은 모두 Backend(js/backend.js)를 거칩니다: 로컬 모드 / Firebase 모드 공통
   구역: 공통 · 상태 · 문제 풀기 · 오답노트 · 시험(학생) · 성적표
        · 시험 출제 · 성적 · 학생 관리 · 문제 등록(선생님) · 화면 전환 · 로그인 · 시작
   ========================================================= */
const TYPES = { 'error-fix': '어법 수정', arrange: '배열 영작', condition: '조건 영작', transform: '문장 전환', blank: '빈칸 완성', 'ox-fix': 'O/X 고치기' };
// 난이도 5단계: 1 하(중3) · 2 중하(고1) · 3 중(고2) · 4 중상(고3) · 5 상(수능)
const LEVELS = { 1: '하', 2: '중하', 3: '중', 4: '중상', 5: '상' };
const LV_FOR = { 1: '중3', 2: '고1', 3: '고2', 4: '고3', 5: '수능' };
const LV = [1, 2, 3, 4, 5];
const STATUS = { correct: '정답', wrong: '오답', review: '확인 필요' };
const LONG = new Set(['arrange', 'condition', 'transform']);
const VIEWS = { student: ['bank', 'exam', 'notes'], teacher: ['classes', 'bank', 'assign', 'courses', 'results', 'students', 'admin'] };
// 유형 아이콘 (선 아이콘, 글자색을 따라감)
const svg = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  all: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
  'error-fix': svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>'),
  arrange: svg('<rect x="3" y="5" width="7" height="5" rx="1.5"/><rect x="14" y="14" width="7" height="5" rx="1.5"/><path d="M14 7.5h4a2 2 0 0 1 2 2V11M10 16.5H6a2 2 0 0 1-2-2V13"/>'),
  condition: svg('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 12l3 3 5-6"/>'),
  transform: svg('<path d="M4 9h13l-3-3M20 15H7l3 3"/>'),
  'ox-fix': svg('<circle cx="7.5" cy="12" r="3.5"/><path d="M14 8.5l6 7M20 8.5l-6 7"/>'),
  blank: svg('<path d="M4 16h5M15 16h5"/><rect x="10" y="12" width="4" height="6" rx="1" stroke-dasharray="2 2"/><path d="M4 8h16"/>')
};
const ALL_VIEWS = ['classes', 'bank', 'exam', 'notes', 'assign', 'courses', 'results', 'students', 'admin'];

/* ---------- 공통 ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rich = s => esc(s).replace(/&lt;(\/?)u&gt;/g, '<$1u>');   // 제시 문장은 밑줄 <u>만 허용
const plain = s => String(s ?? '').replace(/<[^>]+>/g, '');
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = v => (Array.isArray(v) ? v : []);
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const fmtDate = t => { try { return new Date(t).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sortKo = list => [...list].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));

// 브라우저 confirm()이 막힌 환경에서도 동작하는 확인 창
function ask(msg, okLabel = '확인') {
  return new Promise(resolve => {
    const dlg = $('#dialog');
    $('#dlgMsg').textContent = msg; $('#dlgOk').textContent = okLabel;
    dlg.hidden = false; $('#dlgOk').focus();
    const done = v => { dlg.hidden = true; $('#dlgOk').onclick = $('#dlgCancel').onclick = null; removeEventListener('keydown', key); resolve(v); };
    const key = e => { if (e.key === 'Escape') done(false); };
    $('#dlgOk').onclick = () => done(true); $('#dlgCancel').onclick = () => done(false);
    addEventListener('keydown', key);
  });
}
let toastTimer = null;
function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 3000);
}
// 버튼을 누른 동안 중복 클릭을 막고, 실패하면 알림
async function busy(btn, fn) {
  if (btn?.disabled) return;
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '처리 중…'; }
  try { return await fn(); }
  catch (e) { console.error(e); toast(e.message || '문제가 생겼습니다. 다시 시도해 주세요.', true); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}

/* ---------- 수능 D-day: 설정 날짜가 지났으면 다음 해 11월 셋째 목요일 ---------- */
function suneungDay(now = new Date()) {
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const third = y => { const d = new Date(y, 10, 1); d.setDate(1 + ((4 - d.getDay() + 7) % 7) + 14); return d; };
  const cfg = String(window.GQ_CONFIG?.suneungDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let day = cfg ? new Date(+cfg[1], +cfg[2] - 1, +cfg[3]) : null;
  if (!day || day < today0) { day = third(today0.getFullYear()); if (day < today0) day = third(today0.getFullYear() + 1); }
  return { label: `${day.getFullYear() + 1} 수능`, days: Math.round((day - today0) / 86400000) };
}
function renderDday() {
  const { label, days } = suneungDay();
  $('#dday').innerHTML = `${label} <b>${days ? `D-${days}` : 'D-DAY'}</b>`;
}

/* ---------- 데이터 검사: 잘못된 항목은 건너뛰고 콘솔에 이유를 남김 ---------- */
function problem(q) {
  if (!q || typeof q !== 'object') return '객체가 아님';
  if (typeof q.id !== 'string' || !q.id.trim()) return 'id 없음';
  if (!TYPES[q.type]) return `알 수 없는 type: ${q.type}`;
  if (typeof q.prompt !== 'string' || !q.prompt.trim()) return 'prompt 없음';
  if (typeof q.topic !== 'string' || !q.topic.trim()) return 'topic 없음';
  if (!Array.isArray(q.fields) || !q.fields.length) return 'fields 없음';
  for (const f of q.fields) {
    if (!Array.isArray(f.answers) || !f.answers.length || f.answers.some(a => typeof a !== 'string')) return '정답(answers) 없음';
    if (f.checks && !Array.isArray(f.checks)) return 'checks 형식 오류';
  }
  if (q.words && !Array.isArray(q.words)) return 'words 형식 오류';
  return '';
}
function sanitize(list, source) {
  const seen = new Set(), out = [];
  for (const q of arr(list)) {
    const err = problem(q) || (seen.has(q.id) ? '중복 id' : '');
    if (err) { console.warn(`[문제은행] ${source} 문제 건너뜀 (${q?.id ?? '?'}): ${err}`); continue; }
    seen.add(q.id);
    out.push({ ...q, level: LV.includes(+q.level) ? +q.level : 3, points: +q.points > 0 ? +q.points : 1 });
  }
  return out;
}
function sanitizeTests(list, source) {
  const seen = new Set(), out = [];
  for (const t of arr(list)) {
    const ok = t && typeof t.id === 'string' && t.id && !seen.has(t.id) && Array.isArray(t.questions) && t.questions.length;
    if (!ok) { console.warn(`[문제은행] ${source} 시험 건너뜀 (${t?.id ?? '?'})`); continue; }
    seen.add(t.id);
    out.push({ id: t.id, title: String(t.title || '문법 서술형 평가'), classes: arr(t.classes).map(String), questions: t.questions.map(String), created: String(t.created || ''), shared: t.shared !== false });
  }
  return out;
}

/* ---------- 상태 ---------- */
let base = [], tests = [], people = [];   // people: 선생님이 보는 계정 목록
let user = null;
let courses = [], courseErr = '', hw = null, dbNotices = [], rulesOld = false;   // 강좌 커리큘럼, 지금 푸는 과제 회차
let studyLog = {};   // 날짜별 푼 문제 수 { 'YYYY-MM-DD': n } — attempts._log로 함께 저장
let resetAt = 0;
let custom = [], attempts = {}, cart = [], results = {}, drafts = {}, selfTest = null;
let typeFilter = '', loadError = false;
let currentId = null, built = [], similarFrom = null;
let exam = null;                          // 응시 중인 시험 { test, answers, built }
let resRows = [], newAccounts = [];

const isTeacher = () => user?.role === 'teacher';
// 교재 문법 서술형(회원 전용, 독해 은행에 kind:'grammar'로 저장)은 선생님 화면의 문제 찾기·자동 출제에도 나옴
const all = () => [...base, ...custom.filter(c => !base.some(b => b.id === c.id)), ...(isTeacher() ? memberG : [])];
const byId = id => rItems.get(id) || all().find(q => q.id === id);
const testById = id => tests.find(t => t.id === id);
// 대상인지: 학년 분반(class) 또는 반 그룹(groups: 문법·수특·기출 등 여러 반) 중 하나라도 들어 있으면
const inList = (u, list) => list.includes('전체') || list.includes(u.class) || arr(u.groups).some(g => list.includes(g)) || (!!u.school && list.includes('학교:' + u.school));
const myTests = () => tests.filter(t => inList(user, t.classes));
const testQs = t => t.questions.map(byId).filter(Boolean);
const PASS = 80;   // 통과 기준: 정답률 80% 초과 (80% 이하는 오답 클리닉 · 구글 시트 리포트·독해와 같은 기준)
const LEFT = '퇴원';   // 그만둔 학생: 분반을 '퇴원'으로 바꿔 두면 목록·배정·미응시에서 빠짐 (아이디는 남겨 두어 다시 쓰지 않음)
const allStudents = () => people.filter(u => u.role === 'student');
const students = () => allStudents().filter(u => u.class !== LEFT);
const classList = () => sortKo([...new Set(students().flatMap(u => [u.class, ...arr(u.groups)]).filter(Boolean))]);
const gradeList = () => sortKo([...new Set(students().map(u => u.class).filter(Boolean))]);
const schoolList = () => sortKo([...new Set(students().map(u => u.school).filter(Boolean))]);
const groupList = () => sortKo([...new Set(students().flatMap(u => arr(u.groups)).filter(Boolean))]);
const uidOf = u => u.uid || u.id;

/* ---------- 독해: 지문·문항은 회원 전용 서버 칸에서만 받음 (선생님은 은행 전체, 학생은 배정된 시험 묶음) ---------- */
let rbank = { passages: [], questions: [] }, rbankErr = '';
const rItems = new Map(), rPassages = new Map(), packTried = new Set();
let memberG = [];
function addReading(passages, questions) {
  arr(passages).forEach(p => p && p.id && rPassages.set(p.id, p));
  arr(questions).forEach(q => q && q.id && rItems.set(q.id, Reading.toItem(q)));
  memberG = [...rItems.values()].filter(q => q.kind === 'grammar');
}
function clearReading() { rItems.clear(); rPassages.clear(); packTried.clear(); memberG = []; rbank = { passages: [], questions: [] }; rbankErr = ''; }
const isR = id => /^r\d+$/.test(String(id));
const passageOf = q => (q && q.passage ? rPassages.get(q.passage) : null);
const typeName = q => TYPES[q.type] || q.rtype || q.type;
const ptext = t => rich(t).replace(/\n+/g, '<br>');
async function loadPacks() {
  if (!Backend.getPack || !user || isTeacher()) return;
  const ids = [...new Set([...myTests().filter(t => t.questions.some(isR)).map(t => t.id), ...retests().map(r => r.from)])]
    .filter(id => testById(id) && !packTried.has(id));
  await Promise.all(ids.map(async id => {
    packTried.add(id);
    try { const p = await Backend.getPack(id); if (p) addReading(p.passages, p.questions); }
    catch (e) { packTried.delete(id); console.warn('[문제은행] 독해 지문 불러오기 실패', id, e); }
  }));
}

async function loadUserData() {
  const d = await Backend.loadMine();
  attempts = obj(d.attempts);
  studyLog = obj(attempts._log); delete attempts._log;
  resetAt = Number(attempts._reset) || 0; delete attempts._reset;
  if (!Object.keys(studyLog).length) Object.values(attempts).forEach(a => { if (a && a.at) { const k = dayKey(a.at); studyLog[k] = (studyLog[k] || 0) + 1; } });
  custom = sanitize(d.custom, '내 문제').map(q => ({ ...q, custom: true }));
  cart = arr(d.cart).map(String);
  drafts = obj(d.drafts);
  selfTest = d.selfTest && Array.isArray(d.selfTest.questions) ? d.selfTest : null;
  results = Object.fromEntries(arr(d.results).filter(r => r && r.testId).map(r => [r.testId, r]));
  tests = sanitizeTests(await Backend.listTests(), '시험');
  people = isTeacher() ? await Backend.listUsers() : [];
  courseErr = ''; rulesOld = false;
  clearReading();
  if (isTeacher() && Backend.listReading) {
    try { rbank = await Backend.listReading(); addReading(rbank.passages, rbank.questions); }
    catch (e) { rbankErr = e.message || String(e); if (e.code === 'denied') rulesOld = true; }
  } else await loadPacks();
  try { courses = (await Backend.listCourses()).filter(c => Array.isArray(c.sessions)); }
  catch (e) { courses = []; courseErr = e.message || String(e); rulesOld = e.code === 'denied'; }
  try { dbNotices = await Backend.listNotices(); } catch (e) { dbNotices = []; if (e.code === 'denied') rulesOld = true; }
}
const myCourses = () => courses.filter(c => inList(user, c.classes));
const saveAttempts = () => Backend.saveMine('attempts', { ...attempts, _log: studyLog, ...(resetAt ? { _reset: resetAt } : {}) });
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const saveCart = () => Backend.saveMine('cart', cart);
const saveCustom = () => Backend.saveMine('custom', custom);
const saveDrafts = () => Backend.saveMine('drafts', drafts);
const saveSelfTest = () => Backend.saveMine('selfTest', selfTest);

// 저장된 답으로 다시 채점: 점수는 항상 답안에서 계산 (저장된 점수를 고쳐도 소용없음)
function regrade(res) {
  const qs = arr(res.questionIds).map(byId);
  const items = qs.map((q, i) => {
    if (!q) return res.items?.[i] || { id: res.questionIds[i], status: 'wrong', score: 0, max: 0 };
    const r = Grader.gradeQuestion(q, arr(arr(res.answers)[i]));
    return { id: q.id, status: r.status, score: r.score, max: r.max };
  });
  return { ...res, items, score: Math.round(items.reduce((s, i) => s + i.score, 0) * 10) / 10, max: items.reduce((s, i) => s + i.max, 0) };
}

/* ---------- 공통 조각 ---------- */
const lvDots = n => `<span class="lv" title="난이도 ${LEVELS[n]} (${LV_FOR[n]})">${LV.map(i => `<i class="${i <= n ? 'f' : ''}"></i>`).join('')}</span>`;
const statusMark = id => { const a = attempts[id]; return a && STATUS[a.status] ? `<span class="st ${a.status}">${STATUS[a.status]}</span>` : ''; };

function itemHTML(q, opts = {}) {
  const inCart = cart.includes(q.id);
  return `<li class="item${q.id === currentId && !opts.noSel ? ' on' : ''}" data-id="${esc(q.id)}" tabindex="0">
    <div class="tags"><span class="tag t">${esc(typeName(q))}</span><span class="tag">${esc(q.topic)}</span>${lvDots(q.level)}${q.custom ? '<span class="tag">내 문제</span>' : ''}${typeof q.source === 'string' && q.source ? `<span class="tag">${esc(q.source)}</span>` : ''}${statusMark(q.id)}</div>
    <div class="side">${opts.side ?? `<button type="button" class="btn line cart" data-id="${esc(q.id)}" aria-pressed="${inCart}">${inCart ? '담김' : '담기'}</button>`}</div>
    <div class="txt">${esc(plain(q.sentence || q.korean || q.prompt).split('\n')[0])}</div>
  </li>`;
}

// 제시 문장·우리말·조건·주어진 말 (풀이, 시험, 성적표에서 같이 씀)
function qBody(q) {
  return `${q.sentence ? `<div class="box">${rich(q.sentence)}</div>` : ''}
    ${q.korean ? `<div class="box kr">${esc(q.korean)}</div>` : ''}
    ${q.conditions?.length ? `<ol class="conds">${q.conditions.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    ${q.start ? `<p class="muted" style="margin:0">주어진 말 <b>${esc(q.start)}</b>(으)로 시작</p>` : ''}`;
}
const chipsHTML = (q, seed, attrs = '') => `<div class="chips" ${attrs}>${Grader.shuffleOrder(q.words, q.fields[0].answers, seed)
  .map(i => `<button type="button" class="chip" data-i="${i}">${esc(q.words[i])}</button>`).join('')}</div>`;
const inputHTML = (q, f, id, value = '') => {
  const wc = (f.checks || []).some(c => c.type === 'words');
  const long = LONG.has(q.type) || (q.kind === 'reading' && !String(q.type).includes('빈칸'));
  const input = long
    ? `<textarea id="${id}" rows="${q.manual ? 3 : 2}" spellcheck="false" autocapitalize="sentences" placeholder="${q.manual ? '우리말로 쓰세요' : '영어로 답을 쓰세요'}">${esc(value)}</textarea>`
    : `<input id="${id}" value="${esc(value)}" spellcheck="false" autocapitalize="none" placeholder="답 입력">`;
  if (q.type === 'ox-fix') return `<label class="ox">${esc(f.label || '답')}<span class="oxrow"><input id="${id}" value="${esc(value)}" spellcheck="false" autocapitalize="none" placeholder="O 또는 고친 말"><button type="button" class="oxbtn" data-ox="${id}" title="옳음(O)">O</button></span></label>`;
  return `<label>${esc(f.label || '답')}${input}${wc ? `<span class="wc" data-wc="${id}">0단어</span>` : ''}</label>`;
};
function updateWordCounts(rootEl = document) {
  rootEl.querySelectorAll('[data-wc]').forEach(s => { s.textContent = `${Grader.countWords(document.getElementById(s.dataset.wc)?.value)}단어`; });
}

/* 비슷한 문제: 같은 문법 항목 중 아직 못 맞힌 문제 우선, 없으면 같은 유형 */
function similarTo(q) {
  const pool = all().filter(x => x.id !== q.id);
  const rank = x => (!attempts[x.id] ? 0 : attempts[x.id].status !== 'correct' ? 1 : 2);
  const pick = list => {
    if (!list.length) return null;
    const best = Math.min(...list.map(rank)), c = list.filter(x => rank(x) === best);
    return c[Math.floor(Math.random() * c.length)];
  };
  return pick(pool.filter(x => x.topic === q.topic)) || pick(pool.filter(x => x.type === q.type));
}

/* 재시험(오답 클리닉): 첫 시험 정답률 RETEST_CUT% 이하면 틀린 문제 해설을 확인한 뒤 같은 문법의 다른 문제로 다시 시험.
   재시험에서 또 틀린 문제가 있으면 다 맞힐 때까지 다음 차수가 계속 만들어짐(횟수 제한 없음).
   같은 문법에 새 문제가 없으면 해설을 본 뒤 틀린 그 문제를 다시 냄.
   (기록은 drafts._retests에 함께 저장 — 서버 규칙 변경 없이) */
const { RETEST_CUT, CONCEPT_ROUND } = Clinic;   // 80% 이하면 클리닉, 3차부터 경고 + 개념 복습
// 남은 확인 수: 해설 안 본 틀린 문제 + 안 읽은 개념 카드 (삭제된 문항은 세지 않음 → 재시험이 영원히 잠기지 않게)
const rtLeft = rt => Clinic.left(rt, i => { const r = results[rt.from]; return !r || !!byId(r.questionIds?.[i]); });
const retests = () => (Array.isArray(drafts._retests) ? drafts._retests : (drafts._retests = []));
const retestFor = resId => retests().find(r => r.from === resId);
// 클리닉 만들기는 js/clinic.js (node --test로 검사). 여기서는 화면 상태를 넘겨 줌
const makeRetest = (res, prev) => Clinic.make(res, prev, { byId, pool: all(), readingItems: [...rItems.values()], attempts, today: today() });

function recordAttempt(q, r) {
  attempts[q.id] = { status: r.status, score: r.score, max: r.max, at: Date.now(), tries: (attempts[q.id]?.tries || 0) + 1 };
  const k = dayKey(Date.now()); studyLog[k] = (studyLog[k] || 0) + 1;
  const keep = dayKey(Date.now() - 180 * 864e5);
  Object.keys(studyLog).forEach(d => { if (d < keep || !(studyLog[d] > 0)) delete studyLog[d]; });
}

/* =========================================================
   문제 풀기
   ========================================================= */
function fillFilters() {
  const qs = all();
  $('#typeTabs').innerHTML = [['', '전체'], ...Object.entries(TYPES)].map(([k, v]) =>
    `<button type="button" class="tab" role="tab" data-type="${k}" aria-selected="${k === typeFilter}"><span class="ico">${ICONS[k || 'all']}</span><span class="tab-txt">${v}<small>${k ? qs.filter(q => q.type === k).length : qs.length}문항</small></span></button>`).join('');
  const topics = sortKo([...new Set(qs.map(q => q.topic))]);
  const cur = $('#fTopic').value;
  $('#fTopic').innerHTML = '<option value="">문법 항목 전체</option>' + topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
  $('#fTopic').value = topics.includes(cur) ? cur : '';
  $('#topicList').innerHTML = topics.map(t => `<option value="${esc(t)}">`).join('');
}

let wrongOnly = false;   // 문제 찾기 '다시 풀기' 줄
function filtered() {
  if (hw) return hw.q.map(byId).filter(Boolean);
  const q = $('#q').value.trim().toLowerCase(), tp = $('#fTopic').value, lv = $('#fLevel').value;
  return all().filter(x => (!wrongOnly || (attempts[x.id] && attempts[x.id].status !== 'correct')) &&
    (!typeFilter || x.type === typeFilter) && (!tp || x.topic === tp) && (!lv || String(x.level) === lv) &&
    (!q || [x.topic, x.prompt, plain(x.sentence), x.korean, TYPES[x.type]].join(' ').toLowerCase().includes(q)));
}

// 목록은 한 페이지에 PAGE개씩 (문항이 수백 개라 한 번에 그리면 느리고 찾기 어려움)
const PAGE = 20;
let listPage = 0, listKey = '';
// 문제 찾기: 난이도 5단계·다시 풀기 줄을 고르면 그 줄의 문법 항목을 이름표(문항 수)로 펼침
function renderFinder() {
  const lv = $('#fLevel').value, tp = $('#fTopic').value;
  const wrong = isTeacher() ? 0 : Object.keys(attempts).filter(id => byId(id) && attempts[id].status !== 'correct').length;
  const rows = [['', '전체'], ...LV.map(l => [String(l), LEVELS[l]]), ...(isTeacher() ? [] : [['w', `다시 풀기${wrong ? ` ${wrong}` : ''}`]])];
  const cur = wrongOnly ? 'w' : lv;
  $('#lvTabs').innerHTML = rows.map(([k, v]) => `<button type="button" role="tab" data-lv="${k}" aria-selected="${k === cur}">${v}</button>`).join('');
  const base = all().filter(x => (!typeFilter || x.type === typeFilter) && (!lv || String(x.level) === lv) && (!wrongOnly || (attempts[x.id] && attempts[x.id].status !== 'correct')));
  const n = {}; base.forEach(x => { n[x.topic] = (n[x.topic] || 0) + 1; });
  const tps = [...topicOrder.filter(t => n[t]), ...Object.keys(n).filter(t => !topicOrder.includes(t))];
  $('#topicPills').innerHTML = tps.length ? `<button type="button" class="pill-t${tp ? '' : ' on'}" data-tp="">전체 <small>${base.length}</small></button>` + tps.map(t => `<button type="button" class="pill-t${t === tp ? ' on' : ''}" data-tp="${esc(t)}">${esc(t)} <small>${n[t]}</small></button>`).join('')
    : `<span class="muted">${wrongOnly ? '다시 풀 문제가 없어요.' : '조건에 맞는 문제가 없어요.'}</span>`;
}
$('#finder').addEventListener('click', e => {
  const l = e.target.closest('[data-lv]'), p = e.target.closest('[data-tp]');
  if (l) { wrongOnly = l.dataset.lv === 'w'; $('#fLevel').value = wrongOnly ? '' : l.dataset.lv; listPage = 0; renderList(); }
  if (p) { $('#fTopic').value = p.dataset.tp; listPage = 0; renderList(); }
});

function renderList() {
  renderFinder();
  const list = filtered();
  $('#resultCount').textContent = `${list.length}문항`;
  $('#listHint').textContent = isTeacher() ? '담기를 눌러 시험지를 만드세요' : '담은 문제로 시험을 볼 수 있어요';
  const key = `${list.length}:${list[0]?.id}:${list[list.length - 1]?.id}`;
  if (key !== listKey) { listKey = key; listPage = 0; }
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  listPage = Math.min(Math.max(0, listPage), pages - 1);
  const from = listPage * PAGE;
  $('#list').innerHTML = list.length ? list.slice(from, from + PAGE).map(q => itemHTML(q)).join('') : '<li class="empty">조건에 맞는 문제가 없습니다.</li>';
  $('#list').start = from + 1;
  // 페이지 번호: 처음·끝과 현재 주변만, 나머지는 …
  const nums = [...new Set([0, pages - 1, listPage - 2, listPage - 1, listPage, listPage + 1, listPage + 2])].filter(n => n >= 0 && n < pages).sort((x, y) => x - y);
  let html = `<button type="button" data-page="${listPage - 1}" ${listPage ? '' : 'disabled'} aria-label="이전 페이지">‹</button>`, prev = -1;
  for (const n of nums) { if (n - prev > 1) html += '<span class="gap">…</span>'; html += `<button type="button" data-page="${n}" ${n === listPage ? 'aria-current="page" class="on"' : ''}>${n + 1}</button>`; prev = n; }
  html += `<button type="button" data-page="${listPage + 1}" ${listPage < pages - 1 ? '' : 'disabled'} aria-label="다음 페이지">›</button>`;
  $('#pager').innerHTML = pages > 1 ? html : '';
  renderHwBar();
  if (!currentId || !byId(currentId)) select(list[0]?.id, false);
}

function renderHero() {
  let stats;
  if (isTeacher()) {
    stats = [['전체 문항', all().length], ['문법 항목', new Set(all().map(q => q.topic)).size], ['배정한 시험', tests.length], ['학생 수', students().length]];
  } else {
    const done = Object.keys(attempts).filter(byId);
    const right = done.filter(id => attempts[id].status === 'correct').length;
    stats = [['전체 문항', all().length], ['문법 항목', new Set(all().map(q => q.topic)).size], ['내가 푼 문제', done.length], ['내 정답률', done.length ? pct(right, done.length) + '%' : '-']];
  }
  $('#heroStats').innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  // 시간대 인사 + 지금 할 일 한 줄 + 바로가기
  const greet = greetText().replace(/\.$/, '');
  const cta = [];
  let title, lead;
  if (isTeacher()) {
    $('#heroHello').textContent = `${/선생님$/.test(user.name) ? user.name : `${user.name} 선생님`}, ${greet}`;
    const n = cart.filter(byId).length;
    title = n ? `담은 <b>${n}문항</b>으로<br>시험을 만들 수 있어요` : '오늘 수업 준비,<br><b>여기서 한 번에</b>';
    lead = `배정한 시험 ${tests.length}개 · 학생 ${students().length}명. 문제를 담아 분반에 배정하고, 성적은 자동으로 모입니다.`;
    cta.push(['#assign', n ? `담은 ${n}문항으로 시험 출제` : '시험 출제하기', true], ['#courses', '강좌 관리'], ['#results', '성적 보기']);
  } else {
    $('#heroHello').textContent = `${user.class ? `${user.class} ` : ''}${user.name}님, ${greet}`;
    const todo = myTests().filter(t => !results[t.id] && testQs(t).length).length;
    const wrong = Object.keys(attempts).filter(id => byId(id) && attempts[id].status !== 'correct').length;
    const done = Object.keys(attempts).filter(byId).length;
    const hwLeft = myCourses().map(c => Curriculum.progress(c, attempts)).flatMap(p => [p.today, ...p.overdue]).filter(s => s && s.done < s.n);
    if (hwLeft.length) { const left = hwLeft.reduce((a, s) => a + s.n - s.done, 0); title = `오늘 과제 <b>${left}문항</b> 남았어요`; }
    else if (todo) { title = `배정된 시험이 <b>${todo}개</b> 기다리고 있어요`; }
    else if (wrong) { title = `오답 <b>${wrong}개</b>, 오늘 다시 풀어 볼까요?`; }
    else if (!done) { title = '첫 문제부터 <b>바로 채점</b>받아 보세요'; }
    else { title = '오늘도 <b>한 문제씩</b>'; }
    const right = Object.keys(attempts).filter(id => byId(id) && attempts[id].status === 'correct').length;
    lead = `내가 푼 문제 ${done} · 정답률 ${done ? pct(right, done) + '%' : '-'} · 오답 ${wrong} · 전체 ${all().length}문항`;
    if (hwLeft.length) { const s0 = hwLeft[0], c0 = myCourses().find(c => c.sessions.some(x => x === s0 || (x.no === s0.no && x.date === s0.date))); if (c0) cta.push([`hw:${c0.id}:${s0.no}`, `${s0.no}회차 과제 풀기 (${s0.done}/${s0.n})`, true]); }
    if (todo) cta.push(['#exam', `배정된 시험 ${todo}개 응시하기`, !hwLeft.length]);
    if (wrong) cta.push(['#notes', `오답 ${wrong}개 다시 풀기`, !todo]);
  }
  const ex = isTeacher() ? null : examDays().filter(x => inList(user, x.classes) && dDay(x.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  $('#heroExam').hidden = !ex;
  if (ex) $('#heroExam').innerHTML = `<span>학교 시험</span> ${esc(ex.title)} <b>${dDay(ex.date) ? `D-${dDay(ex.date)}` : 'D-DAY'}</b> <small>${md(ex.date)}</small>`;
  if (!isTeacher()) { $('#sideExam').textContent = myTests().filter(t => !results[t.id] && testQs(t).length).length || ''; $('#sideNote').textContent = Object.keys(attempts).filter(id => byId(id) && attempts[id].status !== 'correct').length || ''; }
  $('#heroTitle').innerHTML = title;
  $('#heroLead').textContent = lead;
  $('#heroStats').hidden = !isTeacher();
  renderBoard();
  if (!isTeacher()) { renderGrowth(); renderToday(); }
  $('#heroCta').innerHTML = cta.map(([href, label, main]) => href.startsWith('hw:')
    ? `<button type="button" class="btn ${main ? 'white' : 'ghost'}" data-hw="${esc(href.slice(3))}">${esc(label)} →</button>`
    : `<a class="btn ${main ? 'white' : 'ghost'}" href="${href}">${esc(label)} →</a>`).join('');
}

// 시간대 인사 (로그인 화면·첫 화면 공통)
function greetText(h = new Date().getHours()) {
  return h >= 5 && h < 11 ? '좋은 아침이에요.' : h >= 11 && h < 18 ? '오늘도 반가워요.' : h >= 18 && h < 22 ? '좋은 저녁이에요.' : '늦은 시간까지 수고 많아요.';
}
// 로그인 화면 왼쪽: 인사는 접속 시각, 응원 한 줄은 날짜마다 돌아감
// 오늘의 한마디: 요일 인사 + (학습 효과·응원을 섞어) 날짜마다 한 줄, 같은 날엔 같은 문구
const DAY_HELLO = ['다음 주 범위, 미리 한 번.', '한 주의 첫 문장, 오늘 시작해요.', '어제 푼 문제, 오늘 한 번 더.', '한 주의 가운데, 절반은 왔어요.', '조금만 더 하면 주말이에요.', '이번 주 오답, 주말 전에 정리해요.', '주말엔 틀린 문제만 다시.'];
const DAY_LINES = ['직접 써 본 문장은 눈으로 읽은 문장보다 오래 남아요.', '오늘 다섯 문항이면 충분해요.', '틀린 직후 바로 고치면 같은 실수가 줄어요.', '한 번 틀린 문장은 다음에 맞히면 돼요.',
  '며칠 뒤 다시 풀면 기억이 더 단단해져요.', '시험장에서 손이 먼저 기억하도록.', '짧게 자주 푸는 게 몰아서 푸는 것보다 오래가요.', '쓰는 만큼 문장이 늘어요.', '어제보다 한 문장 더.'];
function renderLoginBrand() {
  const d = new Date(), day = Math.floor((d - d.getTimezoneOffset() * 60000) / 864e5);
  $('#loginHello').textContent = greetText(d.getHours());
  $('#ltDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
  $('#ltDay').textContent = DAY_HELLO[d.getDay()];
  $('#ltLine').textContent = DAY_LINES[day % DAY_LINES.length];
}
renderLoginBrand();
// 이어서 풀기: 마지막으로 푼 문제와 같은 문법 항목에서 아직 안 푼(또는 틀린) 다음 문제, 없으면 은행 순서대로
function continueId() {
  const qs = all(), last = Object.entries(attempts).filter(([id]) => byId(id)).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
  const open = q => !attempts[q.id] || attempts[q.id].status !== 'correct';
  if (last) {
    const lq = byId(last[0]), i = qs.findIndex(q => q.id === lq.id);
    const same = [...qs.slice(i + 1), ...qs.slice(0, i)].find(q => q.topic === lq.topic && open(q) && !attempts[q.id]);
    if (same) return same.id;
  }
  return (qs.find(q => !attempts[q.id]) || qs.find(open))?.id || null;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-ox]'); if (!b) return; e.preventDefault(); const i = document.getElementById(b.dataset.ox); if (!i) return; i.value = i.value === 'O' ? '' : 'O'; i.dispatchEvent(new Event('input', { bubbles: true })); });
document.addEventListener('click', e => { if (e.target.closest('#continueBtn, #sideContinue')) { const id = continueId(); if (id) goSolve(id); } });
document.addEventListener('click', e => { const j = e.target.closest('[data-jump]'); if (j) { e.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });

/* ===== 강좌 과제 (학생) ===== */
const md = d => { const x = Curriculum.parse(d); return `${x.getMonth() + 1}/${x.getDate()}(${'일월화수목금토'[x.getDay()]})`; };
function renderToday() {
  const box = $('#hwToday'), cs = myCourses();
  const todo = myTests().filter(t => !results[t.id] && testQs(t).length);
  $('#todayCard').hidden = false;
  $('#todayAct').innerHTML = `${todo.length ? `<a class="btn line sm" href="#exam">시험 ${todo.length}개 응시</a>` : ''}${continueId() ? '<button type="button" class="btn sm" id="continueBtn">이어서 풀기 →</button>' : ''}`;
  $('#todayNone').hidden = !!cs.length;
  $('#todayNone').textContent = todo.length ? `강좌 과제는 없고, 배정된 시험이 ${todo.length}개 있어요.` : '오늘 정해진 과제는 없어요. 이어서 풀기로 한 문제씩 쌓아 보세요.';
  box.hidden = !cs.length;
  if (!cs.length) { box.innerHTML = ''; return; }
  box.innerHTML = cs.map(c => {
    const p = Curriculum.progress(c, attempts);
    const t = p.today, od = p.overdue.filter(s => !t || s.no !== t.no);
    const todayRow = t
      ? `<div class="hw-row"><div><b>오늘 ${t.no}회차</b> <span class="muted">${t.done} / ${t.n}문항</span></div>${t.done >= t.n ? '<span class="hw-done">완료 ✓</span>' : `<button type="button" class="btn sm" data-hw="${esc(c.id)}:${t.no}">${t.done ? '이어 풀기' : '과제 풀기'}</button>`}</div>
         <div class="hw-bar-in"><i style="width:${pct(t.done, t.n)}%"></i></div>`
      : `<div class="hw-row"><div class="muted">오늘은 과제가 없어요${p.next ? ` · 다음 ${md(p.next.date)} ${p.next.no}회차` : ' · 강좌가 끝났어요'}</div></div>`;
    const late = od.length ? `<div class="hw-late">밀린 과제 ${od.map(s => `<button type="button" class="chip-btn" data-hw="${esc(c.id)}:${s.no}">${s.no}회차 ${s.done}/${s.n}</button>`).join('')}</div>` : '';
    return `<div class="hw-course"><div class="hw-name"><span class="b-tag">강좌</span> ${esc(c.name)}</div>${todayRow}${late}
      <div class="hw-total"><span>강좌 진도 <b>${pct(p.done, p.total)}%</b></span><span class="muted">${p.done} / ${p.total}문항 · ${p.sessions.length}회 중 ${p.finished}회 완료</span></div>
      <div class="hw-bar-in total"><i style="width:${pct(p.done, p.total)}%"></i></div></div>`;
  }).join('');
}
function startHw(cid, no) {
  const c = courses.find(x => x.id === cid), s = c?.sessions.find(x => x.no === Number(no));
  if (!s) return;
  hw = { cid, no: s.no, name: c.name, date: s.date, q: s.q.filter(byId) };
  typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = ''; wrongOnly = false;
  const from = Curriculum.parse(s.date).getTime();
  const first = hw.q.find(id => !(attempts[id] && attempts[id].at >= from)) || hw.q[0];
  if (location.hash !== '#bank') history.replaceState(null, '', '#bank');
  currentId = first; route(); select(first, false);
  requestAnimationFrame(() => $('#hwBar').scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
function renderHwBar() {
  const bar = $('#hwBar');
  document.body.classList.toggle('hw-on', !!hw);
  bar.hidden = !hw;
  if (!hw) return;
  const done = Curriculum.sessionDone({ date: hw.date, q: hw.q }, attempts);
  bar.innerHTML = `<div><span class="b-tag">과제</span> <b>${esc(hw.name)} · ${hw.no}회차</b> <span class="muted">${md(hw.date)}</span></div>
    <div class="hw-bar-in"><i style="width:${pct(done, hw.q.length)}%"></i></div>
    <div class="hw-meta"><b>${done} / ${hw.q.length}</b>${done >= hw.q.length ? ' 완료! 🎉' : '문항'}<button type="button" class="btn line sm" id="hwExit">전체 문제로</button></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hw]'); if (!b) return;
  const [cid, no] = b.dataset.hw.split(':'); startHw(cid, no);
});
document.addEventListener('click', e => { if (e.target.id === 'hwExit') { hw = null; renderList(); renderHero(); } });

/* ===== 강좌 관리 (선생님) ===== */
const nextMonday = () => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return Curriculum.key(d); };
function courseOpts() {
  const vals = name => [...document.querySelectorAll(`#courseForm input[name=${name}]:checked`)].map(x => x.value);
  return { start: $('#cStart').value, weeks: Number($('#cWeeks').value), per: Number($('#cPer').value),
    days: vals('cday').map(Number), levels: vals('clv').map(Number), types: vals('ctype'), topics: topicPick.slice(), order: topicOrder.slice() };
}
let topicPick = [];
function renderCourses() {
  $('#courseWarn').hidden = !courseErr;
  $('#courseWarn').textContent = courseErr ? `강좌를 불러오지 못했습니다: ${courseErr} — Firebase 보안 규칙을 새 버전으로 게시했는지 확인해 주세요 (README '보안 규칙').` : '';
  if (!$('#cStart').value) {
    $('#cStart').value = nextMonday();
    $('#cDays').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d => `<label class="check box-opt"><input type="checkbox" name="cday" value="${d}"${d === 1 || d === 4 ? ' checked' : ''}> ${'일월화수목금토'[d]}</label>`).join('');
    $('#cLevels').innerHTML = Object.entries(LEVELS).map(([k, v]) => `<label class="check box-opt"><input type="checkbox" name="clv" value="${k}" checked> ${v}</label>`).join('');
    $('#cTypes').innerHTML = Object.entries(TYPES).map(([k, v]) => `<label class="check box-opt"><input type="checkbox" name="ctype" value="${k}" checked> ${v}</label>`).join('');
  }
  const cls = classList();
  const keep = new Set([...document.querySelectorAll('#cClasses input:checked')].map(x => x.value));
  $('#cClasses').innerHTML = cls.length ? cls.map(c => `<label class="check box-opt"><input type="checkbox" name="ccls" value="${esc(c)}"${keep.has(c) ? ' checked' : ''}> ${esc(c)}</label>`).join('') : '<p class="muted">학생 관리에서 분반이 있는 학생을 먼저 추가하세요.</p>';
  const have = new Set(all().map(q => q.topic));
  const topics = [...topicOrder.filter(t => have.has(t)), ...[...have].filter(t => !topicOrder.includes(t))];
  $('#cTopics').innerHTML = topics.map(t => { const i = topicPick.indexOf(t); return `<label class="check box-opt"><input type="checkbox" name="ctopic" value="${esc(t)}"${i >= 0 ? ' checked' : ''}> ${i >= 0 ? `<b>${i + 1}</b> ` : ''}${esc(t)}</label>`; }).join('');
  coursePreview();
  renderCourseList();
}
function coursePreview() {
  const o = courseOpts();
  const p = Curriculum.plan(all(), o, 'preview');
  const ds = p.sessions;
  $('#cPreview').innerHTML = !ds.length ? '<span class="muted">요일을 하나 이상 고르세요.</span>'
    : `<b>총 ${ds.length}회 · ${p.need}문항</b> <span class="muted">${md(ds[0].date)} ~ ${md(ds[ds.length - 1].date)}</span>`
      + (o.per > p.pool ? `<p class="warn-txt">조건에 맞는 문제가 ${p.pool}문항뿐이라 회당 ${p.pool}문항으로 줄어듭니다.</p>` : '')
      + (p.repeats ? `<p class="warn-txt">조건에 맞는 문제은행 ${p.pool}문항 → ${p.repeats}문항은 앞 회차 문제가 다시 나옵니다. 문제은행을 늘린 뒤 '다시 구성'을 누르면 앞으로의 회차에 새 문제가 반영됩니다.</p>` : '<p class="ok-txt">겹치는 문제 없이 구성됩니다.</p>');
}
function renderCourseList() {
  const today = Curriculum.key(new Date());
  $('#courseList').innerHTML = courses.length ? courses.slice().sort((a, b) => String(b.created).localeCompare(String(a.created))).map(c => {
    const ss = c.sessions, cur = ss.filter(s => s.date <= today).length;
    return `<article class="card course" data-cid="${esc(c.id)}">
      <div class="course-head"><div><h2>${esc(c.name)}</h2><div class="tags">${c.classes.map(x => `<span class="tag t">${esc(x)}</span>`).join('')}<span class="tag">주 ${c.days.length}회 · 회당 ${c.per}문항 · ${c.weeks}주</span><span class="tag">${ss.length ? `${md(ss[0].date)} ~ ${md(ss[ss.length - 1].date)}` : ''}</span></div></div>
      <div class="actions"><button type="button" class="btn line sm" data-c-rebuild="${esc(c.id)}">다시 구성</button><button type="button" class="btn line sm" data-c-del="${esc(c.id)}">삭제</button></div></div>
      <p class="muted">${cur}/${ss.length}회차 진행 · 총 ${ss.reduce((a, s) => a + s.q.length, 0)}문항</p>
      <details class="c-detail" data-c-load="${esc(c.id)}"><summary>학생별 과제 현황 보기</summary><div class="c-stat">불러오는 중…</div></details>
    </article>`;
  }).join('') : '<div class="card empty">아직 만든 강좌가 없습니다. 왼쪽에서 첫 강좌를 만들어 보세요.</div>';
}
async function loadCourseStat(c, el) {
  const today = Curriculum.key(new Date());
  const who = students().filter(u => inList(u, c.classes));
  if (!who.length) { el.innerHTML = '<p class="muted">이 강좌 분반에 학생이 없습니다.</p>'; return; }
  let rows;
  try { rows = await Promise.all(who.map(async u => ({ u, p: Curriculum.progress(c, await Backend.attemptsOf(uidOf(u))) }))); }
  catch (e) { el.innerHTML = `<p class="fail">${esc(e.message)} — 보안 규칙을 새 버전으로 게시했는지 확인해 주세요.</p>`; return; }
  const open = c.sessions.filter(s => s.date <= today);
  rows.sort((a, b) => b.p.done - a.p.done);
  el.innerHTML = `<table class="tbl c-tbl"><thead><tr><th>학생</th><th>분반</th><th>오늘</th><th>밀린 회차</th><th>강좌 진도</th></tr></thead><tbody>${rows.map(({ u, p }) => `<tr>
    <td><b>${esc(u.name)}</b></td><td>${esc(u.class)}</td>
    <td>${p.today ? `${p.today.done}/${p.today.n}` : '-'}</td>
    <td class="${p.overdue.length ? 'fail' : ''}">${p.overdue.length ? p.overdue.map(s => s.no).join(', ') : '없음'}</td>
    <td><div class="mini-bar"><i style="width:${pct(p.done, p.total)}%"></i></div> ${pct(p.done, p.total)}%</td></tr>`).join('')}</tbody></table>
    <p class="muted">지금까지 열린 ${open.length}회차 기준. 과제일 이후에 푼 문제만 완료로 셉니다.</p>`;
}
$('#courseForm').addEventListener('input', e => {
  if (e.target.name === 'ctopic') {
    const t = e.target.value; topicPick = e.target.checked ? [...topicPick.filter(x => x !== t), t] : topicPick.filter(x => x !== t);
    renderCourses(); return;
  }
  coursePreview();
});
$('#courseForm').addEventListener('submit', async e => {
  e.preventDefault();
  const o = courseOpts(), name = $('#cName').value.trim();
  const classes = [...document.querySelectorAll('#cClasses input:checked')].map(x => x.value);
  const msg = $('#courseMsg');
  if (!classes.length) { msg.textContent = '분반을 하나 이상 고르세요.'; return; }
  if (!o.days.length) { msg.textContent = '요일을 하나 이상 고르세요.'; return; }
  const id = 'c' + Date.now().toString(36);
  const p = Curriculum.plan(all(), o, id);
  if (!p.sessions.length || !p.sessions[0].q.length) { msg.textContent = '조건에 맞는 문제가 없습니다. 난이도·유형을 넓혀 주세요.'; return; }
  const c = { id, name, classes, created: new Date().toISOString(), ...o, sessions: p.sessions };
  try { await Backend.saveCourse(c); } catch (err) { msg.textContent = `저장하지 못했습니다: ${err.message}`; return; }
  courses.push(c); courseErr = '';
  msg.textContent = `'${name}' ${p.sessions.length}회차 과제를 ${classes.join(', ')}에 배정했습니다.`;
  $('#cName').value = '';
  renderCourses();
});
$('#courseList').addEventListener('click', async e => {
  const del = e.target.closest('[data-c-del]'), rb = e.target.closest('[data-c-rebuild]');
  if (del) {
    const c = courses.find(x => x.id === del.dataset.cDel);
    if (!c || !(await ask(`'${c.name}' 강좌를 삭제할까요? 학생 화면의 과제도 사라집니다. 학생 풀이 기록은 남습니다.`, '삭제'))) return;
    try { await Backend.deleteCourse(c.id); } catch (err) { toast(`삭제하지 못했습니다: ${err.message}`); return; }
    courses = courses.filter(x => x.id !== c.id); renderCourses();
  }
  if (rb) {
    const c = courses.find(x => x.id === rb.dataset.cRebuild); if (!c) return;
    if (!(await ask(`'${c.name}'의 앞으로 남은 회차 과제를 지금 문제은행으로 다시 구성할까요? 이미 지난 회차는 그대로 둡니다.`, '다시 구성'))) return;
    const today = Curriculum.key(new Date());
    const p = Curriculum.plan(all(), c, c.id + ':' + Date.now());
    const sessions = c.sessions.map(s => s.date <= today ? s : (p.sessions.find(x => x.no === s.no) || s));
    const nc = { ...c, sessions };
    try { await Backend.saveCourse(nc); } catch (err) { toast(`저장하지 못했습니다: ${err.message}`); return; }
    courses = courses.map(x => x.id === c.id ? nc : x); renderCourses();
  }
});
$('#courseList').addEventListener('toggle', e => {
  const d = e.target.closest?.('details[data-c-load]'); if (!d || !d.open) return;
  const c = courses.find(x => x.id === d.dataset.cLoad); if (c) loadCourseStat(c, d.querySelector('.c-stat'));
}, true);

/* 내 학습 기록: 최근 14일, 하루 한 칸에 푼 문제만큼 블록이 쌓임 */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(el, to) {
  if (calm() || !to) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 900;
  const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderGrowth() {
  const days = [...Array(14)].map((_, i) => { const t = Date.now() - (13 - i) * 864e5; const d = new Date(t); return { k: dayKey(t), d, n: studyLog[dayKey(t)] || 0 }; });
  const totalAll = Object.values(studyLog).reduce((a, b) => a + b, 0);
  const week = days.slice(7).reduce((a, x) => a + x.n, 0);
  const best = Math.max(0, ...Object.values(studyLog));
  let streak = 0;
  for (let i = 13; i >= 0; i--) { if (days[i].n) streak++; else if (i === 13) continue; else break; }
  countUp($('#gTotal'), totalAll); countUp($('#gWeek'), week); countUp($('#gBest'), best);
  $('#gStreak').innerHTML = streak ? `<span class="fire" aria-hidden="true">🔥</span> ${streak}일 연속` : '오늘 첫 문제를 풀어 보세요';
  $('#gStreak').classList.toggle('on', !!streak);
  const W = '일월화수목금토';
  let blockNo = 0;
  $('#gChart').innerHTML = days.map((x, col) => {
    const shown = Math.min(x.n, 10), more = x.n - shown;
    const blocks = [...Array(shown)].map((_, i) => `<i style="--d:${col * 45 + i * 35 + (blockNo++ * 0)}ms"></i>`).join('');
    return `<div class="g-col${col === 13 ? ' today' : ''}" title="${x.d.getMonth() + 1}/${x.d.getDate()} · ${x.n}문제"><span class="g-n">${x.n ? (more ? `+${x.n}` : x.n) : ''}</span><div class="g-stack">${blocks}</div><span class="g-day">${col === 13 ? '오늘' : W[x.d.getDay()]}</span></div>`;
  }).join('');
}

/* 공지 · 시험 일정 (공지는 data/notices.json) */
let notices = null, boardTab = 'notice', noticeEditing = false;
let topicOrder = [], taxUnits = [], taxAreas = [];   // data/taxonomy.json 영역 > 단원 > 항목 순서
let concepts = {};   // data/concepts.json 문법 항목별 개념 정리 (클리닉 3차부터 복습)
fetch('data/concepts.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).then(c => { concepts = c || {}; }).catch(() => {});
fetch('data/taxonomy.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(t => {
  if (!t?.units) return;
  taxUnits = t.units.map(u => ({ name: u.name, topics: u.topics.map(x => x.name) }));
  topicOrder = taxUnits.flatMap(u => u.topics);
  taxAreas = (t.areas || []).map(a => ({ name: a.name, units: (a.units || []).map(c => t.units.find(u => u.code === c)?.name).filter(Boolean) }));
  renderAuto();
}).catch(() => {});
async function loadNotices() {
  try { const r = await fetch('data/notices.json', { cache: 'no-cache' }); notices = r.ok ? await r.json() : []; }
  catch { notices = []; }
  if (!Array.isArray(notices)) notices = [];
  if (user) renderBoard();
}
function renderBoard() {
  document.querySelectorAll('.board-tabs [data-board]').forEach(b => b.setAttribute('aria-selected', b.dataset.board === boardTab));
  const el = $('#boardList');
  if (boardTab === 'notice') {
    if (!notices) { el.innerHTML = '<li class="muted">불러오는 중…</li>'; return; }
    const list = [...dbNotices.filter(n => n.tag !== '시험일').slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))), ...notices].slice(0, 5);
    const form = noticeEditing ? `<li class="n-form"><form id="noticeForm">
        <div class="n-row"><select id="nTag" aria-label="분류">${['안내', '필독', '시험', '과제', '행사'].map(t => `<option>${t}</option>`).join('')}</select><input id="nTitle" maxlength="100" required placeholder="공지 제목" aria-label="공지 제목"></div>
        <textarea id="nBody" maxlength="1000" rows="3" placeholder="내용 (선택)" aria-label="공지 내용"></textarea>
        <div class="actions"><button type="submit" class="btn sm">등록</button><button type="button" class="btn line sm" id="nCancel">취소</button><span id="nMsg" class="muted" role="status"></span></div></form></li>` : '';
    el.innerHTML = form + (list.length ? list.map(n => `<li><details><summary><span class="b-tag">${esc(n.tag || '안내')}</span><span class="b-tit">${esc(n.title)}</span><time>${esc((n.date || '').slice(5).replace('-', '.'))}</time></summary>${n.body ? `<p>${esc(n.body)}</p>` : ''}${isTeacher() && n.id ? `<p class="n-del"><button type="button" class="btn line sm" data-del-notice="${esc(n.id)}">이 공지 삭제</button></p>` : ''}</details></li>`).join('')
      : '<li class="muted">새 공지가 없습니다.</li>');
    if (noticeEditing) $('#nTitle').focus();
  } else {
    const list = (isTeacher() ? tests : myTests()).filter(t => testQs(t).length).slice().sort((a, b) => String(b.created).localeCompare(String(a.created))).slice(0, 4);
    const exs = examDays().filter(x => (isTeacher() || inList(user, x.classes)) && dDay(x.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
    el.innerHTML = exs.map(x => `<li><div class="b-row"><span class="b-tag hot">${dDay(x.date) ? `D-${dDay(x.date)}` : 'D-DAY'}</span><span class="b-tit">${esc(x.title)}${isTeacher() ? ` <span class="muted">${esc(x.classes.join('·'))}</span>` : ''}</span><time>${esc(x.date.slice(5).replace('-', '.'))}</time></div></li>`).join('') + (list.length ? list.map(t => {
      const st = isTeacher() ? `<span class="b-tag">${esc(t.classes.join('·'))}</span>` : results[t.id] ? '<span class="b-tag ok">응시 완료</span>' : '<span class="b-tag hot">미응시</span>';
      return `<li><a class="b-row" href="${isTeacher() ? '#results' : '#exam'}">${st}<span class="b-tit">${esc(t.title)}</span><time>${esc(String(t.created || '').slice(5).replace('-', '.'))}</time></a></li>`;
    }).join('') : (exs.length ? '' : '<li class="muted">배정된 시험이 없습니다.</li>'));
  }
}
document.querySelectorAll('.board-tabs [data-board]').forEach(b => b.addEventListener('click', () => { boardTab = b.dataset.board; renderBoard(); }));
$('#noticeNew').addEventListener('click', () => { boardTab = 'notice'; noticeEditing = true; renderBoard(); });
$('#boardList').addEventListener('click', async e => {
  if (e.target.id === 'nCancel') { noticeEditing = false; renderBoard(); return; }
  const del = e.target.closest('[data-del-notice]');
  if (del) {
    if (!(await ask('이 공지를 삭제할까요?', '삭제'))) return;
    try { await Backend.deleteNotice(del.dataset.delNotice); } catch (err) { toast(`삭제하지 못했습니다: ${err.message}`, true); return; }
    dbNotices = dbNotices.filter(n => n.id !== del.dataset.delNotice); renderBoard();
  }
});
$('#boardList').addEventListener('submit', async e => {
  if (e.target.id !== 'noticeForm') return;
  e.preventDefault();
  const n = { id: 'n' + Date.now().toString(36), date: Curriculum.key(new Date()), tag: $('#nTag').value, title: $('#nTitle').value.trim(), body: $('#nBody').value.trim() };
  if (!n.title) return;
  try { await Backend.saveNotice(n); }
  catch (err) { $('#nMsg').textContent = err.code === 'denied' ? '서버 규칙 업데이트가 필요합니다 (화면 위 안내 참고).' : `등록하지 못했습니다: ${err.message}`; if (err.code === 'denied') { rulesOld = true; renderRulesBanner(); } return; }
  dbNotices.push(n); noticeEditing = false; renderBoard(); toast('공지를 등록했습니다.');
});

/* 서버 보안 규칙이 옛 버전일 때: 복사 버튼 + 콘솔 바로가기 (GitHub는 건드릴 필요 없음) */
function renderRulesBanner() {
  const pid = window.GQ_CONFIG?.firebase?.projectId;
  $('#rulesBanner').hidden = !(rulesOld && isTeacher() && Backend.shared);
  if (pid) $('#openRules').href = `https://console.firebase.google.com/project/${encodeURIComponent(pid)}/firestore/rules`;
}
$('#copyRules').addEventListener('click', async () => {
  try { const r = await fetch('firestore.rules', { cache: 'no-cache' }); if (!r.ok) throw 0; await copyText(await r.text(), $('#rulesMsg'), '복사했습니다. ② 버튼으로 Firebase 규칙 화면을 열어 붙여 넣으세요.'); }
  catch { $('#rulesMsg').textContent = '규칙 파일을 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.'; }
});
loadNotices();

function select(id, scroll = true, fromSimilar = null) {
  currentId = id ?? null; built = []; similarFrom = fromSimilar;
  if (currentId && !document.querySelector(`#list .item[data-id="${CSS.escape(currentId)}"]`)) {   // 다른 페이지의 문제면 그 페이지로
    const ci = filtered().findIndex(q => q.id === currentId);
    if (ci >= 0) { listPage = Math.floor(ci / PAGE); renderList(); }
  }
  document.querySelectorAll('#list .item').forEach(li => li.classList.toggle('on', li.dataset.id === currentId));
  renderSolver();
  if (scroll) {
    if (innerWidth <= 900 || fromSimilar) $('#solver').scrollIntoView({ block: 'start', behavior: 'smooth' });
    document.querySelector('#list .item.on')?.scrollIntoView({ block: 'nearest' });
  }
}

function renderSolver() {
  const q = byId(currentId), el = $('#solver');
  if (!q) {
    el.innerHTML = loadError
      ? '<div class="empty">문제 파일(data/questions.json)을 불러오지 못했습니다. index.html을 파일로 직접 열었다면 README의 "내 컴퓨터에서 실행" 방법을 따라 주세요.</div>'
      : '<div class="empty">목록에서 문제를 고르세요.</div>';
    return;
  }
  const idx = all().indexOf(q) + 1, prev = attempts[q.id];
  const list = filtered(), at = list.findIndex(x => x.id === q.id);
  el.innerHTML = `
    ${at >= 0 && list.length > 1 ? `<div class="sv-prog" aria-label="${at + 1}번째 / ${list.length}문항"><span><b>${at + 1}</b> / ${list.length}</span><i><b style="width:${pct(at + 1, list.length)}%"></b></i></div>` : ''}
    ${similarFrom && byId(similarFrom) ? `<div class="notice">‘${esc(q.topic)}’ 비슷한 문제예요. 이번엔 맞혀 볼까요?</div>` : ''}
    <div class="qno"><span class="num">${idx}</span><span class="tag t">${TYPES[q.type]}</span><span class="tag">${esc(q.topic)}</span><span>${LEVELS[q.level]}(${LV_FOR[q.level]}) · ${q.points}점</span>
      ${prev ? `<span class="last">지난 기록 ${statusMark(q.id)} ${prev.tries || 1}회</span>` : ''}</div>
    <p class="prompt">${esc(q.prompt)}</p>
    ${qBody(q)}
    ${q.words?.length ? `<div class="fields">${chipsHTML(q, Math.random() * 2 ** 32, 'id="chips"')}
      <div class="actions"><button type="button" class="btn line sm" id="undoChip">한 단어 되돌리기</button><button type="button" class="btn line sm" id="resetChip">다시 배열</button></div></div>` : ''}
    <form id="answerForm" class="fields" autocomplete="off">
      ${q.fields.map((f, i) => inputHTML(q, f, 'ans' + i)).join('')}
      <div class="actions sv-bar"><div class="sv-mini" id="svMini" hidden></div><button type="submit" class="btn">채점하기</button><button type="button" class="btn line" id="nextQ">다음 문제</button></div>
    </form>
    <div id="result"></div>`;
  updateWordCounts(el);
}

function syncChips() {
  const q = byId(currentId);
  let s = built.map(i => q.words[i]).join(' ');
  if (s) s = s[0].toUpperCase() + s.slice(1);
  $('#ans0').value = s;
  document.querySelectorAll('#chips .chip').forEach(c => { const u = built.includes(+c.dataset.i); c.classList.toggle('used', u); c.disabled = u; });
  updateWordCounts($('#solver'));
}

function submitAnswer() {
  const q = byId(currentId); if (!q) return;
  const answers = q.fields.map((_, i) => $('#ans' + i)?.value ?? '');
  if (answers.every(a => !a.trim())) { $('#result').innerHTML = '<div class="verdict wrong">답을 입력하세요.</div>'; return; }
  const r = Grader.gradeQuestion(q, answers);
  recordAttempt(q, r); saveAttempts();
  renderResult(q, answers, r);
  refreshBadges(); renderHero(); renderHwBar();
  const tags = document.querySelector(`#list .item[data-id="${CSS.escape(q.id)}"] .tags`);
  if (tags) { tags.querySelector('.st')?.remove(); tags.insertAdjacentHTML('beforeend', statusMark(q.id)); }
  if (innerWidth > 640) $('#result').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// 틀린 단어 표시: 가장 가까운 모범 답안과 단어 단위로 맞춰 보고, 맞지 않는 내 단어에 표시
const wnorm = w => w.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9'가-힣]/g, '');
function lcsKeep(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) d[i][j] = a[i] && a[i] === b[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  const keep = new Set(); let i = 0, j = 0;
  while (i < m && j < n) { if (a[i] && a[i] === b[j]) { keep.add(i); i++; j++; } else if (d[i + 1][j] >= d[i][j + 1]) i++; else j++; }
  return { keep, len: d[0][0] };
}
function markWords(text, models) {
  const toks = String(text).trim().split(/\s+/), a = toks.map(wnorm);
  let best = null;
  for (const m of models) { const r = lcsKeep(a, String(m).trim().split(/\s+/).map(wnorm)); if (!best || r.len > best.len) best = r; }
  if (!best || toks.length > 60) return esc(text);
  return toks.map((t, i) => (best.keep.has(i) || !a[i] ? esc(t) : `<mark class="wbad">${esc(t)}</mark>`)).join(' ');
}

function fieldResults(q, answers, r) {
  if (q.format === 'choice') {
    const v = String(answers[0] ?? '').trim(), ok = v === String(q.answer), lab = n => `${Reading.NUM[n - 1] || esc(n)} ${rich(q.choices[n - 1] || '')}`;
    return `<div class="fres ${v ? (ok ? 'correct' : 'wrong') : 'blank'}">
      <div>내 답: ${v ? lab(+v) : '<span class="muted">(없음)</span>'} ${ok ? '<span class="pass">✓ 정답</span>' : '<span class="fail">✗</span>'}</div>
      ${ok ? '' : `<div class="model">정답: <b>${lab(q.answer)}</b></div>`}</div>`;
  }
  const fl = { correct: '<span class="pass">✓ 정답</span>', wrong: '<span class="fail">✗ 오답</span>', review: '<span class="st review">△ 확인 필요</span>', empty: '<span class="fail">미작성</span>' };
  return q.fields.map((f, i) => {
    const fr = r.fields[i], a = String(answers[i] ?? '');
    return `<div class="fres ${fr.status === 'empty' ? 'blank' : fr.status}">
      <div><b>${esc(f.label || '답')}</b> · ${fl[fr.status]}</div>
      <div>내 답: ${a.trim() ? (fr.status === 'wrong' || fr.status === 'review' ? markWords(a, f.answers) : esc(a)) : '<span class="muted">(없음)</span>'}</div>
      ${fr.checks.length ? `<ul>${fr.checks.map(c => `<li class="${c.pass ? 'pass' : 'fail'}">${c.pass ? '✓' : '✗'} ${esc(c.label)}</li>`).join('')}</ul>` : ''}
      ${fr.status !== 'correct' ? `<div class="model">모범 답안: <b>${f.answers.map(esc).join('</b> / <b>')}</b></div>` : ''}
    </div>`;
  }).join('');
}

// 고민 한 줄: 같은 문법 항목을 쉬움(하·중하)·중간(중)·어려움(중상·상) 세 묶음 정답률로 보고 학생 말투 한 줄과 다음 연습을 권함
const BANDS = { 1: [1, 2], 2: [3], 3: [4, 5] }, BAND_NAME = { 1: '하·중하', 2: '중', 3: '중상·상' };
function topicLevels(topic) {
  const lv = { 1: { n: 0, ok: 0 }, 2: { n: 0, ok: 0 }, 3: { n: 0, ok: 0 } }, band = l => +Object.keys(BANDS).find(b => BANDS[b].includes(l));
  for (const [id, a] of Object.entries(attempts)) { const x = byId(id); if (!x || x.topic !== topic || x.kind === 'reading' || !band(x.level)) continue; const s = lv[band(x.level)]; s.n++; if (a.status === 'correct') s.ok++; }
  for (const k in lv) lv[k].acc = lv[k].n ? pct(lv[k].ok, lv[k].n) : null;
  return lv;
}
function worryLine(q) {
  if (!q || q.kind === 'reading') return '';
  const lv = topicLevels(q.topic), open = x => x.topic === q.topic && x.kind !== 'reading' && attempts[x.id]?.status !== 'correct' && x.id !== q.id;
  let line = '', goal = null;
  if (lv[1].n >= 2 && lv[1].acc >= 70 && lv[2].n >= 2 && lv[2].acc < 50) {
    line = '규칙은 아는데, 문장으로 쓰면 자꾸 틀려요.';
    const t = ['arrange', 'condition', 'transform'].find(t => all().some(x => open(x) && x.level === 3 && x.type === t));
    if (t) goal = { level: 3, type: t };
  } else if (lv[1].n >= 2 && lv[1].acc < 50) {
    line = '이 문법 규칙이 아직 헷갈려요. 쉬운 단계부터 다시 잡아요.'; goal = { level: all().some(x => open(x) && x.level === 1) ? 1 : 2, type: '' };
  } else if (lv[2].n >= 3 && lv[2].acc >= 80 && (lv[3].n < 2 || lv[3].acc < 60)) {
    line = '중간 단계는 이제 탄탄해요. 중상으로 한 단계 올려 볼까요?'; goal = { level: 4, type: '' };
  } else if (q.type === 'error-fix' && lv[1].acc != null && lv[1].acc >= 80 && (lv[2].n + lv[3].n) === 0) {
    line = '틀린 곳은 잘 찾아요. 이제 직접 써 볼 차례예요.'; const t = ['condition', 'arrange'].find(t => all().some(x => open(x) && x.type === t)); if (t) goal = { level: '', type: t };
  }
  if (!line) return '';
  const n = goal ? all().filter(x => open(x) && (!goal.level || x.level === goal.level) && (!goal.type || x.type === goal.type)).length : 0;
  const what = goal ? `같은 항목 ${goal.type ? TYPES[goal.type] + ' ' : ''}${goal.level ? LEVELS[goal.level] : ''}`.trim() : '';
  return `<div class="worry"><p>“${esc(line)}”</p>${goal && n ? `<button type="button" class="btn line sm" data-goal="${esc(JSON.stringify({ topic: q.topic, ...goal }))}">${esc(what)} ${Math.min(n, 10)}문항 풀기 →</button>` : ''}
    <small>${[1, 2, 3].filter(l => lv[l].n).map(l => `${BAND_NAME[l]} ${lv[l].acc}%`).join(' · ')}</small></div>`;
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-goal]'); if (!g) return;
  const o = JSON.parse(g.dataset.goal);
  hw = null; wrongOnly = false; typeFilter = o.type || ''; $('#q').value = ''; fillFilters();
  $('#fTopic').value = o.topic; $('#fLevel').value = String(o.level || '');
  if (location.hash !== '#bank') history.replaceState(null, '', '#bank');
  renderList();
  const first = filtered().find(x => attempts[x.id]?.status !== 'correct') || filtered()[0];
  if (first) select(first.id);
});
document.addEventListener('click', e => { if (e.target.closest('#svJump')) $('#result').scrollIntoView({ block: 'start', behavior: 'smooth' }); });

function renderResult(q, answers, r) {
  const ok = r.status === 'correct';
  const head = { correct: '정답입니다', review: '조건 충족 · 선생님 확인 필요', wrong: r.score > 0 ? '부분 정답' : '오답입니다' }[r.status];
  const sim = ok ? null : similarTo(q);
  const expl = q.explanation ? `<div class="expl${ok ? '' : ' strong'}"><b>${ok ? '해설' : '왜 틀렸을까요?'}</b><p>${esc(q.explanation)}</p></div>` : '';
  const mini = $('#svMini');
  if (mini) { mini.hidden = false; mini.className = `sv-mini ${r.status}`; mini.innerHTML = `<b>${ok ? '✓ 맞음' : r.status === 'review' ? '△ 확인 필요' : '✗ 다시 보기'}</b> ${r.score}/${r.max}점 <button type="button" class="linkbtn" id="svJump">${ok ? '해설' : '해설·모범 답안'} ↓</button>`; }
  $('#result').innerHTML = `
    ${worryLine(q)}
    <div class="verdict ${r.status}">${head}<span>${r.score} / ${r.max}점</span></div>
    ${ok ? '' : expl}
    ${ok ? '' : `<div class="actions">
      ${sim ? `<button type="button" class="btn" id="similar" data-id="${esc(sim.id)}">비슷한 문제 풀기 · ${esc(sim.topic)}</button>` : ''}
      <button type="button" class="btn line" id="retry">다시 풀기</button></div>`}
    ${fieldResults(q, answers, r)}
    ${r.status === 'review' ? (user?.role === 'teacher' ? `<p class="muted">정답 목록에 없는 표현이지만 조건은 모두 맞았습니다. 확인 후 인정할 수 있어요.</p><button type="button" class="btn line sm" id="accept">맞은 것으로 처리</button>` : '<p class="muted">정답 목록에 없는 표현이지만 조건은 모두 맞았습니다. 선생님이 확인해 줄 거예요.</p>') : ''}
    ${ok ? expl : ''}`;
}

function nextQuestion() {
  const list = filtered(); if (!list.length) return;
  const i = list.findIndex(q => q.id === currentId);
  select(list[(i + 1) % list.length].id);
}

/* =========================================================
   오답노트 (학생)
   ========================================================= */
function renderNotes() {
  const done = Object.keys(attempts).filter(byId);
  const right = done.filter(id => attempts[id].status === 'correct').length;
  const review = done.filter(id => attempts[id].status === 'review').length;
  $('#stats').innerHTML = [['푼 문제', done.length], ['정답률', done.length ? pct(right, done.length) + '%' : '-', 'hl'], ['오답', done.length - right - review], ['확인 필요', review]]
    .map(([k, v, c]) => `<div class="stat ${c || ''}">${k}<b>${v}</b></div>`).join('');
  const notes = done.filter(id => attempts[id].status !== 'correct').sort((a, b) => (attempts[b].at || 0) - (attempts[a].at || 0));
  $('#notesList').innerHTML = notes.length
    ? notes.map(id => {
        const q = byId(id), sim = similarTo(q);
        return itemHTML(q, { noSel: true, side: `${sim ? `<button type="button" class="btn line sm sim" data-id="${esc(sim.id)}" data-from="${esc(id)}">비슷한 문제</button>` : ''}<button type="button" class="btn sm retry" data-id="${esc(id)}">다시 풀기</button>` });
      }).join('')
    : '<li class="empty">틀린 문제가 없습니다. 문제 풀기에서 시작해 보세요.</li>';
}

/* =========================================================
   시험 (학생): 목록 → 응시 → 한 번에 채점 → 성적표
   ========================================================= */
function examPanel(name) { ['examHome', 'examTake', 'examReport'].forEach(id => { $('#' + id).hidden = id !== name; }); }

// 시험 탭을 열 때마다 새로 배정된 시험·재응시 허용을 서버에서 다시 받아 옴
let examSync = 0;
async function syncExams() {
  if (!Backend.shared || !user || isTeacher()) return;
  const n = ++examSync;
  try {
    const [ts, rs] = await Promise.all([Backend.listTests(), Backend.myResults()]);
    if (n !== examSync || !user) return;
    tests = sanitizeTests(ts, '시험');
    results = Object.fromEntries(rs.filter(r => r && r.testId).map(r => [r.testId, r]));
    await loadPacks();
    if (n !== examSync || !user) return;
    refreshBadges();
    if (!exam && !$('#view-exam').hidden && !$('#examHome').hidden) renderExamHome(false);
  } catch (e) { console.warn('[문제은행] 시험 목록 새로고침 실패', e); }
}

function renderExamHome(sync = true) {
  exam = null; examPanel('examHome');
  if (sync) syncExams();
  const mine = myTests();
  const rts = retests().map(rt => { const left = rtLeft(rt);
    return `<div class="test-card card retest">
      <div class="tags"><span class="tag hot">${rt.questions.every(isR) ? '확인 문제' : '재시험'}</span><span class="tag">${esc(rt.created)}</span></div>
      <h3>${esc(rt.title)}</h3>
      <p class="muted">${rt.questions.length}문항 · ${left ? (rt.concepts?.length ? `개념 복습과 해설 확인 ${left}개가 남았어요` : `틀린 문제 해설 ${left}개를 먼저 확인하세요`) : '해설 확인 완료'}</p>
      ${rt.round >= CONCEPT_ROUND ? `<p class="rt-warn-line">⚠ ${rt.round}번째 클리닉이에요. 개념부터 다시 보고 풀어요.</p>` : ''}
      ${left ? `<button type="button" class="btn line" data-report="${esc(rt.from)}">${rt.concepts?.length ? '개념 복습하러 가기' : '해설 확인하러 가기'}</button>` : `<button type="button" class="btn" data-take="${esc(rt.id)}">${drafts[rt.id] ? '이어 풀기' : '재시험 보기'}</button>`}
    </div>`; }).join('');
  $('#assignedList').innerHTML = rts + (mine.length ? mine.map(t => {
    const qs = testQs(t), res = results[t.id] && regrade(results[t.id]), draft = drafts[t.id];
    const total = qs.reduce((s, q) => s + q.points, 0);
    return `<div class="test-card card${res ? ' done' : ''}">
      <div class="tags">${t.classes.map(c => `<span class="tag t">${esc(c)}</span>`).join('')}${t.created ? `<span class="tag">${esc(t.created)}</span>` : ''}</div>
      <h3>${esc(t.title)}</h3>
      <p class="muted">${qs.length}문항 · ${total}점 만점</p>
      ${res ? `<div class="score-line"><b>${res.score}</b> / ${res.max}점 <span class="muted">${fmtDate(res.at)} 제출</span></div>
        <button type="button" class="btn line" data-report="${esc(t.id)}">성적표 보기</button>`
        : `<button type="button" class="btn" data-take="${esc(t.id)}" ${qs.length ? '' : 'disabled'}>${draft ? '이어 풀기' : '응시하기'}</button>`}
    </div>`;
  }).join('') : (rts ? '' : `<div class="empty">${user.class ? `${esc(user.class)}에 배정된 시험이 아직 없습니다.` : '분반이 지정되지 않은 계정입니다. 선생님께 문의하세요.'}</div>`));

  const n = cart.filter(byId).length;
  $('#selfBox').innerHTML = `<div><b>문제 풀기에서 담은 문제 ${n}개</b>
      <p class="muted" style="margin:4px 0 0">원하는 문제를 담아 나만의 시험을 볼 수 있어요. 시험처럼 끝까지 푼 뒤 한 번에 채점합니다.</p></div>
    <div class="actions">
      ${selfTest && drafts.self ? '<button type="button" class="btn line" data-take="self">풀던 시험지 이어 풀기</button>' : ''}
      <button type="button" class="btn" data-take="self-new" ${n ? '' : 'disabled'}>이 문제들로 시험 보기</button>
      ${n ? '' : '<a class="btn line" href="#bank">문제 담으러 가기</a>'}
    </div>`;

  const past = Object.values(results).map(regrade).sort((a, b) => b.at - a.at);
  $('#pastList').innerHTML = past.length ? past.map(r => `<li class="item" data-report="${esc(r.testId)}" tabindex="0">
      <div class="tags">${String(r.testId).startsWith('retest-') ? '<span class="tag hot">재시험</span>' : r.self ? '<span class="tag">내 시험지</span>' : '<span class="tag t">배정 시험</span>'}<span class="tag">${fmtDate(r.at)}</span></div>
      <div class="side"><b class="big-score">${r.score}<small> / ${r.max}</small></b></div>
      <div class="txt">${esc(r.title)}</div></li>`).join('') : '<li class="empty">아직 본 시험이 없습니다.</li>';
}

function startExam(test) {
  const saved = arr(drafts[test.id]);
  exam = { test, answers: testQs(test).map((q, qi) => q.fields.map((_, fi) => String(arr(saved[qi])[fi] ?? ''))), built: {}, later: new Set() };
  renderTake();
  scrollTo(0, 0);
}

function renderTake() {
  examPanel('examTake');
  const { test } = exam, qs = testQs(test), total = qs.reduce((s, q) => s + q.points, 0);
  $('#examTake').innerHTML = `
    <div class="exam-bar card">
      <div><b>${esc(test.title)}</b><span class="muted"> · ${qs.length}문항 · ${total}점</span></div>
      <div class="actions"><span id="progress" class="progress"></span>
        <button type="button" class="btn line sm" id="leaveExam">나가기</button>
        <button type="button" class="btn sm" id="submitExam">제출하기</button></div>
      <nav class="qpad" id="qpad" aria-label="문항 번호판">${qs.map((_, i) => `<button type="button" data-goq="${i}">${i + 1}</button>`).join('')}</nav>
      <p class="qpad-key"><i class="k done"></i>푼 문항 <i class="k"></i>안 푼 문항 <i class="k later"></i>나중에 볼 문항</p>
    </div>
    <p class="muted">답은 쓰는 대로 임시 저장됩니다. 나갔다가 다시 들어와도 이어서 풀 수 있어요.</p>
    <ol class="exam-list">
      ${segments(qs).map(sg => sg.p
        ? `<li class="rgroup"><details class="rg-passage card" open><summary class="rg-fold">지문 ${rangeLabel(sg.idx)} <span class="op">접기</span><span class="cl">펴기</span></summary>${passageHTML(rPassages.get(sg.p), sg.idx)}</details><ol class="rg-qs">${sg.idx.map(i => xqHTML(qs[i], i, test)).join('')}</ol></li>`
        : sg.idx.map(i => xqHTML(qs[i], i, test, givenOf(qs[i], qs))).join('')).join('')}
    </ol>
    <div class="exam-end card"><p>모든 문제를 다 풀었나요? 제출하면 바로 채점되고 성적표가 나옵니다.</p>
      <button type="button" class="btn" id="submitExam2">제출하고 성적표 보기</button></div>`;
  updateWordCounts($('#examTake'));
  updateProgress();
}

/* 시험 문항 한 개 (문법 서술형 · 독해 객관식 · 독해 서술형) */
function xqHTML(q, qi, test, given = '') {
  return `<li class="card xq" data-qi="${qi}">
    <div class="qno"><span class="num">${qi + 1}</span><span class="tag t">${esc(typeName(q))}</span>${q.kind === 'reading' ? '' : `<span class="tag">${esc(q.topic)}</span>`}<span>${q.points}점</span>
      <button type="button" class="later-btn" data-later="${qi}" aria-pressed="${!!exam.later?.has(qi)}">${exam.later?.has(qi) ? '★ 나중에 보기' : '☆ 나중에 보기'}</button></div>
    <p class="prompt">${esc(q.prompt)}</p>
    ${displayHTML(q, given)}
    ${qBody(q)}
    ${q.format === 'choice' ? choicesHTML(q, `x${qi}_0`, exam.answers[qi][0]) : `
    ${q.words?.length ? `<div class="fields">${chipsHTML(q, Grader.seedOf(test.id + q.id), `data-chips="${qi}"`)}
      <div class="actions"><button type="button" class="btn line sm" data-undo="${qi}">한 단어 되돌리기</button><button type="button" class="btn line sm" data-reset="${qi}">다시 배열</button></div></div>` : ''}
    <div class="fields">${q.fields.map((f, fi) => inputHTML(q, f, `x${qi}_${fi}`, exam.answers[qi][fi])).join('')}</div>`}
  </li>`;
}
const choicesHTML = (q, name, val) => `<div class="choices" role="radiogroup" aria-label="선택지">${q.choices.map((c, i) =>
  `<label class="choice"><input type="radio" name="${name}" value="${i + 1}" ${String(val) === String(i + 1) ? 'checked' : ''}><span class="cn">${Reading.NUM[i]}</span><span class="ct">${rich(c)}</span><button type="button" class="ch-x" data-strike="1" aria-pressed="false" aria-label="${i + 1}번 보기 지우기" title="보기 지우기">✕</button></label>`).join('')}</div>`;
// 같은 지문 문항을 묶음: [{ p: 지문 id 또는 null, idx: [문항 번호…] }]
// 「글의 순서」에서 지문이 곧 주어진 글이면(본문이 (A)로 시작) 지문 상자를 따로 세우지 않고
// 수능 시험지처럼 발문 아래 한 상자에 「주어진 글 → (A)(B)(C)」로 싣는다. 같은 지문을 쓰는 문항이 또 있으면 원래대로.
function givenOf(q, qs) {
  if (q?.kind !== 'reading' || q.type !== '글의 순서' || !q.passage) return '';
  if (/\S/.test(String(q.display || '').split('(A)')[0])) return '';
  if (qs.some(x => x !== q && x.passage === q.passage)) return '';
  return passageOf(q)?.text || '';
}
const displayHTML = (q, given) => (q.display || given
  ? `<div class="box p-display">${given ? `<div class="p-given">${ptext(given)}</div>` : ''}${q.display ? ptext(q.display) : ''}</div>` : '');
function segments(qs) {
  const out = [];
  qs.forEach((q, i) => { const p = (!givenOf(q, qs) && q.passage) || null, last = out[out.length - 1]; if (p && last && last.p === p) last.idx.push(i); else out.push({ p, idx: [i] }); });
  return out;
}
const rangeLabel = idx => `[${idx[0] + 1}${idx.length > 1 ? `~${idx[idx.length - 1] + 1}` : ''}]`;
function passageHTML(p, idx) {
  return `<div class="passage"><div class="p-head"><b>${rangeLabel(idx)}</b> 다음 글을 읽고 물음에 답하시오.${p && Reading.sourceLabel(p.source) ? ` <span class="p-src">${esc(Reading.sourceLabel(p.source))}</span>` : ''}</div>
    <div class="p-text">${p ? ptext(p.text) : '<span class="muted">지문을 불러오지 못했습니다. 새로고침해 보세요.</span>'}</div></div>`;
}

const answeredCount = () => exam.answers.filter(a => a.some(v => v.trim())).length;
function updateProgress() {
  const p = $('#progress'); if (p) p.textContent = `답한 문항 ${answeredCount()} / ${exam.answers.length}`;
  document.querySelectorAll('#qpad [data-goq]').forEach(b => { const i = +b.dataset.goq; b.classList.toggle('done', exam.answers[i].some(v => v.trim())); b.classList.toggle('later', !!exam.later?.has(i)); });
}
function saveDraft() { drafts[exam.test.id] = exam.answers; saveDrafts(); }

function syncExamChips(qi) {
  const q = testQs(exam.test)[qi], b = exam.built[qi] || [];
  let s = b.map(i => q.words[i]).join(' ');
  if (s) s = s[0].toUpperCase() + s.slice(1);
  document.getElementById(`x${qi}_0`).value = s;
  exam.answers[qi][0] = s;
  document.querySelectorAll(`[data-chips="${qi}"] .chip`).forEach(c => { const u = b.includes(+c.dataset.i); c.classList.toggle('used', u); c.disabled = u; });
  updateWordCounts($('#examTake')); updateProgress(); saveDraft();
}

async function submitExam(btn) {
  const left = exam.answers.length - answeredCount();
  const lat = exam.later?.size ? ` '나중에 보기'로 표시한 문항도 ${exam.later.size}개 있어요.` : '';
  const msg = (left ? `답하지 않은 문항이 ${left}개 있어요.${lat} 그래도 제출할까요? 제출하면 고칠 수 없습니다.` : `${lat ? lat.trim() + ' ' : ''}제출하면 답을 고칠 수 없습니다. 제출할까요?`);
  if (!(await ask(msg, '제출하기'))) return;
  const { test } = exam, qs = testQs(test);
  const isSelf = test.id === 'self', rt = test.retest ? test : null;
  const res = regrade({
    testId: isSelf ? `self-${Date.now().toString(36)}` : test.id, title: test.title, self: isSelf || !!rt,
    questionIds: qs.map(q => q.id), answers: exam.answers, at: Date.now()
  });
  await busy(btn, async () => {
    try { await Backend.submitResult(res); }
    catch (e) {
      if (e.code !== 'exists') throw new Error(`제출하지 못했습니다: ${e.message} 답은 그대로 남아 있으니 다시 제출해 주세요.`);
      toast('이미 제출한 시험입니다.', true);
    }
    // 제출이 저장된 뒤에만 기록 반영
    qs.forEach((q, qi) => recordAttempt(q, Grader.gradeQuestion(q, exam.answers[qi])));
    results[res.testId] = res;
    delete drafts[test.id]; if (isSelf) { selfTest = null; saveSelfTest(); }
    if (rt) drafts._retests = retests().filter(r => r.id !== rt.id);
    if (!isSelf) { const nx = makeRetest(res, rt); if (nx) retests().push(nx); }
    saveDrafts(); saveAttempts();
    await Backend.flush().catch(() => {});   // 클리닉 목록을 바로 저장 (2.5초 묶음 저장을 기다리지 않음)
    exam = null; refreshBadges();
    showReport(res, user, $('#examReport'), 'examReport');
  });
}

/* =========================================================
   성적표
   ========================================================= */
function reportHTML(res, who, teacherView) {
  const qs = res.questionIds.map(byId);
  const correct = res.items.filter(i => i.status === 'correct').length;
  const review = res.items.filter(i => i.status === 'review').length;
  const p = pct(res.score, res.max);
  const by = {};
  res.items.forEach((it, i) => { const t = qs[i]?.topic || '삭제된 문제'; (by[t] ||= { s: 0, m: 0 }); by[t].s += it.score; by[t].m += it.max; });
  const topics = Object.entries(by).map(([t, v]) => ({ t, s: v.s, m: v.m, p: pct(v.s, v.m) })).sort((a, b) => a.p - b.p);
  const weak = topics.filter(x => x.p < 70).slice(0, 3);
  const wrongIdx = res.items.map((it, i) => (it.status !== 'correct' ? i : -1)).filter(i => i >= 0);
  const rt = !teacherView && retestFor(res.testId);
  const left = rt ? rtLeft(rt) : 0;
  const cl = rt?.concepts || [], cRead = rt?.read || [];
  const conceptBox = rt && rt.round >= CONCEPT_ROUND ? `<section class="rt-warn no-print" id="conceptBox">
      <div class="rt-warn-head"><b>⚠ ${rt.round}번째 오답 클리닉이에요</b>
        <p>같은 문법을 여러 번 틀리고 있어요. 문제를 더 풀기 전에 <b>개념부터 다시</b> 잡아요. 아래 개념 정리를 읽고 항목마다 <b>[개념 확인]</b>을 누르면 재시험이 열립니다. 어려우면 선생님께 꼭 질문하세요.</p></div>
      ${cl.length ? `<div class="concepts">${cl.map(t => { const c = concepts[t], done = cRead.includes(t); return `<article class="concept${done ? ' done' : ''}">
        <h3>${esc(t)}</h3>
        ${c ? `<ul>${c.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        <div class="c-ex">${c.ex.map(x => `<p>${esc(x)}</p>`).join('')}</div>
        <p class="c-trap"><b>함정</b> ${esc(c.trap)}</p>` : '<p class="muted">이 항목의 개념 정리는 아래 틀린 문제 해설로 대신합니다.</p>'}
        <button type="button" class="btn ${done ? 'line ' : ''}sm" data-concept="${esc(t)}" ${done ? 'disabled' : ''}>${done ? '✓ 개념 확인함' : '개념 확인'}</button>
      </article>`; }).join('')}</div>` : ''}
    </section>` : '';
  const retestBox = rt ? `<div class="retest-box no-print" id="retestBox">
      <div><b>정답률 ${p}% · ${rt.questions.every(isR) ? '확인 문제' : `재시험 ${rt.round}차`} 대상이에요</b>
        <p>${rt.round > 1 ? '다 맞힐 때까지 이어지는 오답 클리닉이에요. 틀린 문제가 남아 있어' : `${RETEST_CUT}% 이하라`} ${rt.questions.every(isR) ? `<b>틀린 지문의 다른 유형 확인 문제 ${rt.questions.length}개</b>를 풀면 통과예요.` : `<b>같은 문법${rt.questions.some(isR) ? '·같은 지문' : ''}의 다른 문제 ${rt.questions.length}개</b>로 재시험을 봅니다.`} 아래 <b>틀린 문제 해설</b>을 읽고 문제마다 <b>[해설 확인]</b>을 눌러 주세요.</p></div>
      <button type="button" class="btn" data-take="${esc(rt.id)}" ${left ? 'disabled' : ''}>${left ? `${cl.length ? '개념·해설' : '해설'} ${left}개 더 확인하면 재시험` : '재시험 보기'}</button>
    </div>${conceptBox}` : '';

  return `<article class="report card">
    <header class="report-head">
      <div><small>성적표</small><h1>${esc(res.title)}</h1>
        <p>${who?.class ? `${esc(who.class)} ` : ''}${esc(who?.name || '')} · ${fmtDate(res.at)} 제출</p></div>
      <div class="report-score"><b>${res.score}</b><span>/ ${res.max}점</span></div>
    </header>
    ${retestBox}
    <div class="report-sum">
      <div class="stat hl">정답률<b>${p}%</b></div>
      <div class="stat">맞은 문항<b>${correct} / ${res.items.length}</b></div>
      <div class="stat">틀린 문항<b>${res.items.length - correct - review}</b></div>
      <div class="stat">확인 필요<b>${review}</b></div>
    </div>
    <div class="report-grid">
      <section><h2>${qs.some(q => q?.kind === 'reading') ? (qs.some(q => q && q.kind !== 'reading') ? '항목별 정답률 (문법 · 독해 유형)' : '독해 유형별 정답률') : '문법 항목별 정답률'}</h2>
        <div class="bars">${topics.map(x => `<div class="bar-row${x.p < 70 ? ' low' : ''}"><span>${esc(x.t)}</span><div class="bar"><i style="width:${x.p}%"></i></div><b>${x.p}%</b></div>`).join('')}</div>
      </section>
      <section><h2>보완할 ${qs.some(q => q?.kind === 'reading') ? '항목' : '문법'}</h2>
        ${weak.length ? `<ul class="weak">${weak.map(x => {
          const q = all().find(y => y.topic === x.t);
          const sim = q && !teacherView ? similarTo(q) : null;
          return `<li><b>${esc(x.t)}</b> <span class="muted">${x.p}%</span>${sim ? ` <button type="button" class="btn line sm no-print" data-similar-topic="${esc(sim.id)}">비슷한 문제 풀기</button>` : ''}</li>`;
        }).join('')}</ul>` : '<p class="pass">모든 항목에서 70% 이상 맞혔어요.</p>'}
      </section>
    </div>
    <section><h2>문항별 결과</h2>
      <div class="scroll"><table class="tbl stack"><thead><tr><th>번호</th><th>유형</th><th>항목</th><th>결과</th><th>득점</th></tr></thead><tbody>
      ${res.items.map((it, i) => `<tr><td>${i + 1}</td><td>${qs[i] ? esc(typeName(qs[i])) : '-'}</td><td>${qs[i]?.kind === 'reading' ? esc(Reading.sourceLabel(passageOf(qs[i])?.source) || '독해') : esc(qs[i]?.topic || '삭제된 문제')}</td>
        <td><span class="st ${it.status}">${STATUS[it.status] || '-'}</span></td><td>${it.score} / ${it.max}</td></tr>`).join('')}
      </tbody></table></div>
    </section>
    ${wrongIdx.length ? `<section><h2>틀린 문제 해설</h2>
      <ol class="wrong-list">${wrongIdx.map(i => {
        const q = qs[i], it = res.items[i];
        if (!q) { if (rt && rt.wrong.includes(i) && !rt.studied.includes(i)) { rt.studied.push(i); saveDrafts(); } return '<li class="card">삭제된 문제입니다.</li>'; }
        const r = Grader.gradeQuestion(q, arr(res.answers[i]));
        return `<li class="card" value="${i + 1}">
          <div class="qno"><span class="num">${i + 1}</span><span class="tag">${esc(q.topic)}</span><span class="st ${it.status}">${STATUS[it.status]}</span></div>
          ${passageOf(q) ? `<details class="p-peek"><summary>지문 보기 · ${esc(Reading.sourceLabel(passageOf(q).source) || '독해')}</summary><div class="p-text">${ptext(passageOf(q).text)}</div></details>` : ''}
          <p class="prompt">${esc(q.prompt)}</p>${q.display ? `<div class="box p-display">${ptext(q.display)}</div>` : ''}${qBody(q)}
          ${fieldResults(q, arr(res.answers[i]), r)}
          ${q.evidence ? `<div class="expl"><b>근거</b><p>${esc(q.evidence)}</p></div>` : ''}
          ${q.explanation ? `<div class="expl strong"><b>해설</b><p>${esc(q.explanation)}</p></div>` : ''}
          ${rt && rt.wrong.includes(i) ? `<button type="button" class="btn ${rt.studied.includes(i) ? 'line ' : ''}sm no-print studied" data-studied="${i}" ${rt.studied.includes(i) ? 'disabled' : ''}>${rt.studied.includes(i) ? '✓ 확인함' : '해설 확인'}</button>` : ''}
        </li>`;
      }).join('')}</ol></section>` : ''}
  </article>`;
}

let shownRes = null;   // 학생 화면에 떠 있는 성적표 (재시험 해설 확인용)
function showReport(res, who, el, panel) {
  const teacherView = panel === 'resReport';
  if (!teacherView) shownRes = res;
  el.innerHTML = `<div class="actions no-print report-actions">
      <button type="button" class="btn line" data-back="${panel}">← ${teacherView ? '성적 목록' : '시험 목록'}</button>
      <button type="button" class="btn line" data-print>인쇄 / PDF 저장</button></div>
    ${reportHTML(regrade(res), who, teacherView)}`;
  if (teacherView) { $('#resHome').hidden = true; $('#resReport').hidden = false; }
  else examPanel('examReport');
  scrollTo(0, 0);
}

/* =========================================================
   시험 출제 (선생님)
   ========================================================= */
// 출제 화면에서는 독해 지문을 4줄만 보이게 접어 둔다 (인쇄·학생 시험 화면은 전체)
const openP = new Set();
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pfold]'); if (!b) return;
  const li = b.closest('.p-block'), id = li.dataset.pid;
  if (openP.has(id)) openP.delete(id); else openP.add(id);
  li.classList.toggle('open', openP.has(id)); b.textContent = openP.has(id) ? '지문 접기' : '지문 펼치기';
  const all = [...document.querySelectorAll('#sheetList .p-block')];
  $('#foldAll').textContent = all.every(x => x.classList.contains('open')) ? '지문 모두 접기' : '지문 모두 펼치기';
});
document.addEventListener('click', e => {
  if (!e.target.closest('#foldAll')) return;
  const all = [...document.querySelectorAll('#sheetList .p-block')], open = !all.every(x => x.classList.contains('open'));
  all.forEach(x => { if (open) openP.add(x.dataset.pid); else openP.delete(x.dataset.pid); });
  renderSheet();
});
// 같은 지문 문항이 떨어져 있으면 첫 문항 자리로 모아 지문을 한 번만 싣는다
function groupByPassage(ids) {
  const pk = id => { const q = byId(id); return q && q.kind === 'reading' && q.passage ? q.passage : null; };
  const out = [], done = new Set();
  ids.forEach(id => { const p = pk(id); if (!p) { out.push(id); return; } if (done.has(p)) return; done.add(p); ids.forEach(j => { if (pk(j) === p) out.push(j); }); });
  return out;
}
function renderSheet() {
  { const g = groupByPassage(cart); if (g.join() !== cart.join()) { cart = g; saveCart(); } }
  const qs = cart.map(byId).filter(Boolean);
  const key = $('#showKey').checked;
  $('#sheetTotal').textContent = qs.reduce((s, q) => s + q.points, 0);
  $('#paperTotal').textContent = $('#sheetTotal').textContent;
  $('#paperTitle').textContent = $('#sheetTitle').value.trim() || '문법 서술형 평가';
  $('#paperDate').textContent = today().replace(/-/g, '.'); $('#paperCount').textContent = qs.length + '문항';
  const hasR = qs.some(q => q.kind === 'reading');
  $('.paper-top span').textContent = hasR ? (qs.every(q => q.kind === 'reading') ? '고등 영어 · 독해' : '고등 영어 · 문법 · 독해') : '고등 영어 · 문법 서술형';
  const keyLine = q => q.format === 'choice'
    ? `<b>정답</b> ${Reading.NUM[q.answer - 1]}${q.evidence ? `<br><b>근거</b> ${esc(q.evidence)}` : ''}`
    : q.fields.map(f => `<b>${esc(f.label || '정답')}</b>: ${f.answers.map(esc).join(' / ')}`).join('<br>');
  const qItem = (q, n, given = '') => `<li value="${n}">
      <span class="rm-wrap no-print">${q.kind === 'reading' ? '' : `<button type="button" class="btn line sm" data-swap="${esc(q.id)}">바꾸기</button>`}<button type="button" class="btn line sm rm" data-id="${esc(q.id)}">빼기</button></span>
      <span class="q-code" title="문항 코드">Q-${esc(q.id)}</span><b>${esc(q.prompt)}</b> <span class="muted">[${q.points}점]</span>
      ${displayHTML(q, given)}
      ${q.sentence ? `<div class="box">${rich(q.sentence)}</div>` : ''}
      ${q.korean ? `<div class="box kr">${esc(q.korean)}</div>` : ''}
      ${q.words?.length ? `<div class="muted">( ${Grader.shuffleOrder(q.words, q.fields[0].answers, Grader.seedOf(q.id)).map(i => esc(q.words[i])).join(' / ')} )</div>` : ''}
      ${q.conditions?.length ? `<ol class="conds">${q.conditions.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
      ${q.start ? `<div>→ ${esc(q.start)} ________________________________</div>` : ''}
      ${q.format === 'choice' ? `<ol class="pchoices">${q.choices.map((c, i) => `<li><span>${Reading.NUM[i]}</span> ${rich(c)}</li>`).join('')}</ol>`
        : q.fields.map(f => `<div style="margin-top:10px">${esc(f.label || '')}<div class="lines"></div></div>`).join('')}
      ${key ? `<div class="key">${keyLine(q)}${q.explanation ? `<br>${esc(q.explanation)}` : ''}</div>` : ''}
    </li>`;
  // 독해는 지문을 한 번만 싣고 그 아래에 문항들
  $('#sheetList').innerHTML = qs.length ? segments(qs).map(sg => (sg.p ? `<li class="p-block${openP.has(sg.p) ? ' open' : ''}" data-pid="${esc(sg.p)}"><button type="button" class="btn line sm no-print p-fold" data-pfold>${openP.has(sg.p) ? '지문 접기' : '지문 펼치기'}</button>${passageHTML(rPassages.get(sg.p), sg.idx)}</li>` : '')
      + sg.idx.map(i => qItem(qs[i], i + 1, givenOf(qs[i], qs))).join('')).join('')
    : '<li class="empty">담은 문제가 없습니다. 문제 풀기 화면에서 <b>담기</b>를 누르거나, 아래 <b>독해 지문</b>에서 지문을 담아 보세요.</li>';
  const blocks = [...document.querySelectorAll('#sheetList .p-block')], allB = $('#foldAll');
  allB.hidden = !blocks.length; allB.textContent = blocks.length && blocks.every(x => x.classList.contains('open')) ? '지문 모두 접기' : '지문 모두 펼치기';
  // 인쇄용 정답지 (새 페이지, 2단)
  const kp = $('#keyPage').checked && qs.length;
  $('#keySheet').hidden = !kp;
  $('#keySheet').innerHTML = kp ? `<div class="paper-top"><img src="img/logo.png" alt="엔픽영어"><span>정답 및 해설</span></div>
    <h1 class="paper-title">${esc($('#paperTitle').textContent)} · 정답</h1>
    <ol class="key-list">${qs.map(q => `<li><div>${q.format === 'choice' ? `<b>${Reading.NUM[q.answer - 1]}</b>` : q.fields.map(f => `${q.fields.length > 1 ? `<b>${esc(f.label || '')}</b> ` : ''}${esc(f.answers[0])}${f.answers.length > 1 ? ` <span class="alt">(${f.answers.slice(1, 3).map(esc).join(' / ')}${f.answers.length > 3 ? ' 등' : ''})</span>` : ''}`).join('<br>')}</div>${q.evidence ? `<p class="ev">근거: ${esc(q.evidence)}</p>` : ''}${q.explanation ? `<p>${esc(q.explanation)}</p>` : ''}</li>`).join('')}</ol>` : '';
}

/* ===== 자동 출제 (선생님) ===== */
let autoLast = null;
const attCache = new Map();   // uid → { at, a } 반 기록 (1분 동안 다시 안 불러옴)
async function classAttempts(cls) {
  const us = students().filter(u => inList(u, [cls]));
  return Promise.all(us.map(async u => {
    const c = attCache.get(uidOf(u)); if (c && Date.now() - c.at < 60000) return c.a;
    const a = await Backend.attemptsOf(uidOf(u)).catch(() => ({})); attCache.set(uidOf(u), { at: Date.now(), a }); return a;
  }));
}
function renderAuto() {
  const box = $('#autoCard'); if (!box) return;
  const cls = classList(), cur = $('#atClass').value;
  $('#atClass').innerHTML = '<option value="">반 고르지 않음</option>' + cls.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  $('#atClass').value = cls.includes(cur) ? cur : '';
  if (!$('#atTypes').children.length) $('#atTypes').innerHTML = Object.entries(TYPES).map(([k, v]) => `<label class="check box-opt"><input type="checkbox" name="att" value="${k}" checked> ${v}</label>`).join('');
  const keep = new Set([...document.querySelectorAll('#atTopics .boxes input:checked')].map(x => x.value));
  const qs = all().filter(q => q.kind !== 'reading'), n = {}; qs.forEach(q => { n[q.topic] = (n[q.topic] || 0) + 1; });
  const tps = [...topicOrder.filter(t => n[t]), ...Object.keys(n).filter(t => !topicOrder.includes(t))];
  // 단원 트리: 대단원 체크 = 그 아래 항목 전체 (ISL식 단원 선택)
  const opt = t => `<label class="check box-opt"><input type="checkbox" name="att2" value="${esc(t)}"${keep.has(t) ? ' checked' : ''}> ${esc(t)} <small class="muted">${n[t]}</small></label>`;
  const groups = taxUnits.map(u => ({ name: u.name, topics: u.topics.filter(t => n[t]) })).filter(g => g.topics.length);
  const rest = tps.filter(t => !groups.some(g => g.topics.includes(t)));
  if (rest.length) groups.push({ name: '기타', topics: rest });
  const cnt = ts => ts.reduce((a, t) => a + n[t], 0);
  const unitRow = g => `<div class="unit-row"><label class="check unit-head"><input type="checkbox" data-unit> ${esc(g.name)} <small class="muted">${cnt(g.topics)}</small></label><div class="boxes">${g.topics.map(opt).join('')}</div></div>`;
  // 영역 > 단원 > 항목 (영역 체크 = 그 아래 단원 전체)
  const areas = taxAreas.map(a => ({ name: a.name, gs: groups.filter(g => a.units.includes(g.name)) })).filter(a => a.gs.length);
  const loose = groups.filter(g => !areas.some(a => a.gs.includes(g)));
  $('#atTopics').innerHTML = areas.map(a => `<div class="area-row"><label class="check area-head"><input type="checkbox" data-area> ${esc(a.name)} <small class="muted">${cnt(a.gs.flatMap(g => g.topics))}</small></label>${a.gs.map(unitRow).join('')}</div>`).join('') + loose.map(unitRow).join('');
  syncUnits();
  const has = !!$('#atClass').value;
  $('#atNoRepeat').disabled = $('#atWeak').disabled = !has;
  $('#atMix').options[0].textContent = has ? '반 수준에 맞춤' : '반 수준에 맞춤 (반을 고르면)';
}
function syncUnits() {
  document.querySelectorAll('#atTopics .unit-row, #atTopics .area-row').forEach(r => {
    const xs = [...r.querySelectorAll('.boxes input')], on = xs.filter(x => x.checked).length, h = r.querySelector(r.classList.contains('area-row') ? '[data-area]' : '[data-unit]');
    h.checked = on === xs.length; h.indeterminate = on > 0 && on < xs.length;
  });
}
$('#atTopics').addEventListener('change', e => {
  const head = e.target.dataset.area != null ? '.area-row' : e.target.dataset.unit != null ? '.unit-row' : null;
  if (head) e.target.closest(head).querySelectorAll('.boxes input').forEach(x => { x.checked = e.target.checked; });
  syncUnits();
});
$('#atClass').addEventListener('change', renderAuto);
$('#atAll').addEventListener('click', () => { document.querySelectorAll('#atTopics input').forEach(x => { x.checked = true; }); syncUnits(); });
$('#atNone').addEventListener('click', () => { document.querySelectorAll('#atTopics input').forEach(x => { x.checked = false; }); syncUnits(); });
$('#atBuild').addEventListener('click', e => {
  const topics = [...document.querySelectorAll('#atTopics .boxes input:checked')].map(x => x.value);
  const types = [...document.querySelectorAll('#atTypes input:checked')].map(x => x.value);
  const count = Math.round(+$('#atCount').value);
  if (!topics.length) { $('#atMsg').textContent = '단원을 하나 이상 고르세요.'; return; }
  if (!types.length) { $('#atMsg').textContent = '유형을 하나 이상 고르세요.'; return; }
  if (!(count >= 1 && count <= 60)) { $('#atMsg').textContent = '문항 수는 1~60 사이로 적어 주세요.'; return; }
  busy(e.currentTarget, async () => {
    if (cart.length && !(await ask(`지금 담긴 ${cart.length}문항을 새로 뽑은 문제로 바꿀까요?`, '바꾸기'))) return;
    const cls = $('#atClass').value;
    const stats = cls ? Autotest.classStats(await classAttempts(cls), byId) : null;
    const exclude = cls && $('#atNoRepeat').checked ? [...new Set(tests.filter(t => t.classes.includes(cls)).flatMap(t => t.questions))] : [];
    const mix = Autotest.mixFor(cls ? $('#atMix').value : ($('#atMix').value === 'auto' ? 'even' : $('#atMix').value), stats);
    const r = Autotest.build(all(), { topics, types, count, mix, exclude, stats, weak: !!cls && $('#atWeak').checked, order: topicOrder, seed: Date.now() });
    if (!r.ids.length) { $('#atMsg').textContent = '조건에 맞는 문제가 없어요. 단원이나 유형을 넓혀 보세요.'; return; }
    autoLast = { exclude, types };
    cart = r.ids; saveCart(); refreshBadges();
    const tn = Object.keys(r.byTopic);
    $('#sheetTitle').value = `${tn.length > 2 ? `${tn[0]} 외 ${tn.length - 1}개 단원` : tn.join('·')} 서술형 평가`;
    renderAssign();
    if (cls) document.querySelectorAll('#classBoxes input').forEach(x => { x.checked = x.value === cls; });
    $('#atMsg').innerHTML = [
      `<b>${r.ids.length}문항</b> 뽑았어요 · ${LV.map(l => `${LEVELS[l]} ${r.byLevel[l]}`).join(' · ')}${mix.why ? ` <span>(${esc(mix.why)})</span>` : ''}`,
      `단원별: ${Object.entries(r.byTopic).map(([t, k]) => `${esc(t)} ${k}`).join(' · ')}`,
      r.short ? `<span class="warn-txt">고른 조건의 문제가 ${r.avail}개뿐이라 ${r.short}문항 모자라요. 단원·유형을 넓히거나 문제를 더 등록해 주세요.</span>` : '',
      LV.some(l => r.byLevel[l] < r.want[l]) && !r.short ? `<span class="warn-txt">고른 단원에 ${LV.filter(l => r.byLevel[l] < r.want[l]).map(l => LEVELS[l]).join('·')} 문제가 모자라 난이도 비율을 다 맞추지 못했어요 (목표 ${LV.map(l => r.want[l]).join('·')}).</span>` : '',
      r.reused && exclude.length ? `<span class="warn-txt">새 문제가 ${r.fresh}개뿐이라 이 반에 낸 적 있는 문제도 섞었어요.</span>` : '',
      '마음에 안 드는 문항은 시험지에서 <b>바꾸기</b>, 다시 누르면 새로 뽑아요.'].filter(Boolean).join('<br>');
  });
});

document.querySelector('.make-pick').addEventListener('click', e => {
  const b = e.target.closest('[data-make]'); if (!b) return;
  $('#mpWrong').hidden = b.dataset.make !== 'wrong';
  if (b.dataset.make === 'auto') { $('#autoCard').open = true; $('#autoCard').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  if (b.dataset.make === 'reading') $('#readingBank').scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (b.dataset.make === 'wrong') { $('#mpClass').innerHTML = classList().map(c => `<option>${esc(c)}</option>`).join(''); $('#mpMsg').textContent = ''; }
});
$('#mpGo').addEventListener('click', e => busy(e.currentTarget, async () => {
  const c = $('#mpClass').value; if (!c) return;
  $('#mpMsg').textContent = '오답을 세는 중…';
  const { ids } = await classWrong(students().filter(u => inList(u, [c])));
  if (!ids.length) { $('#mpMsg').textContent = '이 반에 쌓인 오답이 없어요.'; return; }
  $('#mpMsg').textContent = `많이 틀린 순으로 ${Math.min(15, ids.length)}문항을 담았어요.`;
  await startWrongRetest(c, ids.slice(0, 15));
}));

function renderAssign() {
  renderAuto();
  renderSheet();
  renderReadingBank();
  const classes = classList();
  $('#classBoxes').innerHTML = classes.length
    ? classes.map(c => `<label class="check box-opt"><input type="checkbox" name="cls" value="${esc(c)}"> ${esc(c)}</label>`).join('')
    : '<p class="muted">분반이 지정된 학생이 없습니다. 학생 관리에서 먼저 학생을 추가하세요.</p>';
  $('#howto').hidden = Backend.shared;
  $('#testList').innerHTML = tests.length ? tests.map(t => {
    const removable = Backend.shared || !t.shared;
    const label = Backend.shared ? '배정됨' : (t.shared ? '전체 배포됨' : '이 기기만');
    return `<li class="item static">
      <div class="tags">${t.classes.map(c => `<span class="tag t">${esc(c)}</span>`).join('')}<span class="tag">${testQs(t).length}문항</span><span class="tag ${!Backend.shared && !t.shared ? 'warn' : ''}">${label}</span></div>
      <div class="side"><button type="button" class="btn line sm" data-load="${esc(t.id)}">불러오기</button>${removable ? `<button type="button" class="btn line sm" data-del-test="${esc(t.id)}">삭제</button>` : ''}</div>
      <div class="txt">${esc(t.title)}</div></li>`;
  }).join('') : '<li class="empty">배정한 시험이 없습니다.</li>';
}

/* ===== 독해 지문 담기 · 올리기 (선생님) ===== */
let rPage = 0, rPrepared = null, rCell = null;   // rCell: 격자에서 고른 { g, k }
const R_KINDS = ['학평', '모고', '수특', '수능', '사설'], R_ROWS = [[1, '예비고1 · 고1 자료'], [2, '예비고2 · 고2 자료'], [3, '예비고3 · 고3 자료'], [0, '학년 미정']];
function renderRGrid() {
  const cnt = {}; rbank.passages.forEach(p => { const c = Reading.sourceCell(p.source), k = `${c.g}|${c.k}`; cnt[k] = (cnt[k] || 0) + 1; });
  const kinds = [...R_KINDS, ...['내신', '기타'].filter(k => R_ROWS.some(([g]) => cnt[`${g}|${k}`]))];
  const rows = R_ROWS.filter(([g]) => g || kinds.some(k => cnt[`0|${k}`]));
  $('#rGrid').innerHTML = rbank.passages.length ? `<thead><tr><th></th>${kinds.map(k => `<th>${k}</th>`).join('')}</tr></thead><tbody>${rows.map(([g, lab]) => `<tr><th>${lab}</th>${kinds.map(k => {
    const n = cnt[`${g}|${k}`] || 0, on = rCell && rCell.g === g && rCell.k === k;
    return `<td><button type="button" data-rcell="${g}|${k}" ${n ? '' : 'disabled'} aria-pressed="${on}">${n || '–'}</button></td>`; }).join('')}</tr>`).join('')}</tbody>` : '';
}
function renderReadingBank() {
  const box = $('#readingBank'); if (!box) return;
  box.hidden = !isTeacher() || !Backend.listReading;
  if (box.hidden) return;
  const ts = $('#rType'), cur = ts.value;
  const used = new Set(rbank.questions.filter(q => !Reading.isGrammar(q)).map(q => q.type));
  ts.innerHTML = '<option value="">유형 전체</option>' + Reading.TYPES.filter(t => used.has(t.name)).map(t => `<option>${esc(t.name)}</option>`).join('');
  ts.value = used.has(cur) ? cur : '';
  const gN = rbank.questions.filter(Reading.isGrammar).length;
  // 분류표 밖 문법 항목: 교재 문법 문항의 topic, 독해 문항의 grammar 태그
  const stray = topicOrder.length ? [...new Set(rbank.questions.flatMap(q => Reading.isGrammar(q) ? [q.topic] : arr(q.grammar)).filter(x => x && !topicOrder.includes(x)))] : [];
  $('#rCount').textContent = `지문 ${rbank.passages.length}개 · 독해 문항 ${rbank.questions.length - gN}개${gN ? ` · 교재 문법 서술형 ${gN}개` : ''}${stray.length ? ` · 분류표에 없는 문법 항목: ${stray.join(', ')}` : ''}`;
  if (rbankErr) { $('#rList').innerHTML = `<li class="empty fail">${esc(rbankErr)} ${rulesOld ? '— 위 안내대로 서버 규칙을 새로 게시해 주세요.' : ''}</li>`; $('#rPager').innerHTML = ''; return; }
  const kw = $('#rSearch').value.trim().toLowerCase(), type = ts.value;
  const qsOf = p => [...rItems.values()].filter(q => q.passage === p.id && (!type || q.type === type));
  renderRGrid();
  const list = rbank.passages.filter(p => {
    if (type && !qsOf(p).length) return false;
    if (rCell) { const c = Reading.sourceCell(p.source); if (c.g !== rCell.g || c.k !== rCell.k) return false; }
    return !kw || [Reading.sourceLabel(p.source), p.card?.topic, p.card?.gist, p.text, ...(p.scope || [])].join(' ').toLowerCase().includes(kw);
  });
  const pages = Math.max(1, Math.ceil(list.length / PAGE)); rPage = Math.min(rPage, pages - 1);
  $('#rList').innerHTML = list.length ? list.slice(rPage * PAGE, rPage * PAGE + PAGE).map(p => {
    const qs = qsOf(p), inCart = qs.filter(q => cart.includes(q.id)).length;
    return `<li class="item static r-item">
      <div class="tags"><span class="tag t">${esc(Reading.sourceLabel(p.source) || p.id)}</span>${p.card?.topic ? `<span class="tag">${esc(p.card.topic)}</span>` : ''}<span class="tag">${qs.length}문항</span></div>
      <div class="side"><button type="button" class="btn ${inCart ? '' : 'line '}sm" data-rcart="${esc(p.id)}" aria-pressed="${!!inCart}" ${qs.length ? '' : 'disabled'}>${inCart ? `${inCart}개 담김 · 빼기` : '담기'}</button></div>
      <div class="txt">${esc(plain(p.text).slice(0, 110))}…</div>
      <details class="r-more"><summary>지문·문항 보기</summary>
        <div class="p-text">${ptext(p.text)}</div>
        <ol class="r-qs">${qs.map(q => `<li><span class="tag t">${esc(q.type)}</span> ${esc(q.prompt)} <span class="muted">${q.format === 'choice' ? `정답 ${Reading.NUM[q.answer - 1]}` : esc(q.fields[0].answers[0])} · ${q.points}점 · ${q.id}</span></li>`).join('')}</ol>
        <button type="button" class="btn line sm" data-rdel="${esc(p.id)}">이 지문과 문항 삭제</button>
      </details></li>`;
  }).join('') : `<li class="empty">${rbank.passages.length ? '조건에 맞는 지문이 없습니다.' : '아직 올린 독해 지문이 없습니다. 아래 <b>독해 문항 올리기</b>로 JSON 파일을 올려 주세요.'}</li>`;
  $('#rPager').innerHTML = pages > 1 ? [...Array(pages).keys()].map(i => `<button type="button" data-rpage="${i}" ${i === rPage ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('') : '';
}
$('#rSearch').addEventListener('input', () => { rPage = 0; renderReadingBank(); });
$('#rType').addEventListener('change', () => { rPage = 0; renderReadingBank(); });
$('#readingBank').addEventListener('click', async e => {
  const pg = e.target.closest('[data-rpage]'), add = e.target.closest('[data-rcart]'), del = e.target.closest('[data-rdel]'), cell = e.target.closest('[data-rcell]');
  if (cell) { const [g, k] = cell.dataset.rcell.split('|'); rCell = rCell && rCell.g === +g && rCell.k === k ? null : { g: +g, k }; rPage = 0; renderReadingBank(); return; }
  if (pg) { rPage = +pg.dataset.rpage; renderReadingBank(); $('#rList').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); return; }
  if (add) {
    const type = $('#rType').value, ids = [...rItems.values()].filter(q => q.passage === add.dataset.rcart && (!type || q.type === type)).map(q => q.id);
    if (ids.some(id => cart.includes(id))) cart = cart.filter(id => !ids.includes(id));
    else {
      const clash = Reading.originClash(cart.map(id => rItems.get(id)).filter(Boolean), ids.map(id => rItems.get(id)));
      if (clash.length) toast(`같은 지문에서 나온 문항이 이미 시험지에 있어 ${clash.length}개는 담지 않았습니다.`, true);
      cart.push(...ids.filter(id => !clash.includes(id)));
    }
    saveCart(); refreshBadges(); renderSheet(); renderReadingBank(); return;
  }
  if (del) {
    const p = rPassages.get(del.dataset.rdel), qs = rbank.questions.filter(q => q.passage === del.dataset.rdel);
    if (!p || !(await ask(`${Reading.sourceLabel(p.source) || p.id} 지문과 문항 ${qs.length}개를 서버에서 지울까요? 이미 배정한 시험지에는 그대로 남습니다.`, '삭제'))) return;
    busy(del, async () => {
      for (const q of qs) await Backend.deleteReading('question', q.id);
      await Backend.deleteReading('passage', p.id);
      rbank.questions = rbank.questions.filter(q => q.passage !== p.id); rbank.passages = rbank.passages.filter(x => x.id !== p.id);
      qs.forEach(q => rItems.delete(q.id)); rPassages.delete(p.id);
      cart = cart.filter(id => !qs.some(q => q.id === id)); saveCart(); refreshBadges(); renderSheet(); renderReadingBank();
    });
  }
});
$('#rFile').addEventListener('change', async e => {
  const f = e.target.files[0]; rPrepared = null; $('#rUpload').hidden = true;
  if (!f) { $('#rCheck').innerHTML = ''; return; }
  let bundle;
  try { bundle = JSON.parse((await f.text()).replace(/^﻿/, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); }
  catch (err) { $('#rCheck').innerHTML = `<p class="fail">JSON 형식이 아닙니다: ${esc(err.message)}</p>`; return; }
  const r = Reading.prepare(bundle, rbank, topicOrder.length ? topicOrder : null);
  const by = {}; r.questions.forEach(q => { const k = Reading.isGrammar(q) ? `문법 ${TYPES[q.type] || q.type}` : q.type; by[k] = (by[k] || 0) + 1; });
  const li = (list, cls) => `<ul class="${cls}">${list.slice(0, 40).map(x => `<li>${esc(x)}</li>`).join('')}${list.length > 40 ? `<li>…외 ${list.length - 40}개</li>` : ''}</ul>`;
  $('#rCheck').innerHTML = r.errors.length
    ? `<p class="fail"><b>오류 ${r.errors.length}개</b> — 고친 뒤 다시 골라 주세요. 아무것도 올라가지 않았습니다.</p>${li(r.errors, 'fail')}`
    : `<p class="pass"><b>검사 통과</b> · 새 문항 ${r.questions.length - r.updated.length}개${r.updated.length ? ` · 고친 문항 ${r.updated.length}개 (같은 자리에 덮어씀)` : ''}</p>
       <p class="muted">${Object.entries(by).map(([t, n]) => `${esc(t)} ${n}`).join(' · ') || '새 문항 없음'}</p>
       ${r.warnings.length ? `<p><b>확인할 점 ${r.warnings.length}개</b> (올리는 데는 지장 없음)</p>${li(r.warnings, 'warn')}` : ''}`;
  if (!r.errors.length && (r.passages.length || r.questions.length)) { rPrepared = r; $('#rUpload').hidden = false; }
});
$('#rUpload').addEventListener('click', e => {
  if (!rPrepared) return;
  const r = rPrepared;
  busy(e.currentTarget, async () => {
    await Backend.saveReading(r);
    const put = (list, xs) => xs.forEach(x => { const i = list.findIndex(y => y.id === x.id); if (i >= 0) list[i] = x; else list.push(x); });
    put(rbank.passages, r.passages); put(rbank.questions, r.questions); addReading(r.passages, r.questions);
    rPrepared = null; $('#rUpload').hidden = true; $('#rFile').value = '';
    $('#rCheck').innerHTML = `<p class="pass">지문 ${r.passages.length}개 · 문항 ${r.questions.length}개를 올렸습니다 (${r.questions[0]?.id || ''}${r.questions.length > 1 ? `~${r.questions[r.questions.length - 1].id}` : ''}).</p>`;
    renderReadingBank(); renderList(); renderAuto();
    if (r.questions.some(Reading.isGrammar)) $('#rCheck').insertAdjacentHTML('beforeend', '<p class="muted">교재 문법 서술형은 문제 찾기와 자동 출제(선생님 화면)에 나옵니다.</p>');
  });
});

const testsJson = () => JSON.stringify(tests.map(({ shared, ...t }) => t), null, 2);
async function reloadTests() { tests = sanitizeTests(await Backend.listTests(), '시험'); }

/* =========================================================
   성적 (선생님)
   ========================================================= */
async function renderResults() {
  $('#resHome').hidden = false; $('#resReport').hidden = true;
  $('#resNote').textContent = Backend.shared
    ? '모든 학생의 결과입니다. 점수는 제출한 답안으로 다시 채점해 보여 줍니다.'
    : '이 기기에서 응시한 학생들의 결과입니다. 학생이 다른 기기로 응시한 결과는 학생 성적표(인쇄/PDF)로 받아 주세요.';
  const cur = $('#resTest').value;
  $('#resTest').innerHTML = tests.length ? tests.map(t => `<option value="${esc(t.id)}">${esc(t.title)} (${t.classes.map(esc).join(', ')})</option>`).join('') : '<option value="">배정한 시험 없음</option>';
  if (tests.some(t => t.id === cur)) $('#resTest').value = cur;
  const t = testById($('#resTest').value);
  if (!t) { $('#resPass').textContent = ''; $('#resOX').innerHTML = ''; $('#resStats').innerHTML = ''; $('#resTable').innerHTML = ''; $('#resItems').innerHTML = '<p class="muted">시험을 먼저 배정하세요.</p>'; return; }
  $('#resTable').innerHTML = '<tbody><tr><td class="muted">불러오는 중…</td></tr></tbody>';
  try { resRows = (await Backend.listResults(t.id)).filter(r => r.user.role === 'student').map(r => ({ user: r.user, result: regrade(r.result) })); }
  catch (e) { $('#resTable').innerHTML = `<tbody><tr><td class="fail">${esc(e.message)}</td></tr></tbody>`; return; }
  if ($('#resTest').value !== t.id) return;   // 그 사이 다른 시험을 고름
  resRows.sort((a, b) => b.result.score - a.result.score);
  const scores = resRows.map(r => r.result.score), max = testQs(t).reduce((s, q) => s + q.points, 0);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : '-';
  $('#resStats').innerHTML = [['응시 인원', resRows.length], ['평균', scores.length ? `${avg}점` : '-', 'hl'], ['최고', scores.length ? `${Math.max(...scores)}점` : '-'], ['만점', `${max}점`]]
    .map(([k, v, c]) => `<div class="stat ${c || ''}">${k}<b>${v}</b></div>`).join('');

  const taken = new Set(resRows.map(r => uidOf(r.user)));
  const missing = students().filter(u => inList(u, t.classes) && !taken.has(uidOf(u)));
  const passed = resRows.filter(r => pct(r.result.score, r.result.max) > PASS).length, whole = resRows.length + missing.length;
  $('#resPass').innerHTML = whole ? `<b>${whole}명</b> 중 <b>${passed}명</b>이 통과했어요 <span class="muted">(학생마다 정답률 ${PASS}%를 넘으면 통과 · 이하는 오답 클리닉${missing.length ? ` · 미응시 ${missing.length}명` : ''})</span>` : '';
  const qsT = testQs(t);
  $('#resOX').innerHTML = resRows.length ? `<thead><tr><th>이름</th>${qsT.map((_, i) => `<th>${i + 1}</th>`).join('')}<th>점수</th></tr></thead><tbody>${resRows.map(r => `<tr><td>${esc(r.user.name)}</td>${qsT.map((_, i) => { const s = r.result.items[i]?.status; return `<td class="${s === 'correct' ? 'o' : s === 'review' ? 'r' : 'x'}">${s === 'correct' ? 'O' : s === 'review' ? '△' : 'X'}</td>`; }).join('')}<td><b>${r.result.score}</b></td></tr>`).join('')}</tbody>` : '';
  $('#resTable').innerHTML = `<thead><tr><th>이름</th><th>분반</th><th>점수</th><th>정답률</th><th>통과</th><th>제출</th><th></th></tr></thead><tbody>
    ${resRows.map((r, i) => `<tr><td>${esc(r.user.name)}</td><td>${esc(r.user.class)}</td><td><b>${r.result.score}</b> / ${r.result.max}</td><td>${pct(r.result.score, r.result.max)}%</td><td>${pct(r.result.score, r.result.max) > PASS ? '<b class="pass-y">통과</b>' : '<span class="pass-n">미통과</span>'}</td>
      <td>${fmtDate(r.result.at)}</td><td><div class="actions"><button type="button" class="btn line sm" data-res-row="${i}">성적표</button><button type="button" class="btn line sm" data-reset-row="${i}">재응시 허용</button></div></td></tr>`).join('')}
    ${missing.map(u => `<tr class="missing"><td>${esc(u.name)}</td><td>${esc(u.class)}</td><td>미응시</td><td></td><td></td><td class="muted">${Backend.shared ? '' : '이 기기 기준'}</td><td></td></tr>`).join('')}
    ${resRows.length + missing.length ? '' : '<tr><td colspan="7" class="muted">대상 학생이 없습니다.</td></tr>'}</tbody>`;

  const ps = testQs(t).map((q, i) => pct(resRows.filter(r => r.result.items[i]?.status === 'correct').length, resRows.length));
  const low3 = new Set(ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]));
  $('#resItems').innerHTML = resRows.length ? testQs(t).map((q, i) => {
    const p = ps[i];
    return `<div class="bar-row${low3.has(i) ? ' low3' : ''}"><span>${i + 1}번 · ${esc(q.topic)}</span><div class="bar"><i style="width:${p}%"></i></div><b>${p}%</b></div>`;
  }).join('') : '<p class="muted">아직 응시한 학생이 없습니다.</p>';
}

/* =========================================================
   우리 반 (선생님): 반 목록 → 과제·학생·성적·관리
   ========================================================= */
let clsSel = '', clsTab = 'tests';
const examDays = () => dbNotices.filter(n => n.tag === '시험일').map(n => ({ ...n, classes: String(n.body || '').replace(/^대상:\s*/, '').split(',').map(x => x.trim()).filter(Boolean) }));
const dDay = d => Math.round((Curriculum.parse(d) - Curriculum.parse(today())) / 864e5);
function clsTree() {
  const grades = gradeList(), groups = groupList();
  // 반 그룹은 학생이 가장 많은 학년 아래에
  const home = g => { const c = {}; students().filter(u => arr(u.groups).includes(g)).forEach(u => { c[u.class] = (c[u.class] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
  const under = {}; groups.forEach(g => { (under[home(g)] ||= []).push(g); });
  return grades.map(g => ({ name: g, kids: under[g] || [] }));
}
function renderClasses() {
  const tree = clsTree(), kw = $('#clsSearch').value.trim();
  const n = c => students().filter(u => inList(u, [c])).length;
  const hit = c => !kw || c.includes(kw) || students().some(u => inList(u, [c]) && u.name.includes(kw));
  const sch = schoolList().map(s => '학교:' + s);
  if (!clsSel || ![...classList(), ...sch].includes(clsSel)) clsSel = tree[0]?.name || '';
  $('#clsTree').innerHTML = tree.filter(t => hit(t.name) || t.kids.some(hit)).map(t => `<li><button type="button" class="ct-g${clsSel === t.name ? ' on' : ''}" data-cls="${esc(t.name)}">${esc(t.name)} <small>${n(t.name)}</small></button>
    ${t.kids.filter(k => hit(k) || hit(t.name)).length ? `<ul>${t.kids.filter(k => hit(k) || hit(t.name)).map(k => `<li><button type="button" class="ct-k${clsSel === k ? ' on' : ''}" data-cls="${esc(k)}">${esc(k)} <small>${n(k)}</small></button></li>`).join('')}</ul>` : ''}</li>`).join('')
    || '<li class="muted">학생 관리에서 학생을 먼저 추가하세요.</li>';
  const shown = sch.filter(s => hit(s) || hit(s.slice(3)));
  if (shown.length) $('#clsTree').insertAdjacentHTML('beforeend', `<li class="ct-sec">학교</li>${shown.map(s => `<li><button type="button" class="ct-k ct-s${clsSel === s ? ' on' : ''}" data-cls="${esc(s)}">${esc(s.slice(3))} <small>${n(s)}</small></button></li>`).join('')}`);
  const c = clsSel, isSch = c.startsWith('학교:'), mem = students().filter(u => inList(u, [c]));
  const ts = isSch ? tests.filter(t => mem.some(u => inList(u, t.classes))) : tests.filter(t => t.classes.includes(c));
  $('#clsName').textContent = isSch ? `${c.slice(3)} 학생` : (c || '반 없음');
  const ex = examDays().filter(x => x.classes.includes(c) && dDay(x.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  $('#clsSub').innerHTML = c ? `${isSch ? `${esc(sortKo([...new Set(mem.map(u => u.class))]).join('·'))} · ` : ''}학생 ${mem.length}명 · ${isSch ? '이 학생들이 받은' : '배정한'} 시험 ${ts.length}개${ex ? ` · <b>${esc(ex.title)} D-${dDay(ex.date) || 'DAY'}</b>` : ''}` : '';
  document.querySelectorAll('#clsTabs [data-ctab]').forEach(b => b.setAttribute('aria-selected', b.dataset.ctab === clsTab));
  renderClsWrong(c, mem);
  renderClsBody(c, mem, ts);
}
// 쌓인 오답: 이 반 학생들이 틀린 문제를 많이 틀린 순으로
async function classWrong(mem) {
  const atts = await Promise.all(mem.map(async u => { const ch = attCache.get(uidOf(u)); if (ch && Date.now() - ch.at < 60000) return ch.a; const a = await Backend.attemptsOf(uidOf(u)).catch(() => ({})); attCache.set(uidOf(u), { at: Date.now(), a }); return a; }));
  const w = {}; atts.forEach(a => Object.entries(a || {}).forEach(([id, x]) => { if (id[0] !== '_' && x && x.status && x.status !== 'correct' && byId(id) && byId(id).kind !== 'reading') w[id] = (w[id] || 0) + 1; }));
  return { ids: Object.keys(w).sort((a, b) => w[b] - w[a]), w, atts };
}
async function renderClsWrong(c, mem) {
  const box = $('#clsWrong'); if (!c || !mem.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="cw-in muted">쌓인 오답을 세는 중…</div>';
  const { ids, w } = await classWrong(mem); if (clsSel !== c) return;
  const top = ids.slice(0, 15), many = ids.filter(id => w[id] >= 2).length;
  box.innerHTML = ids.length ? `<div class="cw-in"><div><b>쌓인 오답 ${ids.length}문항</b> <span class="muted">${many ? `2명 이상 틀린 문제 ${many}개 · ` : ''}많이 틀린 순으로 ${top.length}문항</span></div>
    <button type="button" class="btn sm" data-cls-retest="${esc(top.join(','))}">오답 다시 풀기 시험지 만들기 →</button></div>` : '<div class="cw-in muted">이 반에 쌓인 오답이 없어요.</div>';
}
function renderClsBody(c, mem, ts) {
  const el = $('#clsBody');
  if (!c) { el.innerHTML = ''; return; }
  if (clsTab === 'tests') {
    const cs = courses.filter(x => x.classes.includes(c));
    el.innerHTML = `${cs.length ? `<h3 class="sub">강좌</h3><ul class="cls-list">${cs.map(x => `<li><b>${esc(x.name)}</b><span class="muted">${x.sessions.length}회 · ${esc(x.sessions[0]?.date || '')} ~ ${esc(x.sessions[x.sessions.length - 1]?.date || '')}</span><a class="btn line sm" href="#courses">강좌 관리</a></li>`).join('')}</ul>` : ''}
      <h3 class="sub">배정한 시험</h3><ul class="cls-list">${ts.slice().sort((a, b) => String(b.created).localeCompare(String(a.created))).map(t => `<li><b>${esc(t.title)}</b><span class="muted">${esc(t.created || '')} · ${testQs(t).length}문항</span><button type="button" class="btn line sm" data-cls-res="${esc(t.id)}">성적 보기</button></li>`).join('') || '<li class="muted">아직 이 반에 배정한 시험이 없어요. 관리 탭의 자동 출제로 시작해 보세요.</li>'}</ul>`;
  } else if (clsTab === 'students') {
    el.innerHTML = `<div class="scroll"><table class="tbl"><thead><tr><th>아이디</th><th>이름</th><th>학년</th><th>반 그룹</th><th>푼 문제</th><th>정답률</th></tr></thead><tbody>${mem.map(u => { const a = attCache.get(uidOf(u))?.a || {}, v = Object.entries(a).filter(([k, x]) => k[0] !== '_' && x && typeof x === 'object' && byId(k)), ok = v.filter(([, x]) => x.status === 'correct').length;
      return `<tr><td>${esc(u.id)}</td><td>${esc(u.name)}</td><td>${esc(u.class)}</td><td>${arr(u.groups).map(g => `<span class="tag">${esc(g)}</span>`).join(' ')}</td><td>${v.length}</td><td>${v.length ? `<b class="${pct(ok, v.length) < 60 ? 'low' : ''}">${pct(ok, v.length)}%</b>` : '-'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">학생이 없습니다.</td></tr>'}</tbody></table></div>
      <p class="muted small">학생 추가·반 변경·퇴원은 <a href="#students">학생 관리</a>에서 합니다.</p>`;
  } else if (clsTab === 'scores') {
    el.innerHTML = '<p class="muted">불러오는 중…</p>';
    (async () => {
      const rows = await Promise.all(ts.slice(-8).reverse().map(async t => { const rs = (await Backend.listResults(t.id).catch(() => [])).filter(r => r.user.role === 'student' && inList(r.user, [c])).map(r => regrade(r.result));
        const max = testQs(t).reduce((s, q) => s + q.points, 0), avg = rs.length ? Math.round(rs.reduce((a, r) => a + r.score, 0) / rs.length * 10) / 10 : null;
        return `<tr><td><b>${esc(t.title)}</b><br><span class="muted">${esc(t.created || '')}</span></td><td>${rs.length} / ${mem.length}</td><td>${avg == null ? '-' : `${avg} / ${max}`}</td><td>${rs.filter(r => pct(r.score, r.max) > PASS).length}명</td><td><button type="button" class="btn line sm" data-cls-res="${esc(t.id)}">자세히</button></td></tr>`; }));
      if (clsSel !== c || clsTab !== 'scores') return;
      el.innerHTML = `<div class="scroll"><table class="tbl"><thead><tr><th>시험</th><th>응시</th><th>평균</th><th>통과(${PASS}% 초과)</th><th></th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="5" class="muted">배정한 시험이 없습니다.</td></tr>'}</tbody></table></div>`;
    })();
  } else {
    const ex = examDays().filter(x => x.classes.includes(c)).sort((a, b) => a.date.localeCompare(b.date));
    el.innerHTML = `<div class="cls-manage">
      <div><h3 class="sub">시험지 만들기</h3><div class="actions">${c.startsWith('학교:') ? '<span class="muted">학교 목록에서는 시험 날짜만 관리해요. 출제는 학년·반 그룹에서 해 주세요.</span>' : `<button type="button" class="btn sm" data-cls-auto="${esc(c)}">이 반으로 자동 출제</button>`}<a class="btn line sm" href="#courses">강좌 만들기</a></div></div>
      <div><h3 class="sub">학교 시험 날짜 <span class="muted">(학생 첫 화면에 D-day로 보여요)</span></h3>
        <ul class="cls-list">${ex.map(x => `<li><b>${esc(x.title)}</b><span class="muted">${esc(x.date)} · ${dDay(x.date) >= 0 ? `D-${dDay(x.date) || 'DAY'}` : '지남'}</span><button type="button" class="btn line sm" data-del-notice2="${esc(x.id)}">삭제</button></li>`).join('') || '<li class="muted">등록된 날짜가 없어요.</li>'}</ul>
        <form id="exForm" class="ex-form"><input id="exTitle" maxlength="60" required placeholder="예: 치악고 1학기 중간고사"><input id="exDate" type="date" required><button type="submit" class="btn line sm">추가</button></form></div></div>`;
  }
}
$('#clsSearch').addEventListener('input', renderClasses);
$('#view-classes').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cls) { clsSel = b.dataset.cls; renderClasses(); return; }
  if (b.dataset.ctab) { clsTab = b.dataset.ctab; renderClasses(); return; }
  if (b.dataset.clsRes) { location.hash = '#results'; setTimeout(() => { $('#resTest').value = b.dataset.clsRes; renderResults(); }, 0); return; }
  if (b.dataset.clsAuto) { location.hash = '#assign'; setTimeout(() => { $('#atClass').value = b.dataset.clsAuto; renderAuto(); $('#autoCard').open = true; $('#autoCard').scrollIntoView({ block: 'start' }); }, 0); return; }
  if (b.dataset.clsRetest) { await startWrongRetest(clsSel, b.dataset.clsRetest.split(',')); return; }
  if (b.dataset.delNotice2) {
    if (!(await ask('이 시험 날짜를 지울까요?', '삭제'))) return;
    busy(b, async () => { await Backend.deleteNotice(b.dataset.delNotice2); dbNotices = dbNotices.filter(n => n.id !== b.dataset.delNotice2); renderClasses(); });
  }
});
$('#view-classes').addEventListener('submit', e => {
  if (e.target.id !== 'exForm') return; e.preventDefault();
  const title = $('#exTitle').value.trim(), date = $('#exDate').value;
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const n = { id: 'x' + Date.now().toString(36), date, tag: '시험일', title, body: `대상: ${clsSel}` };
  busy(e.submitter, async () => { await Backend.saveNotice(n); dbNotices.push(n); toast('시험 날짜를 추가했어요.'); renderClasses(); });
});
async function startWrongRetest(cls, ids) {
  ids = ids.filter(byId);
  if (!ids.length) return;
  if (cart.length && !(await ask(`지금 담긴 ${cart.length}문항을 오답 재시험 문항으로 바꿀까요?`, '바꾸기'))) return;
  cart = ids; saveCart(); refreshBadges();
  location.hash = '#assign';
  setTimeout(() => { $("#sheetTitle").value = `${cls.replace(/^학교:/, "")} 오답 다시 풀기`; renderSheet(); document.querySelectorAll('#classBoxes input').forEach(x => { x.checked = x.value === cls; }); }, 0);
}

/* =========================================================
   학생 관리 (선생님)
   ========================================================= */
const stuStat = {};   // 학생별 푼 문제·정답률 (학생 관리 화면을 열 때 한 번 불러옴)
let stuEdit = null;   // 반 수정 중인 학생 uid
function renderStudents() {
  if (Date.now() - (renderStudents.t || 0) > 60000) { Object.keys(stuStat).forEach(k => delete stuStat[k]); renderStudents.t = Date.now(); }   // 1분 지나면 새로 불러옴
  $('#stuNote').textContent = Backend.mode === 'firebase'
    ? '아이디는 분반이 예비고1~3이면 ep101·ep201·ep301처럼 학년별로, 그 밖에는 enpeak001부터 붙습니다. 처음 비밀번호는 모두 1111이에요. 분반·반 그룹 변경과 퇴원은 표의 [수정]에서 합니다.'
    : '로컬 모드에서는 화면에서 계정을 만들 수 없습니다. 명단을 tools/roster.js로 넣거나 서버 모드로 바꾸세요.';
  $('#stuForm').hidden = Backend.mode !== 'firebase';
  const classes = classList(), cur = $('#stuClass').value, left = allStudents().filter(u => u.class === LEFT);
  $('#stuClass').innerHTML = '<option value="">분반 전체</option>' + classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')
    + (left.length ? `<option value="${LEFT}">퇴원 (${left.length}명)</option>` : '');
  $('#stuClass').value = classes.includes(cur) || (cur === LEFT && left.length) ? cur : '';
  const f = $('#stuClass').value;
  const list = f === LEFT ? left : students().filter(u => !f || inList(u, [f]));
  renderStuGroups();
  $('#stuCount').textContent = `${list.length}명`;
  const cell = u => { const st = stuStat[uidOf(u)]; return st ? [st.n, st.n ? `<b class="${st.p < 60 ? 'low' : st.p >= 80 ? 'hi' : ''}">${st.p}%</b>` : '-'] : ['…', '…']; };
  $('#stuTable').innerHTML = `<thead><tr><th>아이디</th><th>이름</th><th>분반</th><th>학교</th><th>반 그룹</th><th>푼 문제</th><th>정답률</th><th></th></tr></thead><tbody>
    ${list.map(u => { const [n, p] = cell(u); return stuEdit === uidOf(u)
      ? `<tr class="stu-edit"><td colspan="8">${stuEditHTML(u)}</td></tr>`
      : `<tr><td>${esc(u.id)}</td><td>${esc(u.name)}</td><td>${esc(u.class)}</td><td data-label="학교">${esc(u.school || '')}</td><td data-label="반 그룹">${arr(u.groups).map(g => `<span class="tag">${esc(g)}</span>`).join(' ')}</td><td data-label="푼 문제">${n}</td><td data-label="정답률">${p}</td>
         <td><div class="actions"><button type="button" class="btn line sm" data-ana="${esc(uidOf(u))}">분석표</button>${Backend.updateStudent ? `<button type="button" class="btn line sm" data-stu-edit="${esc(uidOf(u))}">수정</button>` : ''}</div></td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">학생이 없습니다.</td></tr>'}</tbody>
    <datalist id="schoolOpts">${schoolList().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <datalist id="gradeOpts">${[...new Set(['예비고1', '예비고2', '예비고3', ...gradeList()])].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
  const done = list.map(u => stuStat[uidOf(u)]).filter(st => st && st.n);
  if (done.length) $('#stuCount').textContent = `${list.length}명 · 평균 정답률 ${Math.round(done.reduce((a, st) => a + st.p, 0) / done.length)}%`;
  const need = list.filter(u => !stuStat[uidOf(u)]);
  if (need.length && !renderStudents.loading) {
    renderStudents.loading = true;
    Promise.all(need.map(async u => {
      const a = await Backend.attemptsOf(uidOf(u)).catch(() => ({}));
      const v = Object.entries(a).filter(([k, x]) => k[0] !== '_' && x && typeof x === 'object');
      stuStat[uidOf(u)] = { n: v.length, p: pct(v.filter(([, x]) => x.status === 'correct').length, v.length) };
    })).finally(() => { renderStudents.loading = false; if (!$('#view-students').hidden) renderStudents(); });
  }
  $('#newAccounts').hidden = !newAccounts.length;
  $('#newTable').innerHTML = `<thead><tr><th>아이디</th><th>비밀번호</th><th>이름</th><th>분반</th></tr></thead><tbody>
    ${newAccounts.map(a => `<tr><td>${esc(a.loginId)}</td><td><b>${esc(a.password)}</b></td><td>${esc(a.name)}</td><td>${esc(a.class)}</td></tr>`).join('')}</tbody>`;
  $('#accountSheet').innerHTML = newAccounts.map(a => `<div class="acc"><b>${esc(a.name)}</b> <small>${esc(a.class)}</small>
    <dl><dt>아이디</dt><dd>${esc(a.loginId)}</dd><dt>비밀번호</dt><dd>${esc(a.password)}</dd></dl><small>${esc(location.origin + location.pathname)}</small></div>`).join('');
}

// 반 그룹 고르기: 지금 있는 반 그룹은 체크박스로, 새 반은 칸에 쉼표로 적음
const groupBoxes = (name, picked = []) => groupList().map(g => `<label class="check box-opt"><input type="checkbox" name="${name}" value="${esc(g)}"${picked.includes(g) ? ' checked' : ''}> ${esc(g)}</label>`).join('');
function pickedGroups(root, name, extraSel) {
  const g = [...root.querySelectorAll(`input[name="${name}"]:checked`)].map(x => x.value)
    .concat(($(extraSel)?.value || '').split(/[,，]/).map(x => x.trim()));
  return [...new Set(g.filter(Boolean))];
}
const groupsOk = g => g.length <= 12 && g.every(x => x.length <= 40);
function stuEditHTML(u) {
  const out = u.class === LEFT;
  return `<div class="se-grid">
    <div class="se-head"><b>${esc(u.id)}</b> 정보 수정</div>
    <label>이름<input id="seName" value="${esc(u.name)}"></label>
    <label>분반(학년)<input id="seClass" value="${esc(out ? '' : u.class)}" list="gradeOpts" placeholder="예: 예비고2"></label>
    <label>학교<input id="seSchool" value="${esc(u.school || '')}" list="schoolOpts" placeholder="예: 치악고" maxlength="40"></label>
    <fieldset class="se-groups"><legend>반 그룹 <span class="muted">(여러 개 선택)</span></legend>
      <div class="boxes">${groupBoxes('seg', arr(u.groups)) || '<span class="muted">아직 반 그룹이 없어요.</span>'}</div>
      <input id="seNew" placeholder="새 반 그룹 (여러 개는 쉼표로): 예) 수특 D(금)"></fieldset>
    <div class="se-actions"><button type="button" class="btn sm" data-stu-save="${esc(uidOf(u))}">${out ? '복귀 저장' : '저장'}</button>
      <button type="button" class="btn line sm" data-stu-cancel>취소</button>
      ${out ? '' : `<button type="button" class="btn line sm danger" data-stu-leave="${esc(uidOf(u))}">퇴원 처리</button>`}</div></div>`;
}
function renderStuGroups() {
  const box = $('#stuGroups'); if (!box) return;
  const keep = pickedGroups(box, 'stg');
  box.innerHTML = groupBoxes('stg', keep) || '<span class="muted">아직 반 그룹이 없어요. 아래 칸에 적으면 새로 생깁니다.</span>';
}

// "A반, 김민준" / "김민준 A반" / 탭 구분 모두 허용. 셋째 칸부터는 반 그룹: "예비고2, 홍길동, 수특 A(화), 고2 기출 A(화)"
function parseRosterLines(text) {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((l, n) => {
    let parts = l.split(/\s*[,\t]\s*/).filter(Boolean);
    if (parts.length < 2) parts = l.split(/\s+/);
    if (parts.length < 2) return { line: n + 1, error: true };
    let [a, b] = parts;
    const looksClass = s => /반$/.test(s) || /^[A-Za-z0-9]{1,4}$/.test(s);
    if (looksClass(b) && !looksClass(a)) [a, b] = [b, a];
    return { line: n + 1, class: a, name: b, groups: parts.slice(2).flatMap(x => x.split('/')).map(x => x.trim()).filter(Boolean) };
  });
}
// 아이디: 분반이 '예비고1~3'이면 ep101·ep201·ep301처럼 학년별 번호, 아니면 enpeak001부터
function nextLoginIds(classes) {
  const used = new Set(people.map(u => String(u.id)));
  return classes.map(c => {
    const g = String(c).match(/예비고\s*([123])/)?.[1];
    const make = n => (g ? `ep${g}${String(n).padStart(2, '0')}` : `enpeak${String(n).padStart(3, '0')}`);
    let n = 1; while (used.has(make(n))) n++;
    const id = make(n); used.add(id); return id;
  });
}
const START_PW = '1111';   // 학생 처음 비밀번호

/* =========================================================
   문제 등록 (선생님)
   ========================================================= */
function fieldRow() {
  return `<div class="frow">
    <div class="row"><label>칸 이름<input name="fLabel" placeholder="예: 고친 표현"></label>
    <label>정답 <span class="muted">(여러 개는 | 로 구분)</span><input name="fAnswers" required placeholder="where | in which"></label></div>
    <div class="row"><label>필수 포함<input name="fInc" placeholder="if, were"></label>
    <label>사용 금지<input name="fExc" placeholder="because"></label>
    <label>시작 말<input name="fStart"></label>
    <label>최소 단어<input name="fMin" type="number" min="1"></label>
    <label>최대 단어<input name="fMax" type="number" min="1"></label></div>
  </div>`;
}

function buildQuestion(form) {
  const d = new FormData(form), str = n => String(d.get(n) ?? '').trim();
  const split = (s, sep = ',') => String(s || '').split(sep).map(x => x.trim()).filter(Boolean);
  const type = str('type'), words = split(str('words'));
  const fields = [...form.querySelectorAll('.frow')].map(r => {
    const v = n => r.querySelector(`[name=${n}]`).value.trim();
    const checks = [...split(v('fInc')).map(value => ({ type: 'includes', value })), ...split(v('fExc')).map(value => ({ type: 'excludes', value }))];
    if (v('fStart')) checks.push({ type: 'startsWith', value: v('fStart') });
    if (v('fMin') || v('fMax')) checks.push({ type: 'words', min: v('fMin') ? +v('fMin') : null, max: v('fMax') ? +v('fMax') : null });
    if (type === 'arrange' && words.length) checks.push({ type: 'usesAll', value: words });
    const f = { label: v('fLabel') || '답', answers: split(v('fAnswers'), '|') };
    if (checks.length) f.checks = checks;
    return f;
  });
  const q = { id: 'c' + Date.now().toString(36), type, topic: str('topic'), level: +str('level'), points: +str('points') || 1, prompt: str('prompt') };
  if (str('sentence')) q.sentence = str('sentence');
  if (str('korean')) q.korean = str('korean');
  if (type === 'arrange' && words.length) q.words = words;
  const conds = split(str('conditions'), '\n'); if (conds.length) q.conditions = conds;
  q.fields = fields;
  if (str('explanation')) q.explanation = str('explanation');
  return q;
}

// 모범 답안이 자기 조건을 통과하는지 확인 (예: 단어 수 조건과 정답이 어긋나는 실수 방지)
function answerConflict(q) {
  for (const f of q.fields) for (const a of f.answers) {
    const bad = Grader.gradeField(f, a).checks.find(c => !c.pass);
    if (bad) return `정답 "${a}"이(가) 조건 '${bad.label}'에 맞지 않습니다.`;
  }
  return '';
}

const exportJson = () => JSON.stringify(custom.map(({ custom: _, ...q }) => q), null, 2);

function renderCustom() {
  $('#customList').innerHTML = custom.length
    ? custom.map(q => itemHTML(q, { noSel: true, side: `<button type="button" class="btn line sm tryq" data-id="${esc(q.id)}">풀기</button><button type="button" class="btn line sm del" data-id="${esc(q.id)}">삭제</button>` })).join('')
    : '<li class="empty">아직 만든 문제가 없습니다.</li>';
}

async function copyText(text, msgEl, okMsg) {
  try { await navigator.clipboard.writeText(text); msgEl.textContent = okMsg; }
  catch { msgEl.textContent = '복사가 막혀 있습니다. 내려받기를 쓰세요.'; }
}
function download(text, name, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =========================================================
   화면 전환
   ========================================================= */
function refreshBadges() {
  if (!user) return;
  $('#noteCount').textContent = Object.keys(attempts).filter(id => byId(id) && attempts[id].status !== 'correct').length || '';
  $('#cartCount').textContent = cart.filter(byId).length || '';
  $('#examCount').textContent = isTeacher() ? '' : (myTests().filter(t => !results[t.id] && testQs(t).length).length || '');
  $('#tbExam').textContent = $('#examCount').textContent;
  $('#tbNote').textContent = $('#noteCount').textContent;
  $('#tbCart').textContent = $('#cartCount').textContent;
}

function toggleCart(id) {
  cart = cart.includes(id) ? cart.filter(x => x !== id) : [...cart, id];
  saveCart();
  document.querySelectorAll(`.cart[data-id="${CSS.escape(id)}"]`).forEach(b => { const on = cart.includes(id); b.textContent = on ? '담김' : '담기'; b.setAttribute('aria-pressed', on); });
  refreshBadges();
}

function route() {
  if (!user) return;
  let v = location.hash.slice(1);
  if (v === 'test') v = isTeacher() ? 'assign' : 'exam';    // 예전 주소 호환
  if (!VIEWS[user.role].includes(v)) v = isTeacher() ? 'classes' : 'bank';
  if (v !== 'exam' && exam) { saveDraft(); exam = null; }
  ALL_VIEWS.forEach(x => { $('#view-' + x).hidden = x !== v; });
  if (v !== 'students' && (anaUid || wk)) closeAnalysis();
  $('#hero').hidden = v !== 'bank';
  document.querySelectorAll('.tabbar [data-tab]').forEach(a => a.dataset.tab === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.querySelectorAll('.nav a').forEach(a => a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ({ classes: renderClasses, bank: () => { renderHero(); renderList(); }, exam: renderExamHome, notes: renderNotes, assign: renderAssign, courses: renderCourses, results: renderResults, students: renderStudents, admin: renderCustom })[v]();
}

function goSolve(id, from = null) {
  typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = ''; wrongOnly = false;
  fillFilters();
  if (location.hash !== '#bank') history.replaceState(null, '', '#bank');
  currentId = id; route(); select(id, true, from);
}

/* =========================================================
   로그인 · 자동 로그아웃 · 비밀번호 변경
   ========================================================= */
async function enter(profile) {
  user = profile;
  document.body.dataset.auth = 'loading';
  try { await loadUserData(); }
  catch (e) { console.error(e); user = null; await Backend.logout().catch(() => {}); showLogin(e.message || '데이터를 불러오지 못했습니다.'); return; }
  currentId = null; typeFilter = ''; exam = null; newAccounts = [];
  $('#userName').textContent = isTeacher() ? user.name : `${user.class ? `${user.class} ` : ''}${user.name}`;
  $('#pwBtn').hidden = Backend.mode !== 'firebase';
  $('#noteWhere').textContent = Backend.shared ? '기록은 내 계정에 저장되어 어느 기기에서나 이어집니다.' : '기록은 이 기기의 브라우저에만 저장됩니다.';
  document.body.dataset.auth = 'in';
  document.body.dataset.role = user.role;
  lastActive = Date.now();
  fillFilters(); refreshBadges(); route(); renderRulesBanner();
}

function showLogin(msg = '') {
  attCache.clear(); anaUid = null; wk = null; dbNotices = []; Object.keys(stuStat).forEach(k => delete stuStat[k]);
  user = null; attempts = {}; studyLog = {}; resetAt = 0; courses = []; hw = null; custom = []; cart = []; results = {}; drafts = {}; selfTest = null; exam = null; people = []; tests = []; resRows = []; newAccounts = [];
  document.body.dataset.auth = 'out'; delete document.body.dataset.role;
  $('#loginForm').reset();
  try { const last = JSON.parse(localStorage.getItem('gq.lastLogin') || 'null'); if (last) { $('#loginId').value = last.id || ''; $('#keep').checked = !!last.keep; } } catch {}
  $('#loginMsg').textContent = msg;
  setTimeout(() => ($('#loginId').value ? $('#loginPw') : $('#loginId')).focus(), 0);
}

async function logout(msg = '') {
  if (exam) saveDraft();
  await Backend.logout().catch(() => {});
  clearReading();
  history.replaceState(null, '', '#bank');
  showLogin(msg);
}

$('#loginForm').addEventListener('submit', e => {
  e.preventDefault();
  busy(e.submitter || $('#loginForm .btn'), async () => {
    $('#loginMsg').textContent = '';
    let s;
    const id = Auth.fixKeyboard($('#loginId').value.trim()), keep = $('#keep').checked;
    try { localStorage.setItem('gq.lastLogin', JSON.stringify({ id, keep })); } catch {}
    try { s = await Backend.login(id, Auth.fixKeyboard($('#loginPw').value), keep); }
    catch (err) { $('#loginMsg').textContent = err.message; return; }
    if (!s) { $('#loginMsg').textContent = '아이디 또는 비밀번호가 맞지 않습니다.'; $('#loginPw').value = ''; $('#loginPw').focus(); return; }
    await enter(s);
  });
});
$('#logout').addEventListener('click', () => logout());
$('#toAssign').addEventListener('click', () => $('#assignForm').scrollIntoView({ block: 'start', behavior: 'smooth' }));

/* 폰 하단 탭바: 바로 풀기(안 푼 문제 → 틀린 문제 순), MY 시트 */
$('#tbMain').addEventListener('click', () => {
  const qs = all();
  const fresh = qs.filter(q => !attempts[q.id]);
  const wrong = qs.filter(q => attempts[q.id] && attempts[q.id].status !== 'correct');
  const pool = fresh.length ? fresh : wrong.length ? wrong : qs;
  if (!pool.length) return;
  goSolve(pool[Math.floor(Math.random() * pool.length)].id);
  requestAnimationFrame(() => $('#solver').scrollIntoView({ block: 'start' }));
});
const mySheet = $('#mySheet');
const closeMy = () => { mySheet.hidden = true; };
$('#tbMy').addEventListener('click', () => {
  $('#myName').textContent = $('#userName').textContent + (isTeacher() ? '' : '님');
  $('#myDday').innerHTML = $('#dday').innerHTML;
  $('#myPw').hidden = $('#pwBtn').hidden;
  mySheet.hidden = false;
});
$('#myClose').addEventListener('click', closeMy);
mySheet.addEventListener('click', e => { if (e.target === mySheet || e.target.closest('a')) closeMy(); });
$('#myPw').addEventListener('click', () => { closeMy(); $('#pwBtn').click(); });
$('#myOut').addEventListener('click', () => { closeMy(); logout(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !mySheet.hidden) closeMy(); });

// 자리를 비우면 자동 로그아웃 (공용 PC 대비)
let lastActive = Date.now();
['pointerdown', 'keydown', 'scroll'].forEach(ev => addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
setInterval(() => {
  if (user && Backend.idleMinutes && Date.now() - lastActive > Backend.idleMinutes * 60000) logout(`${Backend.idleMinutes}분 동안 사용하지 않아 자동으로 로그아웃했습니다.`);
}, 30000);

$('#pwBtn').addEventListener('click', () => { $('#pwForm').reset(); $('#pwMsg').textContent = ''; $('#pwDialog').hidden = false; $('#pwOld').focus(); });
$('#pwCancel').addEventListener('click', () => { $('#pwDialog').hidden = true; });
$('#pwForm').addEventListener('submit', e => {
  e.preventDefault();
  const n1 = $('#pwNew').value, n2 = $('#pwNew2').value;
  if (n1 !== n2) { $('#pwMsg').textContent = '새 비밀번호가 서로 다릅니다.'; return; }
  if (n1.length < 4) { $('#pwMsg').textContent = '비밀번호는 4자 이상이어야 합니다.'; return; }
  busy(e.submitter, async () => {
    try { await Backend.changePassword($('#pwOld').value, n1); }
    catch (err) { $('#pwMsg').textContent = err.message; return; }
    $('#pwDialog').hidden = true; toast('비밀번호를 바꿨습니다.');
  });
});

addEventListener('gq-save-error', e => toast(`저장하지 못했습니다: ${e.detail?.message || ''} 인터넷 연결을 확인해 주세요.`, true));
// 창을 닫거나 다른 탭으로 갈 때 밀린 저장을 바로 보냄
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Backend.flush().catch(() => {}); });

/* =========================================================
   이벤트
   ========================================================= */
['#q', '#fTopic', '#fLevel'].forEach(s => $(s).addEventListener('input', renderList));
$('#typeTabs').addEventListener('click', e => {
  const t = e.target.closest('.tab'); if (!t) return;
  typeFilter = t.dataset.type;
  document.querySelectorAll('#typeTabs .tab').forEach(b => b.setAttribute('aria-selected', b === t));
  renderList();
});

$('#pager').addEventListener('click', e => {
  const b = e.target.closest('[data-page]'); if (!b || b.disabled) return;
  listPage = +b.dataset.page; renderList();
  $('#list').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
$('#list').addEventListener('click', e => {
  const c = e.target.closest('.cart'); if (c) { toggleCart(c.dataset.id); return; }
  const li = e.target.closest('.item[data-id]'); if (li) select(li.dataset.id);
});
$('#list').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.item[data-id]')) select(e.target.dataset.id); });

$('#solver').addEventListener('submit', e => { e.preventDefault(); submitAnswer(); });
$('#solver').addEventListener('input', e => {
  if (e.target.id === 'ans0' && built.length) { built = []; document.querySelectorAll('#chips .chip').forEach(c => { c.classList.remove('used'); c.disabled = false; }); }
  updateWordCounts($('#solver'));
});
$('#solver').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (chip) { built.push(+chip.dataset.i); syncChips(); return; }
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'undoChip') { built.pop(); syncChips(); }
  else if (t.id === 'resetChip') { built = []; syncChips(); }
  else if (t.id === 'nextQ') nextQuestion();
  else if (t.id === 'retry') { select(currentId, false, similarFrom); $('#solver').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else if (t.id === 'similar') {
    const id = t.dataset.id, from = currentId;
    if (!filtered().some(q => q.id === id)) { typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = ''; wrongOnly = false; fillFilters(); renderList(); }
    select(id, true, from);
  }
  else if (t.id === 'accept' && user?.role === 'teacher') {
    const a = attempts[currentId];
    if (a) { a.status = 'correct'; a.score = a.max; saveAttempts(); }
    t.replaceWith(Object.assign(document.createElement('p'), { className: 'pass', textContent: '맞은 것으로 처리했습니다.' }));
    refreshBadges(); renderHero(); renderList();
  }
});

$('#notesList').addEventListener('click', e => {
  const sim = e.target.closest('.sim'); if (sim) { goSolve(sim.dataset.id, sim.dataset.from); return; }
  const b = e.target.closest('.retry, .item[data-id]'); if (b) goSolve(b.dataset.id);
});
$('#clearRecords').addEventListener('click', async () => {
  if (!(await ask('풀이 기록과 오답노트를 모두 지울까요? 시험 성적표는 지워지지 않지만, 학부모 분석표·주간 리포트의 단원별 정답률은 함께 비워집니다.', '지우기'))) return;
  attempts = {}; studyLog = {}; resetAt = Date.now(); saveAttempts(); renderNotes(); refreshBadges();
});

/* 시험 (학생) */
$('#view-exam').addEventListener('click', async e => {
  const take = e.target.closest('[data-take]'), rep = e.target.closest('[data-report]'), back = e.target.closest('[data-back]');
  if (take) {
    const id = take.dataset.take;
    if (id === 'self-new') {
      if (drafts.self && !(await ask('풀던 내 시험지가 있습니다. 지우고 새로 시작할까요?', '새로 시작'))) return;
      selfTest = { id: 'self', title: `내 시험지 (${today()})`, classes: [], questions: cart.filter(byId) };
      saveSelfTest(); delete drafts.self; saveDrafts(); startExam(selfTest);
    } else if (id === 'self') { if (selfTest) startExam(selfTest); }
    else if (id.startsWith('retest-')) {
      const rt = retests().find(r => r.id === id);
      if (rt && !rtLeft(rt)) startExam(rt);
    }
    else { const t = testById(id); if (t && !results[t.id]) startExam(t); }
    return;
  }
  const cd = e.target.closest('[data-concept]');
  if (cd) {
    const rt = shownRes && retestFor(shownRes.testId), t = cd.dataset.concept;
    if (rt) { rt.read ||= []; if (!rt.read.includes(t)) { rt.read.push(t); saveDrafts(); } }
    if (shownRes) { const y = scrollY; showReport(shownRes, user, $('#examReport'), 'examReport'); scrollTo(0, y); }
    return;
  }
  const sd = e.target.closest('[data-studied]');
  if (sd) {
    const rt = shownRes && retestFor(shownRes.testId), i = +sd.dataset.studied;
    if (rt && !rt.studied.includes(i)) { rt.studied.push(i); saveDrafts(); }
    if (shownRes) { const y = scrollY; showReport(shownRes, user, $('#examReport'), 'examReport'); scrollTo(0, y); }
    return;
  }
  if (rep) { const r = results[rep.dataset.report]; if (r) showReport(r, user, $('#examReport'), 'examReport'); return; }
  if (back) { renderExamHome(); return; }
  if (e.target.closest('[data-print]')) { try { window.print(); } catch {} return; }
  const simT = e.target.closest('[data-similar-topic]'); if (simT) { goSolve(simT.dataset.similarTopic); return; }
  if (!exam) return;
  const t = e.target.closest('button'); if (!t) return;
  const chip = t.closest('.chip');
  if (chip) { const qi = +chip.closest('[data-chips]').dataset.chips; (exam.built[qi] ||= []).push(+chip.dataset.i); syncExamChips(qi); return; }
  if (t.dataset.undo) { exam.built[+t.dataset.undo]?.pop(); syncExamChips(+t.dataset.undo); }
  else if (t.dataset.reset) { exam.built[+t.dataset.reset] = []; syncExamChips(+t.dataset.reset); }
  else if (t.id === 'submitExam' || t.id === 'submitExam2') submitExam(t);
  else if (t.id === 'leaveExam') { saveDraft(); renderExamHome(); scrollTo(0, 0); }
  else if (t.dataset.goq) { const el = document.querySelector(`#examTake .xq[data-qi="${t.dataset.goq}"]`); if (el) { const y = el.getBoundingClientRect().top + scrollY - ($('.exam-bar')?.offsetHeight || 0) - 110; scrollTo({ top: y, behavior: calm() ? 'auto' : 'smooth' }); } }
  else if (t.dataset.later) { const i = +t.dataset.later; exam.later.has(i) ? exam.later.delete(i) : exam.later.add(i); t.setAttribute('aria-pressed', exam.later.has(i)); t.textContent = exam.later.has(i) ? '★ 나중에 보기' : '☆ 나중에 보기'; updateProgress(); }
  else if (t.dataset.strike) { const c = t.closest('.choice'); c.classList.toggle('struck'); t.setAttribute('aria-pressed', c.classList.contains('struck')); }
});
$('#view-exam').addEventListener('input', e => {
  if (!exam) return;
  const m = (e.target.type === 'radio' ? e.target.name : e.target.id).match(/^x(\d+)_(\d+)$/); if (!m) return;
  const qi = +m[1], fi = +m[2];
  exam.answers[qi][fi] = e.target.value;
  if (fi === 0 && exam.built[qi]?.length) { exam.built[qi] = []; document.querySelectorAll(`[data-chips="${qi}"] .chip`).forEach(c => { c.classList.remove('used'); c.disabled = false; }); }
  updateWordCounts(e.target.closest('.xq')); updateProgress(); saveDraft();
});
$('#view-exam').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.item[data-report]')) e.target.click(); });

/* 시험 출제 (선생님) */
$('#showKey').addEventListener('change', renderSheet);
$('#keyPage').addEventListener('change', renderSheet);
$('#sheetList').addEventListener('click', e => {
  const b = e.target.closest('.rm'); if (b) { toggleCart(b.dataset.id); renderSheet(); return; }
  const s = e.target.closest('[data-swap]'); if (!s) return;
  const n = Autotest.swap(all(), cart, s.dataset.swap, { exclude: autoLast?.exclude, types: autoLast?.types, seed: s.dataset.swap + Date.now() });
  if (!n) { toast('같은 단원에 바꿀 문제가 없어요.', true); return; }
  cart = cart.map(id => (id === s.dataset.swap ? n : id)); saveCart(); renderSheet();
});
$('#clearCart').addEventListener('click', () => { cart = []; saveCart(); refreshBadges(); renderSheet(); });
$('#printBtn').addEventListener('click', () => { $('#paperTitle').textContent = $('#sheetTitle').value.trim() || '문법 서술형 평가'; try { window.print(); } catch {} });
/* 내보내기: 시험지를 한글·워드에서 열리는 .doc 파일로 (서식은 거기서 자유롭게 고침) */
$('#exportDoc').addEventListener('click', () => {
  if (!cart.length) { toast('담은 문제가 없습니다.', true); return; }
  renderSheet();
  const title = $('#sheetTitle').value.trim() || '문법 서술형 평가';
  const strip = el => { const c = el.cloneNode(true); c.querySelectorAll('.no-print, .rm-wrap, button, img, summary').forEach(x => x.remove()); return c.innerHTML; };
  const key = $('#keyPage').checked ? `<br style="page-break-before:always"><h2>${esc(title)} · 정답 및 해설</h2><ol>${strip($('#keySheet .key-list') || document.createElement('ol'))}</ol>` : '';
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:'맑은 고딕','Malgun Gothic',sans-serif;font-size:10pt;line-height:1.5}h1{font-size:16pt;text-align:center;margin:0 0 4pt}h2{font-size:13pt}
.meta{text-align:center;margin-bottom:12pt}ol{padding-left:18pt}li{margin:0 0 12pt}.box,.p-display,.p-text{border:1px solid #999;padding:6pt 8pt;margin:4pt 0;font-family:'Times New Roman',serif;font-size:11pt;text-align:justify}
.p-given{border-bottom:1px dashed #999;padding-bottom:6pt;margin-bottom:6pt}.q-code,.muted{color:#777;font-size:8.5pt}.choices,.p-choices{margin:4pt 0 0 6pt}.p-block{list-style:none;margin-left:-18pt}</style></head>
<body><h1>${esc(title)}</h1><p class="meta">반 ______ &nbsp; 번호 ____ &nbsp; 이름 __________ &nbsp; 점수 ______ / ${esc($('#sheetTotal').textContent)}점</p>
<ol>${strip($('#sheetList'))}</ol>${key}</body></html>`;
  saveBlob(new Blob(['﻿', html], { type: 'application/msword' }), `${title.replace(/[\\/:*?"<>|]/g, '_')}_${today()}.doc`);
  toast('내보냈습니다. 받은 파일을 한글이나 워드로 열어 고치면 됩니다.');
});
/* 독해 자료 전체 백업 (선생님 전용 — 서버에서 받은 지문·문항 그대로) */
$('#rExport').addEventListener('click', () => {
  if (!rbank.passages.length && !rbank.questions.length) { toast(rbankErr || '받아 둔 독해 자료가 없습니다. 잠시 뒤 다시 눌러 주세요.', true); return; }
  const data = { exportedAt: new Date().toISOString(), passages: rbank.passages, questions: rbank.questions };
  saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `독해자료_백업_${today()}.json`);
  toast(`지문 ${rbank.passages.length}개 · 문항 ${rbank.questions.length}개를 내보냈습니다.`);
});
$('#assignForm').addEventListener('submit', e => {
  e.preventDefault();
  const classes = [...e.target.querySelectorAll('[name=cls]:checked')].map(c => c.value);
  const questions = cart.filter(byId);
  if (!questions.length) { $('#assignMsg').textContent = '먼저 문제를 담아 주세요.'; return; }
  if (!classes.length) { $('#assignMsg').textContent = '배정할 분반을 골라 주세요.'; return; }
  const t = { id: 't' + Date.now().toString(36), title: $('#sheetTitle').value.trim() || '문법 서술형 평가', classes, questions, created: today() };
  busy(e.submitter, async () => {
    // 독해 문항이 있으면 그 시험의 지문 묶음을 먼저 올림 (학생은 이 묶음만 읽을 수 있음)
    if (questions.some(isR) && Backend.savePack) await Backend.savePack(t.id, Reading.makePack(questions, rbank));
    await Backend.saveTest(t); await reloadTests();
    renderAssign();
    $('#assignMsg').textContent = `${classes.join(', ')}에 '${t.title}'(${questions.length}문항)을 배정했습니다.${Backend.shared ? ' 학생들이 바로 응시할 수 있어요.' : ' 이 기기에서 바로 응시할 수 있어요.'}`;
  });
});
$('#testList').addEventListener('click', async e => {
  const load = e.target.closest('[data-load]'), del = e.target.closest('[data-del-test]');
  if (load) {
    const t = testById(load.dataset.load); if (!t) return;
    cart = testQs(t).map(q => q.id); saveCart(); $('#sheetTitle').value = t.title; refreshBadges(); renderAssign();
    $('#assignMsg').textContent = `'${t.title}'을 시험지로 불러왔습니다.`;
  }
  if (del) {
    const t = testById(del.dataset.delTest);
    if (!t || !(await ask(`'${t.title}' 배정을 지울까요? 이미 제출된 성적은 남습니다.`, '삭제'))) return;
    busy(del, async () => { await Backend.deleteTest(t.id); if (t.questions.some(isR) && Backend.deletePack) await Backend.deletePack(t.id); await reloadTests(); renderAssign(); });
  }
});
$('#copyTests').addEventListener('click', () => copyText(testsJson(), $('#testsMsg'), `시험 ${tests.length}개를 복사했습니다. data/tests.json 내용을 통째로 이것으로 바꾸세요.`));
$('#dlTests').addEventListener('click', () => download(testsJson(), 'tests.json'));

/* 성적 (선생님) */
$('#resTest').addEventListener('change', renderResults);
$('#view-results').addEventListener('click', async e => {
  const row = e.target.closest('[data-res-row]'), reset = e.target.closest('[data-reset-row]');
  if (row) { const r = resRows[+row.dataset.resRow]; if (r) showReport(r.result, r.user, $('#resReport'), 'resReport'); return; }
  if (reset) {
    const r = resRows[+reset.dataset.resetRow]; if (!r) return;
    if (!(await ask(`${r.user.name} 학생의 '${r.result.title}' 결과를 지우고 다시 응시하게 할까요? 지운 결과는 되돌릴 수 없습니다.`, '재응시 허용'))) return;
    busy(reset, async () => { await Backend.resetResult(r.result.testId, uidOf(r.user)); toast('재응시를 허용했습니다.'); await renderResults(); });
    return;
  }
  if (e.target.closest('[data-back]')) { renderResults(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-print]')) { try { window.print(); } catch {} }
});

/* 학생 관리 (선생님) */
$('#stuClass').addEventListener('change', renderStudents);
$('#stuForm').addEventListener('submit', e => {
  e.preventDefault();
  const rows = parseRosterLines($('#stuInput').value);
  const bad = rows.filter(r => r.error || !r.name || !r.class);
  if (!rows.length) { $('#stuMsg').textContent = '명단을 입력하세요.'; return; }
  if (bad.length) { $('#stuMsg').textContent = `${bad.map(b => b.line).join(', ')}번째 줄을 확인하세요. 한 줄에 "분반, 이름" 형식입니다.`; return; }
  const common = pickedGroups($('#stuForm'), 'stg', '#stuNewGroups');
  rows.forEach(r => { r.groups = [...new Set([...common, ...r.groups])]; });
  const over = rows.find(r => !groupsOk(r.groups));
  if (over) { $('#stuMsg').textContent = `${over.line}번째 줄: 반 그룹은 12개까지, 하나에 40자까지예요.`; return; }
  busy(e.submitter, async () => {
    people = await Backend.listUsers();   // 번호가 겹치지 않게 최신 목록으로
    const key = (n, c) => `${n}\u0000${c}`, have = new Set(allStudents().map(u => key(u.name, u.class)));
    const dup = [], fresh = [];
    for (const r of rows) { if (have.has(key(r.name, r.class))) dup.push(r); else { have.add(key(r.name, r.class)); fresh.push(r); } }
    const ids = nextLoginIds(fresh.map(r => r.class));
    const list = fresh.map((r, i) => ({ loginId: ids[i], password: START_PW, name: r.name, class: r.class, groups: r.groups }));
    const done = list.length ? await Backend.createStudents(list) : [];
    const ok = done.filter(d => d.ok), fail = done.filter(d => !d.ok);
    newAccounts = [...ok, ...newAccounts];
    people = await Backend.listUsers();
    $('#stuInput').value = fail.map(f => [f.class, f.name, ...arr(f.groups)].join(', ')).join('\n');
    if (!fail.length) { $('#stuNewGroups').value = ''; $('#stuForm').querySelectorAll('input[name="stg"]').forEach(x => { x.checked = false; }); }
    $('#stuMsg').textContent = `${ok.length}명 만들었습니다.${dup.length ? ` 이미 있는 학생 ${dup.length}명은 건너뜀: ${dup.map(d => `${d.name}(${d.class})`).join(', ')}.` : ''}${fail.length ? ` 실패 ${fail.length}명: ${fail.map(f => `${f.name}(${f.error})`).join(', ')}` : ''}`;
    renderStudents();
  });
});
/* 학부모용 개인 학습 분석표 (ISL 개인진단 분석표·학습단원별 성취도 벤치마킹) */
let anaUid = null, anaDays = 30;
const anaBar = (p, cls, mark) => `<div class="ana-bar${mark ? ' ' + mark : ''}"><i style="width:${p ?? 0}%"></i>${cls != null ? `<s style="left:${cls}%" title="반 평균 ${cls}%"></s>` : ''}</div>`;
async function openAnalysis(uid, days = anaDays) {
  const u = allStudents().find(x => uidOf(x) === uid); if (!u) return;
  anaUid = uid; anaDays = days;
  const box = $('#anaSheet'); box.hidden = false; $('#view-students').classList.add('ana-open');
  box.innerHTML = '<p class="muted ana-loading">분석표를 만드는 중…</p>'; scrollTo(0, 0);
  const to = Date.now(), from = days ? to - days * 864e5 : 0;
  const [results, attempts, cls] = await Promise.all([
    Backend.resultsOfUser ? Backend.resultsOfUser(uid).catch(() => []) : [],
    Backend.attemptsOf(uid).catch(() => ({})),
    u.class ? classAttempts(u.class).catch(() => []) : []]);
  if (anaUid !== uid) return;
  const d = Analysis.build({ results: results.map(regrade), attempts, classAttempts: cls.length ? cls : [], qById: byId, order: topicOrder, units: taxUnits, from, to });
  const fmt = t => { const x = new Date(t); return `${x.getFullYear()}.${String(x.getMonth() + 1).padStart(2, '0')}.${String(x.getDate()).padStart(2, '0')}`; };
  const kpi = d.kpi, n = v => v == null ? '–' : v;
  // A4 한 장: 시험은 최근 14회, 문법은 대단원(최대 12줄)으로 묶고 단원 안의 약한 항목만 이름을 붙임
  const T_MAX = 14;
  const tShow = d.tests.slice(-T_MAX), tHid = d.tests.length - tShow.length;
  const acc = d.topics.length ? Math.round(d.topics.reduce((a, t) => a + t.c, 0) / Math.max(1, kpi.solved) * 100) : null;
  const names = xs => xs.map(u => `${esc(u.unit)} <small>${u.p}%${u.weakTopics?.length && u.mark === 'weak' ? ` · ${u.weakTopics.slice(0, 2).map(esc).join(', ')}` : ''}</small>`).join(', ');
  box.innerHTML = `<div class="ana-tools no-print">
      <button type="button" class="btn line sm" id="anaClose">← 학생 목록</button>
      <div class="seg" role="group" aria-label="기간">${[[30, '최근 1개월'], [90, '최근 3개월'], [0, '전체']].map(([v, l]) => `<button type="button" class="${v === days ? 'on' : ''}" data-ana-days="${v}">${l}</button>`).join('')}</div>
      <button type="button" class="btn sm" id="anaPrint">인쇄 / PDF</button></div>
    <article class="ana">
      <header class="ana-head">
        <div class="ana-title"><img src="img/logo.png" alt="엔픽영어" class="ana-logo"><div><h1>개인 학습 분석표</h1><p>고등 영어 · 문법 서술형</p></div></div>
        <dl class="ana-info"><dt>학생</dt><dd><b>${esc(u.name)}</b></dd><dt>분반</dt><dd>${esc(u.class || '-')}</dd><dt>기간</dt><dd>${days ? fmt(from).slice(2) : '처음'} ~ ${fmt(to).slice(2)}</dd><dt>출력</dt><dd>${fmt(to).slice(2)}</dd></dl>
        <table class="ana-sign"><tr><th>선생님</th><th>학부모</th><th>원장</th></tr><tr><td></td><td></td><td></td></tr></table>
      </header>
      <div class="ana-kpi">
        <div><span>시험</span><b>${kpi.tests}<small>회</small></b></div>
        <div><span>평균 정답률</span><b>${n(kpi.avg)}<small>${kpi.avg != null ? '%' : ''}</small></b></div>
        <div><span>최고 · 최저</span><b>${n(kpi.best)}<small>${kpi.best != null ? '%' : ''} / ${n(kpi.worst)}${kpi.worst != null ? '%' : ''}</small></b></div>
        <div><span>푼 문제 · 정답률</span><b>${kpi.solved}<small>문항 · ${n(acc)}${acc != null ? '%' : ''}</small></b></div>
        <div><span>오답 클리닉</span><b>${kpi.retests}<small>회</small></b></div>
      </div>
      <div class="ana-sum">
        <div class="st"><b>강점</b>${d.strong.length ? names(d.strong) : '<span class="muted">아직 없음 (단원당 5문제 이상, 80% 이상)</span>'}</div>
        <div class="wk"><b>보완</b>${d.weak.length ? names(d.weak) : d.weakTopics.length ? `<span>단원은 무난 · 항목만 ${d.weakTopics.map(t => `${esc(t.topic)} <small>${t.p}%</small>`).join(', ')}</span>` : '<span class="muted">60% 미만 단원 없음</span>'}</div>
      </div>
      <div class="ana-cols">
        <section><h2 class="ana-h"><span>1</span>시험별 성취도${tHid ? ` <small>최근 ${T_MAX}회 · 이전 ${tHid}회 생략</small>` : ''}</h2>
          <table class="ana-tbl"><thead><tr><th class="l">시험</th><th>점수</th><th class="w">정답률</th><th title="난이도 하·중·상별 맞은 수">하·중·상</th><th>날짜</th></tr></thead><tbody>
          ${tShow.map(t => `<tr${t.retest ? ' class="rt"' : ''}><td class="l t">${t.retest ? `<i class="ct">클리닉</i>${esc((t.title.match(/^재시험 (\d+)차/) || [])[1] ? `${t.title.match(/^재시험 (\d+)차/)[1]}차 재시험` : t.title)}` : esc(t.title)}</td><td>${t.score}/${t.max}</td><td class="w"><div class="wb">${anaBar(t.p)}<em>${t.p}</em></div></td><td class="lv3">${t.band.map(b => b.t ? `${b.c}/${b.t}` : '–').join(' · ')}</td><td>${fmt(t.at).slice(5)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">이 기간에 본 시험이 없습니다.</td></tr>'}
          </tbody></table></section>
        <section><h2 class="ana-h"><span>2</span>단원별 성취도 <small>${d.topics.length}개 문법 항목을 ${d.units.length}개 단원으로</small></h2>
          <table class="ana-tbl ana-units"><thead><tr><th class="l">단원</th><th>문항</th><th class="w">정답률 <i class="lg">┃반 평균</i></th></tr></thead><tbody>
          ${d.units.map(u => `<tr><td class="l t">${u.mark === 'weak' ? '<b class="wk">보완</b>' : u.mark === 'strong' ? '<b class="st">우수</b>' : ''}<span class="un">${esc(u.unit)}</span>${u.weakTopics.length ? `<small class="wt">▸ ${u.weakTopics.map(esc).join(', ')}</small>` : ''}</td><td>${u.n}</td><td class="w"><div class="wb">${anaBar(u.p, u.cls, u.mark)}<em>${u.p}</em></div></td></tr>`).join('') || '<tr><td colspan="3" class="muted">이 기간에 푼 문제가 없습니다.</td></tr>'}
          </tbody></table></section>
      </div>
      <section class="ana-comment"><h2 class="ana-h"><span>3</span>선생님 의견</h2><p>${esc(Analysis.comment(d, u.name))}</p><div class="ana-lines"></div></section>
      <footer class="ana-foot"><span>정답률은 %. 난이도 하 = 중3·고1, 중 = 고2, 상 = 고3·수능. 클리닉 = 틀린 문제를 같은 문법의 다른 문제로 다시 푼 시험. 단원 우수 80% 이상 · 보완 60% 미만(3문항 이상), ▸ 표시는 단원 안에서 60% 미만인 항목. 정답률은 문항마다 가장 최근 풀이 기준.</span><span>엔픽영어 EN·PEAK</span></footer>
    </article>`;
}
function closeAnalysis() { anaUid = null; wk = null; $('#anaSheet').hidden = true; $('#anaSheet').innerHTML = ''; $('#view-students').classList.remove('ana-open'); }
$('#anaSheet').addEventListener('click', e => {
  const dd = e.target.closest('[data-ana-days]');
  if (wk && wkClick(e)) return;
  if (dd) openAnalysis(anaUid, +dd.dataset.anaDays);
  else if (e.target.closest('#anaClose')) closeAnalysis();
  else if (e.target.closest('#anaPrint')) { document.body.classList.add('print-ana'); print(); setTimeout(() => document.body.classList.remove('print-ana'), 500); }
});
/* 주간 개별 리포트: 반 그룹 학생마다 그 주(월~일) A4 한 장을 정해진 양식으로 자동 작성 → 학생별 PNG(ZIP)·인쇄 */
let wk = null;   // { group, start }
const monday = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };
const wkDefault = () => monday(Date.now() - 864e5);   // 월요일엔 지난주, 그 밖엔 이번 주
const mmdd = t => { const x = new Date(t); return `${x.getMonth() + 1}/${x.getDate()}`; };
const wkDay = t => `${mmdd(t)}(${'일월화수목금토'[new Date(t).getDay()]})`;
const wkNoteKey = (uid, start) => `wkNote:${Curriculum.key(new Date(start))}:${uid}`;
const loadJs = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => no(new Error(src + ' 불러오기 실패')); document.head.appendChild(el); });
function wkNext(u, start) {
  const a = Curriculum.key(new Date(start + 7 * 864e5)), b = Curriculum.key(new Date(start + 14 * 864e5 - 1));
  return courses.filter(c => inList(u, c.classes)).map(c => {
    const ss = (c.sessions || []).filter(x => x.date >= a && x.date <= b); if (!ss.length) return '';
    const tp = [...new Set(ss.flatMap(x => x.q).map(byId).filter(Boolean).map(q => q.topic))].slice(0, 3);
    return `${esc(c.name)}: 과제 ${ss.length}회(${ss.map(x => '일월화수목금토'[Curriculum.parse(x.date).getDay()]).join('·')})${tp.length ? ` · ${tp.map(esc).join(', ')}` : ''}`;
  }).filter(Boolean).join('<br>');
}
function wkPage(u, w, gAvg, start) {
  const k = w.kpi, n = v => v == null ? '–' : v;
  const auto = Analysis.weeklyComment(w, u.name), note = localStorage.getItem(wkNoteKey(uidOf(u), start));
  const flow = t => t.steps.map((p, i) => `<b class="${i === t.steps.length - 1 && (t.state !== 'doing') ? 'ok' : ''}">${p}%</b>`).join(' → ');
  const st = { pass: '<span class="up">통과 ✓</span>', done: '<span class="up">다 맞힘 ✓</span>', doing: '<span class="dn">클리닉 중</span>' };
  const clin = { none: ['클리닉 없음', '80% 넘게 통과'], done: ['✓ 끝남', `${k.rounds}차에 다 맞힘`], doing: ['진행 중', k.rounds ? `${k.rounds}차까지` : '시작 전'], '': ['–', ''] }[k.clinic];
  const dl = d => d == null ? '<td>–</td>' : `<td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${Math.abs(d)}</td>`;
  const has = k.tests || k.solved, end = start + 7 * 864e5 - 1;
  return `<div class="wk-pick no-print"><label><input type="checkbox" data-wk-pick="${esc(uidOf(u))}"${has ? ' checked' : ''}> ${esc(u.name)} 보내기</label>${has ? '' : '<span class="muted">이번 주 기록 없음</span>'}<button type="button" class="btn line sm" data-wk-png="${esc(uidOf(u))}">이 학생 PNG</button></div>
  <article class="ana wk" data-wk-uid="${esc(uidOf(u))}" data-wk-name="${esc(u.name)}" data-wk-class="${esc(u.class || '')}" data-wk-id="${esc(u.id || '')}">
    <header class="ana-head">
      <div class="ana-title"><img src="img/logo.png" alt="엔픽영어" class="ana-logo"><div><h1>주간 학습 리포트</h1><p>고등 영어 · 문법 서술형</p></div></div>
      <dl class="ana-info"><dt>학생</dt><dd><b>${esc(u.name)}</b></dd><dt>분반</dt><dd>${esc(u.class || '-')}</dd><dt>주차</dt><dd><b>${wkDay(start)} ~ ${wkDay(end)}</b></dd><dt>출력</dt><dd>${Curriculum.key(new Date()).slice(2).replace(/-/g, '.')}</dd></dl>
      <table class="ana-sign"><tr><th>선생님</th><th>학부모</th></tr><tr><td></td><td></td></tr></table>
    </header>
    <div class="ana-kpi wk-kpi">
      <div><span>이번 주 시험 · 평균 정답률</span><b>${n(k.avg)}<small>${k.avg != null ? `% · ${k.tests}회${gAvg != null ? ` · 반 평균 ${gAvg}%` : ''}` : ''}</small></b></div>
      <div><span>푼 문제 · 정답률</span><b>${k.solved}<small>문항${k.acc != null ? ` · ${k.acc}%` : ''}</small></b></div>
      <div><span>지난 4주 대비</span><b class="${k.delta > 0 ? 'up' : k.delta < 0 ? 'dn' : ''}">${k.delta == null ? '–' : `${k.delta > 0 ? '▲' : k.delta < 0 ? '▼' : ''} ${Math.abs(k.delta)}`}<small>${k.delta == null ? '' : '%p'}</small></b></div>
      <div><span>오답 클리닉</span><b class="${k.clinic === 'done' || k.clinic === 'none' ? 'up' : k.clinic === 'doing' ? 'dn' : ''}">${clin[0]}<small> ${clin[1]}</small></b></div>
    </div>
    <h2 class="ana-h"><span>1</span>이번 주 시험 <small>첫 점수 → 오답 클리닉 재시험 (다 맞힐 때까지)</small></h2>
    <table class="ana-tbl wk-tests"><thead><tr><th class="l">시험</th><th>점수</th><th>첫 점수 → 클리닉</th><th>결과</th><th>날짜</th></tr></thead><tbody>
    ${w.tests.map(t => `<tr><td class="l t">${t.carried ? '<i class="ct">지난 시험 클리닉</i>' : ''}${esc(t.title)}</td><td>${t.score}/${t.max}</td><td class="flow">${flow(t)}</td><td>${st[t.state]}</td><td>${mmdd(t.at)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">이번 주에 본 시험이 없습니다.</td></tr>'}
    </tbody></table>
    <h2 class="ana-h"><span>2</span>이번 주 단원 <small>막대 = 이번 주 정답률 · 눈금 = 반 평균 · ▲▼ = 지난 4주 대비(%p)</small></h2>
    <table class="ana-tbl ana-units wk-units"><thead><tr><th class="l">단원</th><th>문항</th><th class="w">정답률</th><th>지난 4주</th></tr></thead><tbody>
    ${w.units.map(x => `<tr><td class="l t">${x.mark === 'weak' ? '<b class="wk">보완</b>' : x.mark === 'strong' ? '<b class="st">우수</b>' : ''}<span class="un">${esc(x.unit)}</span>${x.weakTopics.length ? `<small class="wt">▸ ${x.weakTopics.map(esc).join(', ')}</small>` : ''}</td><td>${x.n}</td><td class="w"><div class="wb">${anaBar(x.p, x.cls, x.mark)}<em>${x.p}</em></div></td>${dl(x.delta)}</tr>`).join('') || '<tr><td colspan="4" class="muted">이번 주에 푼 문법 문제가 없습니다.</td></tr>'}
    </tbody></table>
    <h2 class="ana-h"><span>3</span>최근 4주 누적</h2>
    <div class="ana-sum">
      <div class="st"><b>강점</b>${w.strong.length ? w.strong.map(x => `${esc(x.unit)} <small>${x.p}%</small>`).join(', ') : '<span class="muted">아직 없음</span>'}</div>
      <div class="wk"><b>보완</b>${w.weak.length ? w.weak.map(x => `${esc(x.unit)} <small>${x.p}%${x.weakTopics.length ? ' · ' + x.weakTopics.slice(0, 2).map(esc).join(', ') : ''}</small>`).join(', ') : w.weakTopics.length ? w.weakTopics.map(t => `${esc(t.topic)} <small>${t.p}%</small>`).join(', ') : '<span class="muted">60% 미만 단원 없음</span>'}</div>
    </div>
    <h2 class="ana-h"><span>4</span>선생님 한마디 <small class="no-print">자동 작성 · 눌러서 고칠 수 있음</small></h2>
    <p class="wk-note" contenteditable="true" spellcheck="false" data-wk-note="${esc(uidOf(u))}" data-auto="${esc(auto)}">${esc(note || auto)}</p>
    <h2 class="ana-h"><span>5</span>다음 주</h2>
    <p class="wk-next">${wkNext(u, start) || '수업 시간표에 맞춰 진행합니다.'}</p>
    <footer class="ana-foot"><span>정답률은 %. 오답 클리닉 = 첫 시험 80% 이하일 때 틀린 문제를 같은 문법의 다른 문제로 다시 푸는 시험(다 맞힐 때까지). 우수 80% 이상 · 보완 60% 미만. 정답률은 문항마다 가장 최근 풀이 기준.</span><span>엔픽영어 EN·PEAK</span></footer>
  </article>`;
}
async function openWeekly(group = wk?.group, start = wk?.start ?? wkDefault()) {
  const groups = classList();
  if (!group || !groups.includes(group)) group = groupList().find(g => g.includes('문법')) || groups[0];
  wk = { group, start }; anaUid = null;
  const box = $('#anaSheet'); box.hidden = false; $('#view-students').classList.add('ana-open');
  const end = start + 7 * 864e5 - 1;
  const mem = students().filter(u => inList(u, [group])).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  box.innerHTML = `<div class="ana-tools wk-tools no-print">
      <button type="button" class="btn line sm" id="anaClose">← 학생 목록</button>
      <select id="wkGroup" aria-label="대상 반">${groups.map(g => `<option${g === group ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select>
      <div class="seg"><button type="button" data-wk-move="-1" aria-label="지난주">◀</button><button type="button" class="on">${wkDay(start)} ~ ${wkDay(end)}</button><button type="button" data-wk-move="1" aria-label="다음 주"${start + 7 * 864e5 > Date.now() ? ' disabled' : ''}>▶</button></div>
      <span class="muted" id="wkCount">${mem.length}명 불러오는 중…</span>
      <button type="button" class="btn line sm" id="wkPrint">인쇄 / PDF</button>
      <button type="button" class="btn sm" id="wkZip">PNG 모두 받기 (ZIP)</button></div>
    <div id="wkPages"><p class="muted ana-loading">리포트를 만드는 중…</p></div>`;
  scrollTo(0, 0);
  const data = await Promise.all(mem.map(async u => {
    const [results, attempts] = await Promise.all([Backend.resultsOfUser ? Backend.resultsOfUser(uidOf(u)).catch(() => []) : [], Backend.attemptsOf(uidOf(u)).catch(() => ({}))]);
    return { u, results: results.map(regrade), attempts };
  }));
  if (!wk || wk.group !== group || wk.start !== start) return;
  const ga = data.map(x => x.attempts);
  const ws = data.map(x => ({ u: x.u, w: Analysis.weekly({ results: x.results, attempts: x.attempts, groupAttempts: ga, qById: byId, order: topicOrder, units: taxUnits, weekStart: start }) }));
  const avgs = ws.map(x => x.w.kpi.avg).filter(v => v != null), gAvg = avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null;
  const act = ws.filter(x => x.w.kpi.tests || x.w.kpi.solved).length;
  $('#wkCount').textContent = `${mem.length}명 · 기록 있음 ${act} · 없음 ${mem.length - act}`;
  $('#wkPages').innerHTML = ws.map(x => wkPage(x.u, x.w, gAvg, start)).join('') || '<p class="muted ana-loading">이 반에 학생이 없습니다.</p>';
}
async function wkPng(el) {
  await loadJs('js/vendor/html2canvas.min.js');
  document.activeElement?.blur(); await document.fonts?.ready;
  const c = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, ignoreElements: x => x.classList?.contains('no-print') });
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
const md4 = t => { const x = new Date(t); return String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0'); };
const wkSpan = start => `${md4(start)}-${md4(start + 6 * 864e5)}`;
const wkFile = (a, start) => `${[a.dataset.wkClass, a.dataset.wkName, a.dataset.wkId].filter(Boolean).join('_')}_주간리포트_${wkSpan(start)}.png`.replace(/[\\/:*?"<>|\s]+/g, '_');
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.hidden = true; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
function wkClick(e) {
  const mv = e.target.closest('[data-wk-move]');
  if (mv) { openWeekly(wk.group, wk.start + (+mv.dataset.wkMove) * 7 * 864e5); return true; }
  const one = e.target.closest('[data-wk-png]');
  if (one) { const el = $(`article[data-wk-uid="${CSS.escape(one.dataset.wkPng)}"]`); busy(one, async () => saveBlob(await wkPng(el), wkFile(el, wk.start))); return true; }
  if (e.target.closest('#wkPrint')) {
    [...document.querySelectorAll('#wkPages article')].forEach(a => a.classList.toggle('no-print', !$(`[data-wk-pick="${CSS.escape(a.dataset.wkUid)}"]`)?.checked));
    document.body.classList.add('print-ana'); print(); setTimeout(() => document.body.classList.remove('print-ana'), 500); return true;
  }
  const zb = e.target.closest('#wkZip');
  if (zb) {
    busy(zb, async () => {
      const pick = [...document.querySelectorAll('#wkPages article')].filter(a => $(`[data-wk-pick="${CSS.escape(a.dataset.wkUid)}"]`)?.checked);
      if (!pick.length) { toast('보낼 학생을 골라 주세요.'); return; }
      await loadJs('js/vendor/jszip.min.js');
      const zip = new JSZip();
      for (const [i, a] of pick.entries()) { zb.textContent = `만드는 중 ${i + 1}/${pick.length}`; zip.file(wkFile(a, wk.start), await wkPng(a)); }
      saveBlob(await zip.generateAsync({ type: 'blob' }), `주간리포트_${wk.group}_${wkSpan(wk.start)}.zip`);
      toast(`${pick.length}명 리포트를 내려받았습니다.`);
    });
    return true;
  }
  return false;
}
$('#anaSheet').addEventListener('change', e => { if (e.target.id === 'wkGroup') openWeekly(e.target.value, wk.start); });
$('#anaSheet').addEventListener('input', e => {
  const p = e.target.closest('[data-wk-note]'); if (!p) return;
  const t = p.textContent.trim(), key = wkNoteKey(p.dataset.wkNote, wk.start);
  if (!t || t === p.dataset.auto) localStorage.removeItem(key); else localStorage.setItem(key, t);
});
$('#wkOpen').addEventListener('click', () => openWeekly());
$('#stuTable').addEventListener('click', e => {
  const an = e.target.closest('[data-ana]'); if (an) { openAnalysis(an.dataset.ana); return; }
  const ed = e.target.closest('[data-stu-edit]'), sv = e.target.closest('[data-stu-save]'), lv = e.target.closest('[data-stu-leave]');
  if (lv) {
    const u = allStudents().find(x => uidOf(x) === lv.dataset.stuLeave); if (!u) return;
    (async () => {
      if (!(await ask(`${u.name}(${u.id}) 학생을 퇴원 처리할까요? 목록·배정·미응시 명단에서 빠지고 반 그룹이 비워집니다. 기록은 남고, 나중에 '퇴원' 목록에서 [수정]으로 복귀시킬 수 있어요.`, '퇴원 처리'))) return;
      busy(lv, async () => {
        await Backend.updateStudent(uidOf(u), { name: u.name, class: LEFT, groups: [] });
        people = await Backend.listUsers(); stuEdit = null; renderStudents(); toast('퇴원 처리했습니다.');
      });
    })();
    return;
  }
  if (ed) { stuEdit = ed.dataset.stuEdit; renderStudents(); return; }
  if (e.target.closest('[data-stu-cancel]')) { stuEdit = null; renderStudents(); return; }
  if (sv) {
    const name = $('#seName').value.trim(), cls = $('#seClass').value.trim();
    const groups = pickedGroups($('#stuTable'), 'seg', '#seNew');
    if (!name || !cls) { toast('이름과 분반을 입력하세요.', true); return; }
    if (cls === LEFT) { toast('퇴원은 [퇴원 처리] 버튼으로 해 주세요.', true); return; }
    if (cls.length > 40 || name.length > 40) { toast('이름·분반은 40자까지예요.', true); return; }
    if (!groupsOk(groups)) { toast('반 그룹은 12개까지, 하나에 40자까지예요.', true); return; }
    busy(sv, async () => {
      await Backend.updateStudent(sv.dataset.stuSave, { name, class: cls, groups, school: $('#seSchool').value.trim() });
      people = await Backend.listUsers(); stuEdit = null; renderStudents(); toast('저장했습니다.');
    });
  }
});
$('#printAccounts').addEventListener('click', () => {
  document.body.classList.add('print-accounts');
  try { window.print(); } catch {}
  setTimeout(() => document.body.classList.remove('print-accounts'), 500);
});

/* 문제 등록 (선생님) */
$('#aType').innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#fieldRows').innerHTML = fieldRow();
$('#addField').addEventListener('click', () => $('#fieldRows').insertAdjacentHTML('beforeend', fieldRow()));
$('#qForm').addEventListener('submit', e => {
  e.preventDefault();
  const q = buildQuestion(e.target), err = problem(q) || answerConflict(q);
  if (err) { $('#formMsg').textContent = `저장하지 않았습니다: ${err}`; return; }
  custom.push({ ...q, custom: true }); saveCustom();
  e.target.reset(); $('#fieldRows').innerHTML = fieldRow();
  $('#formMsg').textContent = `저장했습니다 (${q.id}).`;
  fillFilters(); renderCustom();
});
$('#customList').addEventListener('click', e => {
  const del = e.target.closest('.del'), tr = e.target.closest('.tryq');
  if (del) { custom = custom.filter(q => q.id !== del.dataset.id); saveCustom(); fillFilters(); renderCustom(); refreshBadges(); }
  else if (tr) goSolve(tr.dataset.id);
});
$('#copyJson').addEventListener('click', () => copyText(exportJson(), $('#copyMsg'), `${custom.length}문항을 복사했습니다. questions.json 배열 안에 붙여 넣으세요.`));
$('#dlJson').addEventListener('click', () => download(exportJson(), 'my-questions.json'));

addEventListener('hashchange', route);

/* =========================================================
   시작: 문제 파일 + 저장소 준비 → 로그인 상태 복원
   ========================================================= */
renderDday();
(async () => {
  const qs = fetch('data/questions.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const [q, b] = await Promise.allSettled([qs, Backend.init()]);
  if (q.status === 'fulfilled') base = sanitize(q.value, 'questions.json');
  else { loadError = true; console.error('[문제은행] 문제 파일을 불러오지 못했습니다', q.reason); }
  if (Backend.configError) { showLogin(`설정 오류: ${Backend.configError}`); return; }
  if (b.status !== 'fulfilled') { showLogin(b.reason?.message || '초기화에 실패했습니다.'); return; }
  let s = null;
  try { s = await Backend.restore(); } catch (e) { showLogin(e.message); return; }
  if (s) await enter(s); else showLogin();
})();

/* 성적 백업: 학생별 풀이 현황 + 시험 점수를 엑셀에서 열리는 CSV로 (무료 서버는 자동 백업이 없음) */
async function exportGrades() {
  const list = students().filter(u => !$('#stuClass').value || inList(u, [$('#stuClass').value]));
  const ts = tests.filter(t => !t.self);
  const byTest = await Promise.all(ts.map(t => Backend.listResults(t.id).catch(() => [])));
  const rows = await Promise.all(list.map(async u => {
    const a = await Backend.attemptsOf(uidOf(u)).catch(() => ({}));
    const v = Object.entries(a).filter(([k, x]) => k[0] !== '_' && x && typeof x === 'object');
    const n = s => v.filter(([, x]) => x.status === s).length;
    const last = v.reduce((m, [, x]) => Math.max(m, Number(x.at) || 0), 0);
    const tests = byTest.map(rs => { const r = rs.find(r => uidOf(r.user) === uidOf(u)); return r ? `${r.result.score}/${r.result.max}` : ''; });
    return [u.id, u.name, u.class, u.school || '', arr(u.groups).join(' / '), v.length, n('correct'), n('review'), n('wrong'), v.length ? Math.round(n('correct') / v.length * 100) + '%' : '', last ? dayKey(last) : '', ...tests];
  }));
  const head = ['아이디', '이름', '분반', '학교', '반 그룹', '푼 문제', '정답', '검토', '오답', '정답률', '최근 학습일', ...ts.map(t => t.title)];
  const cell = x => { const s = String(x ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const csv = '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  download(csv, `enpeak-grades-${dayKey(Date.now())}.csv`, 'text/csv;charset=utf-8');   // 한글 파일명은 일부 브라우저가 무시
  toast(`${rows.length}명 성적을 내려받았습니다.`);
}
$('#dlGrades').addEventListener('click', e => busy(e.currentTarget, exportGrades));
}
