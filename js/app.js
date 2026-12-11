{
const TYPES = { 'error-fix': '어법 수정', arrange: '배열 영작', condition: '조건 영작', transform: '문장 전환', blank: '빈칸 완성' };
const LEVELS = { 1: '기본', 2: '중급', 3: '심화' };
const STATUS = { correct: '정답', wrong: '오답', review: '확인 필요' };
const LONG = new Set(['arrange', 'condition', 'transform']);
const VIEWS = ['bank', 'notes', 'test', 'admin'];
const LEGACY = { attempts: 'gq.attempts.v1', custom: 'gq.custom.v1', cart: 'gq.cart.v1' }; // 로그인 도입 전 저장 키

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rich = s => esc(s).replace(/&lt;(\/?)u&gt;/g, '<$1u>');   // 제시 문장은 밑줄 <u>만 허용
const plain = s => String(s ?? '').replace(/<[^>]+>/g, '');

/* ---------- 문제 형식 검사: 잘못된 문제는 건너뛰고 콘솔에 이유를 남김 ---------- */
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
  for (const q of Array.isArray(list) ? list : []) {
    const err = problem(q) || (seen.has(q.id) ? '중복 id' : '');
    if (err) { console.warn(`[문제은행] ${source} 문제 건너뜀 (${q?.id ?? '?'}): ${err}`); continue; }
    seen.add(q.id);
    out.push({ ...q, level: [1, 2, 3].includes(+q.level) ? +q.level : 2, points: +q.points > 0 ? +q.points : 1 });
  }
  return out;
}

/* ---------- 상태 ---------- */
let base = [];
let user = null, store = null;            // 로그인한 계정과 그 계정 전용 저장소
let custom = [], attempts = {}, cart = [];
let typeFilter = '', loadError = false;
let currentId = null, built = [], similarFrom = null;

const all = () => [...base, ...custom.filter(c => !base.some(b => b.id === c.id))];
const byId = id => all().find(q => q.id === id);

function loadUserData() {
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const arr = v => (Array.isArray(v) ? v : []);
  // 로그인 도입 전 기록이 있으면 처음 로그인한 계정으로 한 번만 옮김
  const legacy = Auth.local.get(LEGACY.attempts, null);
  if (legacy && !store.get('attempts', null)) {
    store.set('attempts', legacy); store.set('custom', Auth.local.get(LEGACY.custom, [])); store.set('cart', Auth.local.get(LEGACY.cart, []));
  }
  Object.values(LEGACY).forEach(k => Auth.local.del(k));
  attempts = obj(store.get('attempts', {}));
  custom = sanitize(store.get('custom', []), '내 문제').map(q => ({ ...q, custom: true }));
  cart = arr(store.get('cart', []));
}
const saveAttempts = () => store.set('attempts', attempts);
const saveCart = () => store.set('cart', cart);
const saveCustom = () => store.set('custom', custom);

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

/* 비슷한 문제: 같은 문법 항목 중 아직 못 맞힌 문제 우선, 없으면 같은 유형 */
function similarTo(q) {
  const pool = all().filter(x => x.id !== q.id);
  const rank = x => (!attempts[x.id] ? 0 : attempts[x.id].status !== 'correct' ? 1 : 2);
  const pick = list => {
    if (!list.length) return null;
    const best = Math.min(...list.map(rank));
    const c = list.filter(x => rank(x) === best);
    return c[Math.floor(Math.random() * c.length)];
  };
  return pick(pool.filter(x => x.topic === q.topic)) || pick(pool.filter(x => x.type === q.type));
}

/* ---------- 필터 · 목록 ---------- */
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
  $('#list').innerHTML = list.length ? list.map(q => itemHTML(q)).join('') : '<li class="empty">조건에 맞는 문제가 없습니다.</li>';
  if (!currentId || !byId(currentId)) select(list[0]?.id, false);
}

