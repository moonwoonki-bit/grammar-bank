/* 서술형 채점기: 브라우저(window.Grader)와 Node(require) 양쪽에서 동작 */
(function (root) {
  const CONTRACTIONS = [
    [/\bwon't\b/g, 'will not'], [/\bcan't\b/g, 'cannot'], [/\bshan't\b/g, 'shall not'],
    [/n't\b/g, ' not'], [/'m\b/g, ' am'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will']
  ];

  // 비교용 정규화: 따옴표 통일, 소문자, 쉼표·끝 문장부호 무시, 공백 정리, 축약형 풀기
  function normalize(s) {
    let t = String(s || '')
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”]/g, '"')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    for (const [re, rep] of CONTRACTIONS) t = t.replace(re, rep);
    return t
      .replace(/\bcan not\b/g, 'cannot')
      .replace(/\b(mr|mrs|ms|dr|mt|st|jr|sr|vs)\./g, '$1')   // 약어 마침표(Mr. Kim = Mr Kim)
      .replace(/[,;"]/g, ' ')
      .replace(/[.!?]+$/g, '')
      .replace(/\s+([.!?])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // 단어 수: 공백 기준, 축약형은 1단어 (내신 관례)
  function countWords(s) {
    const t = String(s || '').replace(/[.,!?;:"]/g, ' ').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function hasPhrase(answer, phrase) {
    const a = ' ' + normalize(answer).replace(/[.!?]/g, ' ') + ' ';
    const p = normalize(phrase).replace(/[.!?]/g, ' ').replace(/\s+/g, ' ').trim();
    return a.replace(/\s+/g, ' ').includes(' ' + p + ' ');
  }

  function runCheck(check, answer) {
    switch (check.type) {
      case 'includes': return hasPhrase(answer, check.value);
      case 'excludes': return !hasPhrase(answer, check.value);
      case 'startsWith': return normalize(answer).startsWith(normalize(check.value));
      case 'words': {
        const n = countWords(answer);
        return (check.min == null || n >= check.min) && (check.max == null || n <= check.max);
      }
      case 'usesAll': { // 배열 영작: 주어진 단어를 모두, 정확히 한 번씩
        const want = (check.value || []).flatMap(w => normalize(w).replace(/[.!?]/g, '').split(' ')).filter(Boolean).sort();
        const got = normalize(answer).replace(/[.!?]/g, '').split(' ').filter(Boolean).sort();
        return want.length === got.length && want.every((w, i) => w === got[i]);
      }
      default: return true;
    }
  }

  function checkLabel(c) {
    if (c.label) return c.label;
    switch (c.type) {
      case 'includes': return `'${c.value}' 포함`;
      case 'excludes': return `'${c.value}' 사용 금지`;
      case 'startsWith': return `'${c.value}'(으)로 시작`;
      case 'words':
        if (c.min != null && c.min === c.max) return `${c.min}단어`;
        return `${c.min ?? 1}~${c.max ?? ''}단어`;
      case 'usesAll': return '주어진 단어 모두 사용';
      default: return c.type;
    }
  }

  // 결과 status: correct(정답) | review(조건 충족, 교사 확인) | wrong(오답) | empty
  function gradeField(field, answer) {
    const checks = (field.checks || []).map(c => ({ label: checkLabel(c), pass: runCheck(c, answer) }));
    if (!String(answer || '').trim()) return { status: 'empty', checks, points: 0 };
    // O/X 고치기: 옳은 자리는 O 하나만 쓰면 됨 (o, ○, ◯, 0, ㅇ도 O로 봄)
    if ((field.answers || []).some(a => String(a).trim().toUpperCase() === 'O') && /^[oO○◯0ㅇ]$/.test(String(answer).trim())) answer = 'O';
    const n = normalize(answer);
    const exact = (field.answers || []).some(a => normalize(a) === n);
    const allPass = checks.length > 0 && checks.every(c => c.pass);
    // 정답 문장과 같아도 조건(단어 수 등)을 어기면 오답: 축약형(hadn't)은 1단어로 세므로 단어 수가 달라질 수 있음
    if (exact) return checks.every(c => c.pass) ? { status: 'correct', checks, points: 1 } : { status: 'wrong', checks, points: 0 };
    return { status: allPass ? 'review' : 'wrong', checks, points: 0 };
  }

  // 어법 수정 두 칸 짝맞춤: 학생이 고친 문장이 정답(첫 '틀린 부분' + 각 '고친 표현')으로 고친 문장 중 하나와 같아야 함
  // (예: me become → to become 은 두 칸 각각은 정답 목록에 있지만 me가 사라져 틀림)
  function pairOk(q, answers) {
    const N = s => normalize(s).replace(/[.!?]/g, ' ').replace(/\s+/g, ' ').trim();
    const fix = (a, b) => { const s = N(q.sentence), x = N(a), i = (' ' + s + ' ').indexOf(' ' + x + ' '); return x && i >= 0 ? (s.slice(0, i) + N(b) + s.slice(i + x.length)).replace(/\s+/g, ' ').trim() : null; };
    const [A, B] = q.fields.map(f => f.answers || []);
    const valid = new Set(B.map(b => fix(A[0], b)).filter(Boolean));
    const got = fix((answers || [])[0], (answers || [])[1]);
    return !valid.size || got == null || valid.has(got);
  }

  function gradeQuestion(q, answers) {
    const max = q.points || 1;
    // 독해 객관식: 정답 번호 하나
    if (q.format === 'choice') {
      const a = String((answers || [])[0] ?? '').trim(), ok = a !== '' && a === String(q.answer);
      return { status: ok ? 'correct' : 'wrong', fields: [{ status: a ? (ok ? 'correct' : 'wrong') : 'empty', checks: [], points: ok ? 1 : 0 }], score: ok ? max : 0, max };
    }
    // 우리말 쓰기 등: 자동 채점 없이 선생님 확인
    if (q.manual) {
      const fields = q.fields.map((f, i) => ({ status: String((answers || [])[i] ?? '').trim() ? 'review' : 'empty', checks: [], points: 0 }));
      return { status: fields.every(f => f.status === 'review') ? 'review' : 'wrong', fields, score: 0, max };
    }
    const fields = q.fields.map((f, i) => gradeField(f, answers[i]));
    if (q.type === 'error-fix' && fields.length === 2 && q.sentence && fields.every(f => f.status === 'correct') && !pairOk(q, answers))
      Object.assign(fields[1], { status: 'wrong', points: 0, checks: [...fields[1].checks, { label: '틀린 부분과 고친 표현이 서로 맞음', pass: false }] });
    const correct = fields.filter(f => f.status === 'correct').length;
    let status = 'wrong';
    if (correct === fields.length) status = 'correct';
    else if (fields.every(f => f.status === 'correct' || f.status === 'review')) status = 'review';
    const score = Math.round(((q.points || 1) * correct / fields.length) * 10) / 10;
    return { status, fields, score, max: q.points || 1 };
  }

  // 배열 영작 단어 섞기: 섞은 순서가 어떤 정답과도 같지 않게 보장. seed가 같으면 결과도 같음(시험지 인쇄용)
  function shuffleOrder(words, answers, seed) {
    const n = (words || []).length, idx = [...Array(n).keys()];
    if (n < 2) return idx;
    let a = (seed >>> 0) || 1;
    const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const keys = (answers || []).map(x => normalize(x).replace(/[.!?]/g, ''));
    const looksAnswer = o => { const s = normalize(o.map(i => words[i]).join(' ')); return keys.includes(s) || o.every((v, i) => v === i); };
    let order = idx;
    for (let tries = 0; tries < 50; tries++) {
      order = [...idx];
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      if (!looksAnswer(order)) return order;
    }
    return order;
  }

  function seedOf(str) { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

  const api = { shuffleOrder, seedOf, normalize, countWords, runCheck, checkLabel, gradeField, gradeQuestion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Grader = api;
})(typeof window !== 'undefined' ? window : globalThis);
