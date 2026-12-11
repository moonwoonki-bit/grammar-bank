{
/* =========================================================
   문법 서술형 문제은행 — 화면 동작
   구역: 공통 · 상태 · 문제 풀기 · 오답노트 · 시험(학생) · 성적표
        · 시험 출제(선생님) · 성적(선생님) · 문제 등록 · 화면 전환 · 시작
   ========================================================= */
const TYPES = { 'error-fix': '어법 수정', arrange: '배열 영작', condition: '조건 영작', transform: '문장 전환', blank: '빈칸 완성' };
const LEVELS = { 1: '기본', 2: '중급', 3: '심화' };
const STATUS = { correct: '정답', wrong: '오답', review: '확인 필요' };
const LONG = new Set(['arrange', 'condition', 'transform']);
const VIEWS = { student: ['bank', 'exam', 'notes'], teacher: ['bank', 'assign', 'results', 'admin'] };
const LEGACY = { attempts: 'gq.attempts.v1', custom: 'gq.custom.v1', cart: 'gq.cart.v1' }; // 로그인 도입 전 저장 키
const LOCAL_TESTS = 'gq.tests.local.v1';  // 이 기기에서 배정한 시험 (모든 계정이 공유)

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
    out.push({ ...q, level: [1, 2, 3].includes(+q.level) ? +q.level : 2, points: +q.points > 0 ? +q.points : 1 });
  }
  return out;
}
function sanitizeTests(list, source) {
  const seen = new Set(), out = [];
  for (const t of arr(list)) {
    const ok = t && typeof t.id === 'string' && t.id && !seen.has(t.id) && Array.isArray(t.questions) && t.questions.length;
    if (!ok) { console.warn(`[문제은행] ${source} 시험 건너뜀 (${t?.id ?? '?'})`); continue; }
    seen.add(t.id);
    out.push({ id: t.id, title: String(t.title || '문법 서술형 평가'), classes: arr(t.classes).map(String), questions: t.questions.map(String), created: String(t.created || '') });
  }
  return out;
}

/* ---------- 상태 ---------- */
let base = [], baseTests = [], localTests = sanitizeTests(Auth.local.get(LOCAL_TESTS, []), '이 기기');
let user = null, store = null;            // 로그인한 계정과 그 계정 전용 저장소
let custom = [], attempts = {}, cart = [], results = {}, drafts = {};
let typeFilter = '', loadError = false;
let currentId = null, built = [], similarFrom = null;
let exam = null;                          // 응시 중인 시험 { test, answers, built }

const isTeacher = () => user?.role === 'teacher';
const all = () => [...base, ...custom.filter(c => !base.some(b => b.id === c.id))];
const byId = id => all().find(q => q.id === id);
const allTests = () => [...baseTests, ...localTests.filter(l => !baseTests.some(b => b.id === l.id))];
const testById = id => allTests().find(t => t.id === id);
const myTests = () => allTests().filter(t => t.classes.includes(user.class) || t.classes.includes('전체'));
const testQs = t => t.questions.map(byId).filter(Boolean);

function loadUserData() {
  const legacy = Auth.local.get(LEGACY.attempts, null);   // 로그인 도입 전 기록은 처음 로그인한 계정으로 옮김
  if (legacy && !store.get('attempts', null)) {
    store.set('attempts', legacy); store.set('custom', Auth.local.get(LEGACY.custom, [])); store.set('cart', Auth.local.get(LEGACY.cart, []));
  }
  Object.values(LEGACY).forEach(k => Auth.local.del(k));
  attempts = obj(store.get('attempts', {}));
  custom = sanitize(store.get('custom', []), '내 문제').map(q => ({ ...q, custom: true }));
  cart = arr(store.get('cart', [])).map(String);
  results = obj(store.get('results', {}));
  drafts = obj(store.get('drafts', {}));
}
const saveAttempts = () => store.set('attempts', attempts);
const saveCart = () => store.set('cart', cart);
const saveCustom = () => store.set('custom', custom);
const saveResults = () => store.set('results', results);
const saveDrafts = () => store.set('drafts', drafts);
const saveLocalTests = () => Auth.local.set(LOCAL_TESTS, localTests);

/* ---------- 공통 조각 ---------- */
const lvDots = n => `<span class="lv" title="${LEVELS[n]}">${[1, 2, 3].map(i => `<i class="${i <= n ? 'f' : ''}"></i>`).join('')}</span>`;
const statusMark = id => { const a = attempts[id]; return a && STATUS[a.status] ? `<span class="st ${a.status}">${STATUS[a.status]}</span>` : ''; };