function renderHero() {
  const done = Object.keys(attempts).filter(byId);
  const right = done.filter(id => attempts[id].status === 'correct').length;
  $('#heroStats').innerHTML = [['전체 문항', all().length], ['문법 항목', new Set(all().map(q => q.topic)).size], ['내가 푼 문제', done.length], ['내 정답률', done.length ? Math.round(right / done.length * 100) + '%' : '-']]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

/* ---------- 문제 풀기 ---------- */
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
  const from = similarFrom && byId(similarFrom);
  el.innerHTML = `
    ${from ? `<div class="notice">‘${esc(q.topic)}’ 비슷한 문제예요. 이번엔 맞혀 볼까요?</div>` : ''}
    <div class="qno"><span class="num">${idx}</span><span class="tag t">${TYPES[q.type]}</span><span class="tag">${esc(q.topic)}</span><span>${LEVELS[q.level]} · ${q.points}점</span>
      ${prev ? `<span class="last">지난 기록 ${statusMark(q.id)} ${prev.tries || 1}회</span>` : ''}</div>
    <p class="prompt">${esc(q.prompt)}</p>
    ${q.sentence ? `<div class="box">${rich(q.sentence)}</div>` : ''}
    ${q.korean ? `<div class="box kr">${esc(q.korean)}</div>` : ''}
    ${q.conditions?.length ? `<ol class="conds">${q.conditions.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    ${q.start ? `<p class="muted" style="margin:0">주어진 말 <b>${esc(q.start)}</b>(으)로 시작</p>` : ''}
    ${q.words?.length ? `<div class="fields"><div class="chips" id="chips">${Grader.shuffleOrder(q.words, q.fields[0].answers, Math.random() * 2 ** 32).map(i => `<button type="button" class="chip" data-i="${i}">${esc(q.words[i])}</button>`).join('')}</div>
      <div class="actions"><button type="button" class="btn line sm" id="undoChip">한 단어 되돌리기</button><button type="button" class="btn line sm" id="resetChip">다시 배열</button></div></div>` : ''}
    <form id="answerForm" class="fields" autocomplete="off">
      ${q.fields.map((f, i) => {
        const wc = (f.checks || []).some(c => c.type === 'words');
        const input = LONG.has(q.type)
          ? `<textarea id="ans${i}" rows="2" spellcheck="false" autocapitalize="sentences" placeholder="영어로 답을 쓰세요"></textarea>`
          : `<input id="ans${i}" spellcheck="false" autocapitalize="none" placeholder="답 입력">`;
        return `<label>${esc(f.label || '답')}${input}${wc ? `<span class="wc" data-wc="${i}">0단어</span>` : ''}</label>`;
      }).join('')}
      <div class="actions"><button type="submit" class="btn">제출하고 채점</button><button type="button" class="btn line" id="nextQ">다음 문제</button></div>
    </form>
    <div id="result"></div>`;
  updateWordCounts();
}

function updateWordCounts() {
  document.querySelectorAll('[data-wc]').forEach(s => { s.textContent = `${Grader.countWords($('#ans' + s.dataset.wc)?.value)}단어`; });
}

function syncChips() {
  const q = byId(currentId);
  let s = built.map(i => q.words[i]).join(' ');
  if (s) s = s[0].toUpperCase() + s.slice(1);
  $('#ans0').value = s;
  document.querySelectorAll('#chips .chip').forEach(c => { const u = built.includes(+c.dataset.i); c.classList.toggle('used', u); c.disabled = u; });
  updateWordCounts();
}

function submitAnswer() {
  const q = byId(currentId); if (!q) return;
  const answers = q.fields.map((_, i) => $('#ans' + i)?.value ?? '');
  if (answers.every(a => !a.trim())) { $('#result').innerHTML = '<div class="verdict wrong">답을 입력하세요.</div>'; return; }
  const r = Grader.gradeQuestion(q, answers);
  attempts[q.id] = { status: r.status, score: r.score, max: r.max, at: Date.now(), tries: (attempts[q.id]?.tries || 0) + 1 };
  saveAttempts();
  renderResult(q, answers, r);
  refreshBadges(); renderHero();
  const tags = document.querySelector(`#list .item[data-id="${CSS.escape(q.id)}"] .tags`);
  if (tags) { tags.querySelector('.st')?.remove(); tags.insertAdjacentHTML('beforeend', statusMark(q.id)); }
  $('#result').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function renderResult(q, answers, r) {
  const ok = r.status === 'correct';
  const head = { correct: '정답입니다', review: '조건 충족 · 선생님 확인 필요', wrong: r.score > 0 ? '부분 정답' : '오답입니다' }[r.status];
  const fl = { correct: '<span class="pass">✓ 정답</span>', wrong: '<span class="fail">✗ 오답</span>', review: '<span class="st review">△ 확인 필요</span>', empty: '<span class="fail">미작성</span>' };
  const sim = ok ? null : similarTo(q);
  const expl = q.explanation ? `<div class="expl${ok ? '' : ' strong'}"><b>${ok ? '해설' : '왜 틀렸을까요?'}</b><p>${esc(q.explanation)}</p></div>` : '';
  $('#result').innerHTML = `
    <div class="verdict ${r.status}">${head}<span>${r.score} / ${r.max}점</span></div>
    ${ok ? '' : expl}
    ${ok ? '' : `<div class="actions">
      ${sim ? `<button type="button" class="btn" id="similar" data-id="${esc(sim.id)}">비슷한 문제 풀기 · ${esc(sim.topic)}</button>` : ''}
      <button type="button" class="btn line" id="retry">다시 풀기</button></div>`}
    ${q.fields.map((f, i) => {
      const fr = r.fields[i];
      return `<div class="fres ${fr.status}">
        <div><b>${esc(f.label || '답')}</b> · ${fl[fr.status]}</div>
        <div>내 답: ${answers[i].trim() ? esc(answers[i]) : '<span class="muted">(없음)</span>'}</div>
        ${fr.checks.length ? `<ul>${fr.checks.map(c => `<li class="${c.pass ? 'pass' : 'fail'}">${c.pass ? '✓' : '✗'} ${esc(c.label)}</li>`).join('')}</ul>` : ''}
        ${fr.status !== 'correct' ? `<div class="model">모범 답안: <b>${f.answers.map(esc).join('</b> / <b>')}</b></div>` : ''}
      </div>`;
    }).join('')}
    ${r.status === 'review' ? `<p class="muted">정답 목록에 없는 표현이지만 조건은 모두 맞았습니다. 확인 후 인정할 수 있어요.</p><button type="button" class="btn line sm" id="accept">맞은 것으로 처리</button>` : ''}
    ${ok ? expl : ''}`;
}

function nextQuestion() {
  const list = filtered(); if (!list.length) return;
  const i = list.findIndex(q => q.id === currentId);
  select(list[(i + 1) % list.length].id);
}

/* ---------- 오답노트 ---------- */
function renderNotes() {
  const done = Object.keys(attempts).filter(byId);
  const right = done.filter(id => attempts[id].status === 'correct').length;
  const review = done.filter(id => attempts[id].status === 'review').length;
  $('#stats').innerHTML = [['푼 문제', done.length], ['정답률', done.length ? Math.round(right / done.length * 100) + '%' : '-', 'hl'], ['오답', done.length - right - review], ['확인 필요', review]]
    .map(([k, v, c]) => `<div class="stat ${c || ''}">${k}<b>${v}</b></div>`).join('');
  const notes = done.filter(id => attempts[id].status !== 'correct').sort((a, b) => (attempts[b].at || 0) - (attempts[a].at || 0));
  $('#notesList').innerHTML = notes.length
    ? notes.map(id => {
        const q = byId(id), sim = similarTo(q);
        return itemHTML(q, { noSel: true, side: `${sim ? `<button type="button" class="btn line sm sim" data-id="${esc(sim.id)}" data-from="${esc(id)}">비슷한 문제</button>` : ''}<button type="button" class="btn sm retry" data-id="${esc(id)}">다시 풀기</button>` });
      }).join('')
    : '<li class="empty">틀린 문제가 없습니다. 문제 풀기에서 시작해 보세요.</li>';
}

/* ---------- 시험지 ---------- */
function renderTest() {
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

/* ---------- 문제 등록 ---------- */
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

// 등록한 문제의 모범 답안이 자기 조건을 통과하는지 확인 (예: 단어 수 조건과 정답이 어긋나는 실수 방지)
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

/* ---------- 화면 전환 ---------- */
function refreshBadges() {
  $('#noteCount').textContent = Object.keys(attempts).filter(id => byId(id) && attempts[id].status !== 'correct').length || '';
  $('#cartCount').textContent = cart.filter(byId).length || '';
}

function toggleCart(id) {
  cart = cart.includes(id) ? cart.filter(x => x !== id) : [...cart, id];
  saveCart();
  document.querySelectorAll(`.cart[data-id="${CSS.escape(id)}"]`).forEach(b => { const on = cart.includes(id); b.textContent = on ? '담김' : '담기'; b.setAttribute('aria-pressed', on); });
  refreshBadges();
}

function route() {
  if (!user) return;
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'bank';
  VIEWS.forEach(x => { $('#view-' + x).hidden = x !== v; });
  $('#hero').hidden = v !== 'bank';
  document.querySelectorAll('.nav a').forEach(a => a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ({ bank: () => { renderHero(); renderList(); }, notes: renderNotes, test: renderTest, admin: renderCustom })[v]();
}

function goSolve(id, from = null) {
  typeFilter = ''; $('#q').value = ''; $('#fTopic').value = ''; $('#fLevel').value = '';
  fillFilters();
  if (location.hash !== '#bank') history.replaceState(null, '', '#bank');
  currentId = id; route(); select(id, true, from);
}

/* ---------- 로그인 ---------- */
function enter(session) {
  user = session; store = Auth.store(user.id);
  loadUserData();
  currentId = null; typeFilter = '';
  $('#userName').textContent = `${user.name} 님`;
  document.body.dataset.auth = 'in';
  fillFilters(); refreshBadges(); route();
}

function showLogin(msg = '') {
  user = null; store = null; attempts = {}; custom = []; cart = [];
  document.body.dataset.auth = 'out';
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

/* ---------- 이벤트 ---------- */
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
  updateWordCounts();
});
$('#solver').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (chip) { built.push(+chip.dataset.i); syncChips(); return; }
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'undoChip') { built.pop(); syncChips(); }
  else if (t.id === 'resetChip') { built = []; syncChips(); }
  else if (t.id === 'nextQ') nextQuestion();
  else if (t.id === 'retry') { const from = similarFrom; select(currentId, false, from); $('#solver').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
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
$('#clearRecords').addEventListener('click', e => {
  const b = e.currentTarget;
  if (b.dataset.armed) { attempts = {}; saveAttempts(); delete b.dataset.armed; b.textContent = '기록 지우기'; renderNotes(); refreshBadges(); }
  else { b.dataset.armed = 1; b.textContent = '한 번 더 누르면 삭제'; setTimeout(() => { delete b.dataset.armed; b.textContent = '기록 지우기'; }, 4000); }
});

$('#showKey').addEventListener('change', renderTest);
$('#sheetList').addEventListener('click', e => { const b = e.target.closest('.rm'); if (b) { toggleCart(b.dataset.id); renderTest(); } });
$('#clearCart').addEventListener('click', () => { cart = []; saveCart(); refreshBadges(); renderTest(); });
$('#printBtn').addEventListener('click', () => { try { window.print(); } catch {} });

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
$('#copyJson').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(exportJson()); $('#copyMsg').textContent = `${custom.length}문항을 복사했습니다. questions.json 배열 안에 붙여 넣으세요.`; }
  catch { $('#copyMsg').textContent = '복사가 막혀 있습니다. JSON 내려받기를 쓰세요.'; }
});
$('#dlJson').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
  a.download = 'my-questions.json'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

addEventListener('hashchange', route);

/* ---------- 시작: 문제와 계정을 함께 불러옴 ---------- */
const getJson = url => fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); });
Promise.allSettled([getJson('data/questions.json'), getJson('data/users.json')]).then(([qs, us]) => {
  if (qs.status === 'fulfilled') base = sanitize(qs.value, 'questions.json');
  else { loadError = true; console.error('[문제은행] 문제 파일을 불러오지 못했습니다', qs.reason); }
  if (us.status === 'fulfilled') Auth.setUsers(us.value);
  else console.error('[문제은행] 계정 파일을 불러오지 못했습니다', us.reason);
  const s = Auth.current();
  if (s) enter(s);
  else showLogin(us.status === 'fulfilled' ? '' : '계정 정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.');
});
}
