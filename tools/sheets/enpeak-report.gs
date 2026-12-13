/**
 * 엔픽영어 위클리 리포트 — 문법 문제은행 결과 자동 채우기 (Google Apps Script)
 *
 * 설치: 위클리 리포트 시트 → 확장 프로그램 → Apps Script → 이 파일 내용을 통째로 붙여 넣고 저장
 *       → 시트를 새로고침하면 메뉴에 [엔픽 문법]이 생깁니다. (자세한 순서: docs/주간리포트-연동.md)
 *
 * 하는 일
 *  1) [문법·독해 줄 추가]  사이트에 계정이 있는 학생 카드에
 *       "문법 단원 | … | 문법 테스트 | …" 줄과 "독해 테스트 | … | 독해 정답률 | …" 줄을 넣음 (한 번만)
 *  2) [리포트 채우기]  각 주차 칸에 그 주에 본 배정 시험의 문법 단원·독해 유형, 정답률(재시험 포함), 통과 ✓ 를 채움
 *
 * 통과 기준: 80% 초과면 바로 통과. 80% 이하면 문법은 사이트가 내준 재시험을 끝까지,
 *           독해는 같은 지문 확인 문제를 마쳐야 통과(✓). 한 시험에 문법·독해가 섞이면 따로 계산.
 * 시험을 안 본 주차 칸은 건드리지 않습니다.
 */

var CFG = {
  site: 'https://moonwoonki-bit.github.io/grammar-bank/',
  apiKey: 'AIzaSyB0OIPotla8ttpzbzfBS_oYCuIkl-iRsj0',   // 공개 값 (보호는 Firebase 보안 규칙이 맡음)
  projectId: 'enpeakryan',
  loginDomain: 'enpeak.example.com',
  sheetPrefix: 'Winter_',          // 이 이름으로 시작하는 탭만 처리
  labelTopic: '문법 단원',
  labelTest: '문법 테스트',
  labelRTopic: '독해 테스트',
  labelRTest: '독해 정답률',
  afterLabel: '독해 진도',          // 문법 줄(그 아래 독해 줄)을 이 줄 바로 아래에 넣음
  afterLabels2: ['과제수행', '학습내역', '단어 2회'],   // 1·2학년 탭처럼 '독해 진도' 줄이 없는 카드는 이 줄 아래
  maxTopics: 3
};

/* ---------------- 순수 계산 (Node 테스트 가능) ---------------- */