function itemHTML(q, opts = {}) {
  const inCart = cart.includes(q.id);
  return `<li class="item${q.id === currentId && !opts.noSel ? ' on' : ''}" data-id="${esc(q.id)}" tabindex="0">
    <div class="tags"><span class="tag t">${TYPES[q.type]}</span><span class="tag">${esc(q.topic)}</span>${lvDots(q.level)}${q.custom ? '<span class="tag">내 문제</span>' : ''}${statusMark(q.id)}</div>
    <div class="side">${opts.side ?? `<button type="button" class="btn line cart" data-id="${esc(q.id)}" aria-pressed="${inCart}">${inCart ? '담김' : '담기'}</button>`}</div>
    <div class="txt">${esc(plain(q.sentence || q.korean || q.prompt).split('\n')[0])}</div>
  </li>`;
}

// 제시 문장·우리말·조건·주어진 말 (풀이, 시험, 시험지, 성적표에서 같이 씀)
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
  const input = LONG.has(q.type)
    ? `<textarea id="${id}" rows="2" spellcheck="false" autocapitalize="sentences" placeholder="영어로 답을 쓰세요">${esc(value)}</textarea>`
    : `<input id="${id}" value="${esc(value)}" spellcheck="false" autocapitalize="none" placeholder="답 입력">`;
  return `<label>${esc(f.label || '답')}${input}${wc ? `<span class="wc" data-wc="${id}">0단어</span>` : ''}</label>`;
};
function updateWordCounts(root = document) {
  root.querySelectorAll('[data-wc]').forEach(s => { s.textContent = `${Grader.countWords(document.getElementById(s.dataset.wc)?.value)}단어`; });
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

function recordAttempt(q, r) {
  attempts[q.id] = { status: r.status, score: r.score, max: r.max, at: Date.now(), tries: (attempts[q.id]?.tries || 0) + 1 };
}

/* =========================================================
   문제 풀기
   ========================================================= */
function fillFilters() {
  const qs = all();
  $('#typeTabs').innerHTML = [['', '전체'], ...Object.entries(TYPES)].map(([k, v]) =>
    `<button type="button" class="tab" role="tab" data-type="${k}" aria-selected="${k === typeFilter}">${v}<small>${k ? qs.filter(q => q.type === k).length : qs.length}</small></button>`).join('');
  const topics = [...new Set(qs.map(q => q.topic))].sort((a, b) => a.localeCompare(b, 'ko'));
  const cur = $('#fTopic').value;
  $('#fTopic').innerHTML = '<option value="">문법 항목 전체</option>' + topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
  $('#fTopic').value = topics.includes(cur) ? cur : '';
  $('#topicList').innerHTML = topics.map(t => `<option value="${esc(t)}">`).join('');
}

function filtered() {
  const q = $('#q').value.trim().toLowerCase(), tp = $('#fTopic').value, lv = $('#fLevel').value;
  return all().filter(x =>
    (!typeFilter || x.type === typeFilter) && (!tp || x.topic === tp) && (!lv || String(x.level) === lv) &&
    (!q || [x.topic, x.prompt, plain(x.sentence), x.korean, TYPES[x.type]].join(' ').toLowerCase().includes(q)));
}

function renderList() {
  const list = filtered();
  $('#resultCount').textContent = `${list.length}문항`;
  $('#listHint').textContent = isTeacher() ? '담기를 눌러 시험지를 만드세요' : '담은 문제로 시험을 볼 수 있어요';
  $('#list').innerHTML = list.length ? list.map(q => itemHTML(q)).join('') : '<li class="empty">조건에 맞는 문제가 없습니다.</li>';
  if (!currentId || !byId(currentId)) select(list[0]?.id, false);
}

function renderHero() {
  let stats;
  if (isTeacher()) {
    const taken = Auth.resultsOnThisDevice().filter(r => r.user.role === 'student' && testById(r.result.testId)).length;
    stats = [['전체 문항', all().length], ['문법 항목', new Set(all().map(q => q.topic)).size], ['배정한 시험', allTests().length], ['이 기기 응시', taken]];
  } else {
    const done = Object.keys(attempts).filter(byId);
    const right = done.filter(id => attempts[id].status === 'correct').length;
    stats = [['전체 문항', all().length], ['문법 항목', new Set(all().map(q => q.topic)).size], ['내가 푼 문제', done.length], ['내 정답률', done.length ? pct(right, done.length) + '%' : '-']];
  }
  $('#heroStats').innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

function select(id, scroll = true, fromSimilar = null) {
  currentId = id ?? null; built = []; similarFrom = fromSimilar;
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
  el.innerHTML = `
    ${similarFrom && byId(similarFrom) ? `<div class="notice">‘${esc(q.topic)}’ 비슷한 문제예요. 이번엔 맞혀 볼까요?</div>` : ''}
    <div class="qno"><span class="num">${idx}</span><span class="tag t">${TYPES[q.type]}</span><span class="tag">${esc(q.topic)}</span><span>${LEVELS[q.level]} · ${q.points}점</span>
      ${prev ? `<span class="last">지난 기록 ${statusMark(q.id)} ${prev.tries || 1}회</span>` : ''}</div>
    <p class="prompt">${esc(q.prompt)}</p>
    ${qBody(q)}
    ${q.words?.length ? `<div class="fields">${chipsHTML(q, Math.random() * 2 ** 32, 'id="chips"')}
      <div class="actions"><button type="button" class="btn line sm" id="undoChip">한 단어 되돌리기</button><button type="button" class="btn line sm" id="resetChip">다시 배열</button></div></div>` : ''}
    <form id="answerForm" class="fields" autocomplete="off">
      ${q.fields.map((f, i) => inputHTML(q, f, 'ans' + i)).join('')}
      <div class="actions"><button type="submit" class="btn">제출하고 채점</button><button type="button" class="btn line" id="nextQ">다음 문제</button></div>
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
  refreshBadges(); renderHero();
  const tags = document.querySelector(`#list .item[data-id="${CSS.escape(q.id)}"] .tags`);
  if (tags) { tags.querySelector('.st')?.remove(); tags.insertAdjacentHTML('beforeend', statusMark(q.id)); }
  $('#result').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function fieldResults(q, answers, r) {
  const fl = { correct: '<span class="pass">✓ 정답</span>', wrong: '<span class="fail">✗ 오답</span>', review: '<span class="st review">△ 확인 필요</span>', empty: '<span class="fail">미작성</span>' };
  return q.fields.map((f, i) => {
    const fr = r.fields[i], a = String(answers[i] ?? '');
    return `<div class="fres ${fr.status === 'empty' ? 'blank' : fr.status}">
      <div><b>${esc(f.label || '답')}</b> · ${fl[fr.status]}</div>
      <div>내 답: ${a.trim() ? esc(a) : '<span class="muted">(없음)</span>'}</div>
      ${fr.checks.length ? `<ul>${fr.checks.map(c => `<li class="${c.pass ? 'pass' : 'fail'}">${c.pass ? '✓' : '✗'} ${esc(c.label)}</li>`).join('')}</ul>` : ''}
      ${fr.status !== 'correct' ? `<div class="model">모범 답안: <b>${f.answers.map(esc).join('</b> / <b>')}</b></div>` : ''}
    </div>`;
  }).join('');
}

function renderResult(q, answers, r) {
  const ok = r.status === 'correct';
  const head = { correct: '정답입니다', review: '조건 충족 · 선생님 확인 필요', wrong: r.score > 0 ? '부분 정답' : '오답입니다' }[r.status];
  const sim = ok ? null : similarTo(q);
  const expl = q.explanation ? `<div class="expl${ok ? '' : ' strong'}"><b>${ok ? '해설' : '왜 틀렸을까요?'}</b><p>${esc(q.explanation)}</p></div>` : '';
  $('#result').innerHTML = `
    <div class="verdict ${r.status}">${head}<span>${r.score} / ${r.max}점</span></div>
    ${ok ? '' : expl}
    ${ok ? '' : `<div class="actions">
      ${sim ? `<button type="button" class="btn" id="similar" data-id="${esc(sim.id)}">비슷한 문제 풀기 · ${esc(sim.topic)}</button>` : ''}
      <button type="button" class="btn line" id="retry">다시 풀기</button></div>`}
    ${fieldResults(q, answers, r)}
    ${r.status === 'review' ? `<p class="muted">정답 목록에 없는 표현이지만 조건은 모두 맞았습니다. 확인 후 인정할 수 있어요.</p><button type="button" class="btn line sm" id="accept">맞은 것으로 처리</button>` : ''}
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

function renderExamHome() {
  exam = null; examPanel('examHome');
  const tests = myTests();
  $('#assignedList').innerHTML = tests.length ? tests.map(t => {
    const qs = testQs(t), res = results[t.id], draft = drafts[t.id];
    const total = qs.reduce((s, q) => s + q.points, 0);
    return `<div class="test-card card${res ? ' done' : ''}">
      <div class="tags">${t.classes.map(c => `<span class="tag t">${esc(c)}</span>`).join('')}${t.created ? `<span class="tag">${esc(t.created)}</span>` : ''}</div>
      <h3>${esc(t.title)}</h3>
      <p class="muted">${qs.length}문항 · ${total}점 만점</p>
      ${res ? `<div class="score-line"><b>${res.score}</b> / ${res.max}점 <span class="muted">${fmtDate(res.at)} 제출</span></div>
        <button type="button" class="btn line" data-report="${esc(t.id)}">성적표 보기</button>`
        : `<button type="button" class="btn" data-take="${esc(t.id)}" ${qs.length ? '' : 'disabled'}>${draft ? '이어 풀기' : '응시하기'}</button>`}
    </div>`;
  }).join('') : `<div class="empty">${user.class ? `${esc(user.class)}에 배정된 시험이 아직 없습니다.` : '반이 지정되지 않은 계정입니다. 선생님께 문의하세요.'}</div>`;

  const n = cart.filter(byId).length, selfDraft = store.get('selfTest', null);
  $('#selfBox').innerHTML = `<div><b>문제 풀기에서 담은 문제 ${n}개</b>
      <p class="muted" style="margin:4px 0 0">원하는 문제를 담아 나만의 시험을 볼 수 있어요. 시험처럼 끝까지 푼 뒤 한 번에 채점합니다.</p></div>
    <div class="actions">
      ${selfDraft && drafts.self ? '<button type="button" class="btn line" data-take="self">풀던 시험지 이어 풀기</button>' : ''}
      <button type="button" class="btn" data-take="self-new" ${n ? '' : 'disabled'}>이 문제들로 시험 보기</button>
      ${n ? '' : '<a class="btn line" href="#bank">문제 담으러 가기</a>'}
    </div>`;

  const past = Object.values(results).sort((a, b) => b.at - a.at);
  $('#pastList').innerHTML = past.length ? past.map(r => `<li class="item" data-report="${esc(r.testId)}" tabindex="0">
      <div class="tags">${r.self ? '<span class="tag">내 시험지</span>' : '<span class="tag t">배정 시험</span>'}<span class="tag">${fmtDate(r.at)}</span></div>
      <div class="side"><b class="big-score">${r.score}<small> / ${r.max}</small></b></div>
      <div class="txt">${esc(r.title)}</div></li>`).join('') : '<li class="empty">아직 본 시험이 없습니다.</li>';
}

function startExam(test) {
  const saved = arr(drafts[test.id]);
  exam = { test, answers: testQs(test).map((q, qi) => q.fields.map((_, fi) => String(arr(saved[qi])[fi] ?? ''))), built: {} };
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
    </div>
    <p class="muted">답은 쓰는 대로 이 기기에 임시 저장됩니다. 나갔다가 다시 들어와도 이어서 풀 수 있어요.</p>
    <ol class="exam-list">
      ${qs.map((q, qi) => `<li class="card xq" data-qi="${qi}">
        <div class="qno"><span class="num">${qi + 1}</span><span class="tag t">${TYPES[q.type]}</span><span class="tag">${esc(q.topic)}</span><span>${q.points}점</span></div>
        <p class="prompt">${esc(q.prompt)}</p>
        ${qBody(q)}
        ${q.words?.length ? `<div class="fields">${chipsHTML(q, Grader.seedOf(test.id + q.id), `data-chips="${qi}"`)}
          <div class="actions"><button type="button" class="btn line sm" data-undo="${qi}">한 단어 되돌리기</button><button type="button" class="btn line sm" data-reset="${qi}">다시 배열</button></div></div>` : ''}
        <div class="fields">${q.fields.map((f, fi) => inputHTML(q, f, `x${qi}_${fi}`, exam.answers[qi][fi])).join('')}</div>
      </li>`).join('')}
    </ol>
    <div class="exam-end card"><p>모든 문제를 다 풀었나요? 제출하면 바로 채점되고 성적표가 나옵니다.</p>
      <button type="button" class="btn" id="submitExam2">제출하고 성적표 보기</button></div>`;
  updateWordCounts($('#examTake'));
  updateProgress();
}

const answeredCount = () => exam.answers.filter(a => a.some(v => v.trim())).length;
function updateProgress() { const p = $('#progress'); if (p) p.textContent = `답한 문항 ${answeredCount()} / ${exam.answers.length}`; }

function saveDraft() { drafts[exam.test.id] = exam.answers; saveDrafts(); }

function syncExamChips(qi) {
  const q = testQs(exam.test)[qi], b = exam.built[qi] || [];
  let s = b.map(i => q.words[i]).join(' ');
  if (s) s = s[0].toUpperCase() + s.slice(1);
  const input = document.getElementById(`x${qi}_0`); input.value = s;
  exam.answers[qi][0] = s;
  document.querySelectorAll(`[data-chips="${qi}"] .chip`).forEach(c => { const u = b.includes(+c.dataset.i); c.classList.toggle('used', u); c.disabled = u; });
  updateWordCounts($('#examTake')); updateProgress(); saveDraft();
}

async function submitExam() {
  const left = exam.answers.length - answeredCount();
  const msg = left ? `답하지 않은 문항이 ${left}개 있어요. 그래도 제출할까요? 제출하면 고칠 수 없습니다.` : '제출하면 답을 고칠 수 없습니다. 제출할까요?';
  if (!(await ask(msg, '제출하기'))) return;
  const { test } = exam, qs = testQs(test);
  const items = qs.map((q, qi) => {
    const r = Grader.gradeQuestion(q, exam.answers[qi]);
    recordAttempt(q, r);
    return { id: q.id, status: r.status, score: r.score, max: r.max };
  });
  const isSelf = test.id === 'self';
  const rid = isSelf ? `self-${Date.now().toString(36)}` : test.id;
  results[rid] = {
    testId: rid, title: test.title, self: isSelf, questionIds: qs.map(q => q.id), answers: exam.answers, items,
    score: Math.round(items.reduce((s, i) => s + i.score, 0) * 10) / 10, max: items.reduce((s, i) => s + i.max, 0), at: Date.now()
  };
  delete drafts[test.id]; if (isSelf) store.set('selfTest', null);
  saveResults(); saveDrafts(); saveAttempts();
  exam = null; refreshBadges();
  showReport(results[rid], user, $('#examReport'), 'examReport');
}

/* =========================================================
   성적표
   ========================================================= */
function reportHTML(res, who, teacherView) {
  const qs = res.questionIds.map(byId);
  const correct = res.items.filter(i => i.status === 'correct').length;
  const review = res.items.filter(i => i.status === 'review').length;
  const p = pct(res.score, res.max);
  // 문법 항목별 정답률
  const by = {};
  res.items.forEach((it, i) => { const t = qs[i]?.topic || '삭제된 문제'; (by[t] ||= { s: 0, m: 0 }); by[t].s += it.score; by[t].m += it.max; });
  const topics = Object.entries(by).map(([t, v]) => ({ t, s: v.s, m: v.m, p: pct(v.s, v.m) })).sort((a, b) => a.p - b.p);
  const weak = topics.filter(x => x.p < 70).slice(0, 3);
  const wrongIdx = res.items.map((it, i) => (it.status !== 'correct' ? i : -1)).filter(i => i >= 0);

  return `<article class="report card">
    <header class="report-head">
      <div><small>성적표</small><h1>${esc(res.title)}</h1>
        <p>${esc(who?.name || '')}${who?.class ? ` · ${esc(who.class)}` : ''} · ${fmtDate(res.at)} 제출</p></div>
      <div class="report-score"><b>${res.score}</b><span>/ ${res.max}점</span></div>
    </header>
    <div class="report-sum">
      <div class="stat hl">정답률<b>${p}%</b></div>
      <div class="stat">맞은 문항<b>${correct} / ${res.items.length}</b></div>
      <div class="stat">틀린 문항<b>${res.items.length - correct - review}</b></div>
      <div class="stat">확인 필요<b>${review}</b></div>
    </div>
    <div class="report-grid">
      <section><h2>문법 항목별 정답률</h2>
        <div class="bars">${topics.map(x => `<div class="bar-row${x.p < 70 ? ' low' : ''}"><span>${esc(x.t)}</span><div class="bar"><i style="width:${x.p}%"></i></div><b>${x.p}%</b></div>`).join('')}</div>
      </section>
      <section><h2>보완할 문법</h2>
        ${weak.length ? `<ul class="weak">${weak.map(x => {
          const q = all().find(y => y.topic === x.t);
          const sim = q && !teacherView ? similarTo(q) : null;
          return `<li><b>${esc(x.t)}</b> <span class="muted">${x.p}%</span>${sim ? ` <button type="button" class="btn line sm no-print" data-similar-topic="${esc(sim.id)}">비슷한 문제 풀기</button>` : ''}</li>`;
        }).join('')}</ul>` : '<p class="pass">모든 문법 항목에서 70% 이상 맞혔어요.</p>'}
      </section>
    </div>
    <section><h2>문항별 결과</h2>
      <div class="scroll"><table class="tbl stack"><thead><tr><th>번호</th><th>유형</th><th>문법</th><th>결과</th><th>득점</th></tr></thead><tbody>
      ${res.items.map((it, i) => `<tr><td>${i + 1}</td><td>${qs[i] ? TYPES[qs[i].type] : '-'}</td><td>${esc(qs[i]?.topic || '삭제된 문제')}</td>
        <td><span class="st ${it.status}">${STATUS[it.status] || '-'}</span></td><td>${it.score} / ${it.max}</td></tr>`).join('')}
      </tbody></table></div>
    </section>
    ${wrongIdx.length ? `<section><h2>틀린 문제 해설</h2>
      <ol class="wrong-list">${wrongIdx.map(i => {
        const q = qs[i], it = res.items[i];
        if (!q) return `<li class="card">삭제된 문제입니다.</li>`;
        const r = Grader.gradeQuestion(q, arr(res.answers[i]));
        return `<li class="card" value="${i + 1}">
          <div class="qno"><span class="num">${i + 1}</span><span class="tag">${esc(q.topic)}</span><span class="st ${it.status}">${STATUS[it.status]}</span></div>
          <p class="prompt">${esc(q.prompt)}</p>${qBody(q)}
          ${fieldResults(q, arr(res.answers[i]), r)}
          ${q.explanation ? `<div class="expl strong"><b>해설</b><p>${esc(q.explanation)}</p></div>` : ''}
        </li>`;
      }).join('')}</ol></section>` : ''}
  </article>`;
}

function showReport(res, who, el, panel) {
  const teacherView = panel === 'resReport';
  el.innerHTML = `<div class="actions no-print report-actions">
      <button type="button" class="btn line" data-back="${panel}">← ${teacherView ? '성적 목록' : '시험 목록'}</button>
      <button type="button" class="btn line" data-print>인쇄 / PDF 저장</button></div>
    ${reportHTML(res, who, teacherView)}`;
  if (teacherView) { $('#resHome').hidden = true; $('#resReport').hidden = false; }
  else examPanel('examReport');
  scrollTo(0, 0);
}

/* =========================================================
   시험 출제 (선생님)
   ========================================================= */
function renderSheet() {
  const qs = cart.map(byId).filter(Boolean);
  const key = $('#showKey').checked;
  $('#sheetTotal').textContent = qs.reduce((s, q) => s + q.points, 0);
  $('#sheetList').innerHTML = qs.length ? qs.map(q => `<li>
      <button type="button" class="btn line rm" data-id="${esc(q.id)}">빼기</button>
      <b>${esc(q.prompt)}</b> <span class="muted">[${q.points}점]</span>
      ${q.sentence ? `<div class="box">${rich(q.sentence)}</div>` : ''}
      ${q.korean ? `<div class="box kr">${esc(q.korean)}</div>` : ''}
      ${q.words?.length ? `<div class="muted">( ${Grader.shuffleOrder(q.words, q.fields[0].answers, Grader.seedOf(q.id)).map(i => esc(q.words[i])).join(' / ')} )</div>` : ''}
      ${q.conditions?.length ? `<ol class="conds">${q.conditions.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
      ${q.start ? `<div>→ ${esc(q.start)} ________________________________</div>` : ''}
      ${q.fields.map(f => `<div style="margin-top:10px">${esc(f.label || '')}<div class="lines"></div></div>`).join('')}
      ${key ? `<div class="key">${q.fields.map(f => `<b>${esc(f.label || '정답')}</b>: ${f.answers.map(esc).join(' / ')}`).join('<br>')}${q.explanation ? `<br>${esc(q.explanation)}` : ''}</div>` : ''}
    </li>`).join('') : '<li class="empty">담은 문제가 없습니다. 문제 풀기 화면에서 <b>담기</b>를 눌러 보세요.</li>';
}

function renderAssign() {
  renderSheet();
  const classes = Auth.classes();
  $('#classBoxes').innerHTML = classes.length
    ? classes.map(c => `<label class="check box-opt"><input type="checkbox" name="cls" value="${esc(c)}"> ${esc(c)}</label>`).join('')
    : '<p class="muted">계정 파일에 반이 지정된 학생이 없습니다.</p>';
  const tests = allTests();
  $('#testList').innerHTML = tests.length ? tests.map(t => {
    const local = !baseTests.some(b => b.id === t.id);
    return `<li class="item static">
      <div class="tags">${t.classes.map(c => `<span class="tag t">${esc(c)}</span>`).join('')}<span class="tag">${testQs(t).length}문항</span><span class="tag ${local ? 'warn' : ''}">${local ? '이 기기만' : '전체 배포됨'}</span></div>
      <div class="side"><button type="button" class="btn line sm" data-load="${esc(t.id)}">불러오기</button>${local ? `<button type="button" class="btn line sm" data-del-test="${esc(t.id)}">삭제</button>` : ''}</div>
      <div class="txt">${esc(t.title)}</div></li>`;
  }).join('') : '<li class="empty">배정한 시험이 없습니다.</li>';
}

const testsJson = () => JSON.stringify(allTests(), null, 2);

/* =========================================================
   성적 (선생님)
   ========================================================= */
function renderResults() {
  $('#resHome').hidden = false; $('#resReport').hidden = true;
  const tests = allTests();
  const cur = $('#resTest').value;
  $('#resTest').innerHTML = tests.length ? tests.map(t => `<option value="${esc(t.id)}">${esc(t.title)} (${t.classes.map(esc).join(', ')})</option>`).join('') : '<option value="">배정한 시험 없음</option>';
  if (tests.some(t => t.id === cur)) $('#resTest').value = cur;
  const t = testById($('#resTest').value);
  if (!t) { $('#resStats').innerHTML = ''; $('#resTable').innerHTML = ''; $('#resItems').innerHTML = '<p class="muted">시험을 먼저 배정하세요.</p>'; return; }

  const rows = Auth.resultsOnThisDevice().filter(r => r.result.testId === t.id && r.user.role === 'student').sort((a, b) => b.result.score - a.result.score);
  const scores = rows.map(r => r.result.score), max = testQs(t).reduce((s, q) => s + q.points, 0);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : '-';
  $('#resStats').innerHTML = [['응시 인원', rows.length], ['평균', scores.length ? `${avg}점` : '-', 'hl'], ['최고', scores.length ? `${Math.max(...scores)}점` : '-'], ['만점', `${max}점`]]
    .map(([k, v, c]) => `<div class="stat ${c || ''}">${k}<b>${v}</b></div>`).join('');

  const taken = new Set(rows.map(r => r.user.id));
  const missing = Auth.users().filter(u => u.role === 'student' && (t.classes.includes(u.class) || t.classes.includes('전체')) && !taken.has(u.id));
  $('#resTable').innerHTML = `<thead><tr><th>이름</th><th>반</th><th>점수</th><th>정답률</th><th>제출</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(r.user.name)}</td><td>${esc(r.user.class)}</td><td><b>${r.result.score}</b> / ${r.result.max}</td><td>${pct(r.result.score, r.result.max)}%</td>
      <td>${fmtDate(r.result.at)}</td><td><button type="button" class="btn line sm" data-res-user="${esc(r.user.id)}">성적표</button></td></tr>`).join('')}
    ${missing.map(u => `<tr class="missing"><td>${esc(u.name)}</td><td>${esc(u.class)}</td><td>미응시</td><td></td><td class="muted">이 기기 기준</td><td></td></tr>`).join('')}
    ${rows.length + missing.length ? '' : '<tr><td colspan="6" class="muted">대상 학생이 없습니다.</td></tr>'}</tbody>`;

  $('#resItems').innerHTML = rows.length ? testQs(t).map((q, i) => {
    const ok = rows.filter(r => r.result.items[i]?.status === 'correct').length, p = pct(ok, rows.length);
    return `<div class="bar-row${p < 50 ? ' low' : ''}"><span>${i + 1}번 · ${esc(q.topic)}</span><div class="bar"><i style="width:${p}%"></i></div><b>${p}%</b></div>`;
  }).join('') : '<p class="muted">이 기기에서 응시한 학생이 아직 없습니다.</p>';
}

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
function download(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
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
}

function toggleCart(id) {
  cart = cart.includes(id) ? cart.filter(x => x !== id) : [...cart, id];
  saveCart();
  document.querySelectorAll(`.cart[data-id="${CSS.escape(id)}"]`).forEach(b => { const on = cart.includes(id); b.textContent = on ? '담김' : '담기'; b.setAttribute('aria-pressed', on); });
  refreshBadges();
}

function route() {
  if (!user) return;
  const allowed = VIEWS[user.role];
  let v = location.hash.slice(1);
  if (v === 'test') v = isTeacher() ? 'assign' : 'exam';    // 예전 주소 호환
  if (!allowed.includes(v)) v = 'bank';
  if (v !== 'exam') exam = null;
  ['bank', 'exam', 'notes', 'assign', 'results', 'admin'].forEach(x => { $('#view-' + x).hidden = x !== v; });
  $('#hero').hidden = v !== 'bank';
  document.querySelectorAll('.nav a').forEach(a => a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ({ bank: () => { renderHero(); renderList(); }, exam: renderExamHome, notes: renderNotes, assign: renderAssign, results: renderResults, admin: renderCustom })[v]();
}

function goSolve(id, from = null) {
  typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = '';
  fillFilters();
  if (location.hash !== '#bank') history.replaceState(null, '', '#bank');
  currentId = id; route(); select(id, true, from);
}

/* ---------- 로그인 ---------- */
function enter(profile) {
  user = profile; store = Auth.store(user.id);
  loadUserData();
  currentId = null; typeFilter = ''; exam = null;
  $('#userName').textContent = isTeacher() ? user.name : `${user.name} 님${user.class ? ` · ${user.class}` : ''}`;
  document.body.dataset.auth = 'in';
  document.body.dataset.role = user.role;
  fillFilters(); refreshBadges(); route();
}

function showLogin(msg = '') {
  user = null; store = null; attempts = {}; custom = []; cart = []; results = {}; drafts = {}; exam = null;
  document.body.dataset.auth = 'out'; delete document.body.dataset.role;
  $('#loginMsg').textContent = msg;
  $('#loginForm').reset();
  setTimeout(() => $('#loginId').focus(), 0);
}

$('#loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const s = Auth.login($('#loginId').value, $('#loginPw').value, $('#keep').checked);
  if (!s) { $('#loginMsg').textContent = '아이디 또는 비밀번호가 맞지 않습니다.'; $('#loginPw').value = ''; $('#loginPw').focus(); return; }
  $('#loginMsg').textContent = '';
  enter(s);
});
$('#logout').addEventListener('click', () => { Auth.logout(); history.replaceState(null, '', '#bank'); showLogin(); });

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
    if (!filtered().some(q => q.id === id)) { typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = ''; fillFilters(); renderList(); }
    select(id, true, from);
  }
  else if (t.id === 'accept') {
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
  if (!(await ask('풀이 기록과 오답노트를 모두 지울까요? 시험 성적표는 지워지지 않습니다.', '지우기'))) return;
  attempts = {}; saveAttempts(); renderNotes(); refreshBadges();
});

/* 시험 (학생) */
$('#view-exam').addEventListener('click', async e => {
  const take = e.target.closest('[data-take]'), rep = e.target.closest('[data-report]'), back = e.target.closest('[data-back]');
  if (take) {
    const id = take.dataset.take;
    if (id === 'self-new') {
      if (drafts.self && !(await ask('풀던 내 시험지가 있습니다. 지우고 새로 시작할까요?', '새로 시작'))) return;
      const t = { id: 'self', title: `내 시험지 (${today()})`, classes: [], questions: cart.filter(byId) };
      store.set('selfTest', t); delete drafts.self; saveDrafts(); startExam(t);
    } else if (id === 'self') { const t = store.get('selfTest', null); if (t) startExam(t); }
    else { const t = testById(id); if (t && !results[t.id]) startExam(t); }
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
  else if (t.id === 'submitExam' || t.id === 'submitExam2') submitExam();
  else if (t.id === 'leaveExam') { saveDraft(); renderExamHome(); scrollTo(0, 0); }
});
$('#view-exam').addEventListener('input', e => {
  if (!exam) return;
  const m = e.target.id.match(/^x(\d+)_(\d+)$/); if (!m) return;
  const qi = +m[1], fi = +m[2];
  exam.answers[qi][fi] = e.target.value;
  if (fi === 0 && exam.built[qi]?.length) { exam.built[qi] = []; document.querySelectorAll(`[data-chips="${qi}"] .chip`).forEach(c => { c.classList.remove('used'); c.disabled = false; }); }
  updateWordCounts(e.target.closest('.xq')); updateProgress(); saveDraft();
});
$('#view-exam').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.item[data-report]')) e.target.click(); });

/* 시험 출제 (선생님) */
$('#showKey').addEventListener('change', renderSheet);
$('#sheetList').addEventListener('click', e => { const b = e.target.closest('.rm'); if (b) { toggleCart(b.dataset.id); renderSheet(); } });
$('#clearCart').addEventListener('click', () => { cart = []; saveCart(); refreshBadges(); renderSheet(); });
$('#printBtn').addEventListener('click', () => { try { window.print(); } catch {} });
$('#assignForm').addEventListener('submit', e => {
  e.preventDefault();
  const classes = [...e.target.querySelectorAll('[name=cls]:checked')].map(c => c.value);
  const questions = cart.filter(byId);
  if (!questions.length) { $('#assignMsg').textContent = '먼저 문제를 담아 주세요.'; return; }
  if (!classes.length) { $('#assignMsg').textContent = '배정할 반을 골라 주세요.'; return; }
  const t = { id: 't' + Date.now().toString(36), title: $('#sheetTitle').value.trim() || '문법 서술형 평가', classes, questions, created: today() };
  localTests.push(t); saveLocalTests();
  $('#assignMsg').textContent = `${classes.join(', ')}에 '${t.title}'(${questions.length}문항)을 배정했습니다. 이 기기에서 바로 응시할 수 있어요.`;
  renderAssign();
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
    if (!t || !(await ask(`'${t.title}' 배정을 이 기기에서 지울까요?`, '삭제'))) return;
    localTests = localTests.filter(x => x.id !== t.id); saveLocalTests(); renderAssign();
  }
});
$('#copyTests').addEventListener('click', () => copyText(testsJson(), $('#testsMsg'), `시험 ${allTests().length}개를 복사했습니다. data/tests.json 내용을 통째로 이것으로 바꾸세요.`));
$('#dlTests').addEventListener('click', () => download(testsJson(), 'tests.json'));

/* 성적 (선생님) */
$('#resTest').addEventListener('change', renderResults);
$('#view-results').addEventListener('click', e => {
  const u = e.target.closest('[data-res-user]');
  if (u) {
    const hit = Auth.resultsOnThisDevice().find(r => r.user.id === u.dataset.resUser && r.result.testId === $('#resTest').value);
    if (hit) showReport(hit.result, hit.user, $('#resReport'), 'resReport');
    return;
  }
  if (e.target.closest('[data-back]')) { renderResults(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-print]')) { try { window.print(); } catch {} }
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
// 다른 탭에서 시험이 배정되면 반영
addEventListener('storage', e => { if (e.key === LOCAL_TESTS) { localTests = sanitizeTests(Auth.local.get(LOCAL_TESTS, []), '이 기기'); if (user && !exam) { refreshBadges(); route(); } } });

/* =========================================================
   시작: 문제 · 계정 · 시험을 함께 불러옴
   ========================================================= */
const getJson = url => fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); });
Promise.allSettled([getJson('data/questions.json'), getJson('data/users.json'), getJson('data/tests.json')]).then(([qs, us, ts]) => {
  if (qs.status === 'fulfilled') base = sanitize(qs.value, 'questions.json');
  else { loadError = true; console.error('[문제은행] 문제 파일을 불러오지 못했습니다', qs.reason); }
  if (us.status === 'fulfilled') Auth.setUsers(us.value);
  else console.error('[문제은행] 계정 파일을 불러오지 못했습니다', us.reason);
  if (ts.status === 'fulfilled') baseTests = sanitizeTests(ts.value, 'tests.json');
  else console.warn('[문제은행] 시험 파일이 없거나 읽지 못했습니다 (배정 시험 없이 진행)', ts.reason);
  const s = Auth.current();
  if (s) enter(s);
  else showLogin(us.status === 'fulfilled' ? '' : '계정 정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.');
});
}