// "학습 기간 : 26/11/30~12/6" → [시작, 끝 다음날) (한국 시간 기준 ms)
function parsePeriod(text) {
  var m = String(text || '').match(/(\d{2,4})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*[~∼-]\s*(?:(\d{2,4})\s*\/\s*)?(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!m) return null;
  var y1 = +m[1] < 100 ? 2000 + +m[1] : +m[1], mo1 = +m[2], d1 = +m[3];
  var y2 = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : (+m[5] < mo1 ? y1 + 1 : y1), mo2 = +m[5], d2 = +m[6];
  var KST = 9 * 3600e3;
  return { start: Date.UTC(y1, mo1 - 1, d1) - KST, end: Date.UTC(y2, mo2 - 1, d2 + 1) - KST };
}

// 시트 값(2차원 배열)에서 학생 카드 찾기: "이름 / 반" 칸 + 두 칸 오른쪽 "학습 기간 : …"
function findCards(values) {
  var cards = [];
  for (var r = 0; r < values.length; r++) {
    for (var c = 0; c + 2 < values[r].length; c++) {
      var a = String(values[r][c] || '').trim(), b = String(values[r][c + 2] || '');
      if (!/학습\s*기간/.test(b)) continue;
      var m = a.match(/^(.+?)\s*\/\s*(\S+)$/);
      var p = parsePeriod(b);
      if (!m || !p) continue;
      // 카드 범위: 다음 카드 머리줄 전까지 (최대 12줄)
      var last = r;
      for (var k = r + 1; k < Math.min(values.length, r + 13); k++) {
        if (/학습\s*기간/.test(String(values[k][c + 2] || ''))) break;
        last = k;
      }
      cards.push({ row: r, col: c, name: m[1].trim(), cls: m[2].trim(), start: p.start, end: p.end, last: last });
    }
  }
  return cards;
}

// 카드 안에서 라벨 칸 찾기 → 값은 라벨 오른쪽 칸
function findLabel(values, card, label) {
  for (var r = card.row + 1; r <= card.last; r++)
    for (var dc = 0; dc <= 2; dc += 2)
      if (String(values[r][card.col + dc] || '').trim() === label) return { row: r, col: card.col + dc + 1 };
  return null;
}

var RETEST_RE = /^재시험\s*(\d+)차\s*·\s*(.+)$/;

var isReadingId = function (id) { return /^r\d+$/.test(String(id)); };

// 한 학생·한 주의 결과 요약. results: 그 학생의 전체 결과, pending: 아직 안 본 재시험의 원래 시험 제목 목록
// part: 'g' 문법(기본) / 'r' 독해 — 한 시험에 섞여 있으면 그 부분 문항 점수만으로 계산
function summarizeWeek(results, pending, topicOf, start, end, cut, part) {
  cut = cut == null ? 80 : cut;
  var mineQ = function (id) { return part === 'r' ? isReadingId(id) : !isReadingId(id); };
  var has = function (r) { var ids = r.questionIds || []; return ids.length ? ids.some(mineQ) : part !== 'r'; };
  var pct = function (r) {
    var ids = r.questionIds || [], items = Array.isArray(r.items) ? r.items : [];
    if (items.length === ids.length && !ids.every(mineQ)) {
      var s = 0, m = 0;
      ids.forEach(function (id, i) { if (mineQ(id) && items[i]) { s += +items[i].score || 0; m += +items[i].max || 0; } });
      return m ? Math.round(s / m * 100) : 0;
    }
    return r.max ? Math.round(r.score / r.max * 100) : 0;
  };
  var base = results.filter(function (r) { return !r.self && !RETEST_RE.test(r.title || '') && r.at >= start && r.at < end && has(r); })
    .sort(function (a, b) { return a.at - b.at; });
  if (!base.length) return null;
  var topics = [], tests = [], allPass = true;
  base.forEach(function (t) {
    (t.questionIds || []).forEach(function (id) { var tp = mineQ(id) && topicOf(id); if (tp && topics.indexOf(tp) < 0) topics.push(tp); });
    var chain = results.filter(function (r) { var m = String(r.title || '').match(RETEST_RE); return m && m[2] === t.title && r.at >= t.at && has(r); })
      .sort(function (a, b) { return a.at - b.at; });
    var scores = [pct(t)].concat(chain.map(pct));
    var waiting = pending.indexOf(t.title) >= 0;
    // 통과: 마지막 점수가 기준 초과, 또는 내준 재시험을 끝까지 마침(남은 재시험 없음)
    var done = scores[scores.length - 1] > cut || (chain.length > 0 && !waiting);
    if (!done) allPass = false;
    var word = part === 'r' ? '확인 문제' : '재시험';
    tests.push(scores.join('→') + '%' + (done ? '' : waiting ? ' (' + word + ' 중)' : ' (' + word + ' 미배정)'));
  });
  var shown = topics.slice(0, CFG.maxTopics).join(', ') + (topics.length > CFG.maxTopics ? ' 외 ' + (topics.length - CFG.maxTopics) : '');
  return { topics: shown, test: tests.join(' / ') + (allPass ? ' ✓' : ''), pass: allPass };
}

// 시트 이름표 ↔ 사이트 학생 매칭 (이름+반, 반이 다르면 이름이 하나뿐일 때만)
function matchStudent(students, name, cls) {
  var same = students.filter(function (s) { return s.name === name; });
  var exact = same.filter(function (s) { return s.class === cls; });
  if (exact.length === 1) return exact[0];
  return same.length === 1 ? same[0] : null;
}

/* ---------------- Apps Script 부분 ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('엔픽 문법')
    .addItem('리포트 채우기 (지금 탭)', 'fillActiveSheet')
    .addItem('리포트 채우기 (Winter_ 탭 전체)', 'fillAllSheets')
    .addSeparator()
    .addItem('문법반 학생 카드에 문법·독해 줄 추가 (지금 탭)', 'addGrammarRows')
    .addItem('문법반 학생 카드에 문법·독해 줄 추가 (Winter_ 탭 전체)', 'addGrammarRowsAll')
    .addItem('선생님 계정 설정', 'setLogin')
    .addItem('매일 밤 자동 채우기 켜기/끄기', 'toggleNightly')
    .addToUi();
}

function setLogin() {
  var ui = SpreadsheetApp.getUi();
  var id = ui.prompt('사이트 선생님 아이디', '예: teacher', ui.ButtonSet.OK_CANCEL);
  if (id.getSelectedButton() !== ui.Button.OK) return;
  var pw = ui.prompt('사이트 선생님 비밀번호', '이 시트를 가진 구글 계정에만 저장됩니다.', ui.ButtonSet.OK_CANCEL);
  if (pw.getSelectedButton() !== ui.Button.OK) return;
  PropertiesService.getUserProperties().setProperties({ ENPEAK_ID: id.getResponseText().trim(), ENPEAK_PW: pw.getResponseText() });
  try { signIn_(); ui.alert('로그인 확인 완료. 이제 [리포트 채우기]를 누르세요.'); }
  catch (e) { ui.alert('로그인 실패: ' + e.message); }
}

function signIn_() {
  var p = PropertiesService.getUserProperties();
  var id = p.getProperty('ENPEAK_ID'), pw = p.getProperty('ENPEAK_PW');
  if (!id || !pw) throw new Error('먼저 [엔픽 문법 → 선생님 계정 설정]을 해 주세요.');
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + CFG.apiKey, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ email: id + '@' + CFG.loginDomain, password: 'enpeak#' + pw, returnSecureToken: true })
  });
  var b = JSON.parse(r.getContentText());
  if (!b.idToken) throw new Error('아이디 또는 비밀번호가 맞지 않습니다.');
  return b.idToken;
}

function fsVal_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal_);
  if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; for (var k in f) o[k] = fsVal_(f[k]); return o; }
  return null;
}
function fsDoc_(d) { var o = {}, f = d.fields || {}; for (var k in f) o[k] = fsVal_(f[k]); o._id = d.name.split('/').pop(); return o; }

function loadData_(minAt) {
  var tok = signIn_(), DB = 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId + '/databases/(default)/documents';
  var h = { Authorization: 'Bearer ' + tok };
  var list = function (coll) {
    var out = [], page = '';
    do {
      var r = JSON.parse(UrlFetchApp.fetch(DB + '/' + coll + '?pageSize=300' + (page ? '&pageToken=' + page : ''), { headers: h }).getContentText());
      (r.documents || []).forEach(function (d) { out.push(fsDoc_(d)); });
      page = r.nextPageToken || '';
    } while (page);
    return out;
  };
  var students = list('users').filter(function (u) { return u.role !== 'teacher'; })
    .map(function (u) { return { uid: u._id, id: u.loginId, name: u.name, class: u.class || '' }; });
  var q = { structuredQuery: { from: [{ collectionId: 'results' }], where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(minAt) } } } } };
  var rows = JSON.parse(UrlFetchApp.fetch(DB + ':runQuery', { method: 'post', contentType: 'application/json', headers: h, payload: JSON.stringify(q) }).getContentText());
  var results = rows.filter(function (x) { return x.document; }).map(function (x) {
    var r = fsDoc_(x.document); try { r.items = JSON.parse(r.items || '[]'); } catch (e) { r.items = []; } return r;
  });
  // 재시험이 남아 있는지: 학생 기록(userdata.drafts._retests)
  var uids = {}; results.forEach(function (r) { uids[r.uid] = 1; });
  var ids = Object.keys(uids), pending = {};
  var reqs = ids.map(function (u) { return { url: DB + '/userdata/' + u, headers: h, muteHttpExceptions: true }; });
  UrlFetchApp.fetchAll(reqs).forEach(function (r, i) {
    pending[ids[i]] = [];
    if (r.getResponseCode() !== 200) return;
    try {
      var d = fsDoc_(JSON.parse(r.getContentText())), drafts = JSON.parse(d.drafts || '{}');
      (drafts._retests || []).forEach(function (t) { pending[ids[i]].push(t.baseTitle); });
    } catch (e) {}
  });
  var qs = JSON.parse(UrlFetchApp.fetch(CFG.site + 'data/questions.json').getContentText()), topic = {};
  qs.forEach(function (x) { topic[x.id] = x.topic; });
  // 독해 문항 유형 (회원 전용 칸; 규칙이 옛 버전이면 건너뜀)
  try { list('readingQuestions').forEach(function (x) { try { topic[x._id] = JSON.parse(x.data).type; } catch (e) {} }); } catch (e) {}
  return { students: students, results: results, pending: pending, topicOf: function (id) { return topic[id]; } };
}

function fillSheets_(sheets) {
  var plans = sheets.map(function (sh) { var v = sh.getDataRange().getValues(); return { sh: sh, v: v, cards: findCards(v) }; });
  var minAt = Math.min.apply(null, plans.map(function (p) { return Math.min.apply(null, p.cards.map(function (c) { return c.start; }).concat([Date.now()])); }));
  var data = loadData_(minAt), filled = 0, noRow = {}, noMatch = {};
  plans.forEach(function (p) {
    p.cards.forEach(function (card) {
      var s = matchStudent(data.students, card.name, card.cls);
      if (!s) return;
      var mine = data.results.filter(function (r) { return r.uid === s.uid; });
      [['g', CFG.labelTopic, CFG.labelTest], ['r', CFG.labelRTopic, CFG.labelRTest]].forEach(function (k) {
        var sum = summarizeWeek(mine, data.pending[s.uid] || [], data.topicOf, card.start, card.end, null, k[0]);
        if (!sum) return;
        var a = findLabel(p.v, card, k[1]), b = findLabel(p.v, card, k[2]);
        if (!a || !b) { noRow[card.name] = 1; return; }
        p.sh.getRange(a.row + 1, a.col + 1).setValue(sum.topics);
        p.sh.getRange(b.row + 1, b.col + 1).setValue(sum.test);
        filled++;
      });
    });
  });
  var msg = '문법·독해 결과 ' + filled + '칸을 채웠습니다.';
  if (Object.keys(noRow).length) msg += '\n줄이 없는 학생: ' + Object.keys(noRow).join(', ') + ' → [문법·독해 줄 추가]를 먼저 실행하세요.';
  return msg;
}

function fillActiveSheet() { SpreadsheetApp.getUi().alert(fillSheets_([SpreadsheetApp.getActiveSheet()])); }
function fillAllSheets() {
  var all = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getName().indexOf(CFG.sheetPrefix) === 0; });
  SpreadsheetApp.getUi().alert(fillSheets_(all));
}
function nightlyFill() {   // 자동 실행용 (알림창 없이)
  var all = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getName().indexOf(CFG.sheetPrefix) === 0; });
  console.log(fillSheets_(all));
}

function toggleNightly() {
  var ui = SpreadsheetApp.getUi(), ts = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'nightlyFill'; });
  if (ts.length) { ts.forEach(function (t) { ScriptApp.deleteTrigger(t); }); ui.alert('매일 밤 자동 채우기를 껐습니다.'); return; }
  ScriptApp.newTrigger('nightlyFill').timeBased().everyDays(1).atHour(23).inTimezone('Asia/Seoul').create();
  ui.alert('매일 밤 11시쯤 자동으로 채웁니다.');
}

// 사이트에 계정이 있는 학생 카드에 문법 줄 추가 (이미 있으면 건너뜀)
function addGrammarRows() { SpreadsheetApp.getUi().alert(addRows_([SpreadsheetApp.getActiveSheet()])); }
function addGrammarRowsAll() {
  var all = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getName().indexOf(CFG.sheetPrefix) === 0; });
  SpreadsheetApp.getUi().alert(addRows_(all));
}
function addRows_(sheets) {
  var students = loadData_(Date.now()).students, lines = [];
  sheets.forEach(function (sh) {
    var v = sh.getDataRange().getValues(), cards = findCards(v);
    var rows = {};   // 카드 머리줄 → 그 행의 모든 주차 카드
    cards.forEach(function (c) { (rows[c.row] = rows[c.row] || []).push(c); });
    var heads = Object.keys(rows).map(Number).sort(function (a, b) { return b - a; });   // 아래부터 넣어야 위쪽 행 번호가 안 바뀜
    var added = [];
    heads.forEach(function (r) {
      var first = rows[r][0];
      if (!matchStudent(students, first.name, first.cls)) return;
      var g = findLabel(v, first, CFG.labelTopic), rd = findLabel(v, first, CFG.labelRTopic);
      if (g && rd) return;
      var anchor = g || findLabel(v, first, CFG.afterLabel);
      for (var k = 0; !anchor && k < CFG.afterLabels2.length; k++) anchor = findLabel(v, first, CFG.afterLabels2[k]);
      if (!anchor) return;
      var put = function (at, l1, l2) {   // at: 1부터 세는 행 번호
        sh.insertRowAfter(at - 1);
        rows[r].forEach(function (c) {
          sh.getRange(at, c.col + 1).setValue(l1); sh.getRange(at, c.col + 2).clearContent();
          sh.getRange(at, c.col + 3).setValue(l2); sh.getRange(at, c.col + 4).clearContent();
        });
      };
      var at = anchor.row + 2;
      if (!g) { put(at, CFG.labelTopic, CFG.labelTest); at++; }
      if (!rd) put(at, CFG.labelRTopic, CFG.labelRTest);
      added.push(first.name);
    });
    if (added.length) lines.push(sh.getName() + ': ' + added.reverse().join(', '));
  });
  return lines.length ? '문법·독해 줄을 넣었습니다.\n' + lines.join('\n') : '새로 넣을 학생이 없습니다. (사이트 계정과 이름이 같은 학생만 넣습니다)';
}

if (typeof module !== 'undefined') module.exports = { parsePeriod: parsePeriod, findCards: findCards, findLabel: findLabel, summarizeWeek: summarizeWeek, matchStudent: matchStudent };
