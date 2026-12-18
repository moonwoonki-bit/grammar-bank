/* 독해 변형문제: 유형 목록, 올리기 전 검사, 시험별 지문 묶음(pack)
 * 브라우저(window.Reading)와 Node(require) 양쪽에서 동작.
 * 지문·문항 원문은 저작권 때문에 이 저장소에 두지 않고 Firestore 회원 전용 칸에만 올림. */
(function (root) {
  const G = typeof module !== 'undefined' && module.exports ? require('./grader.js') : root.Grader;

  // 유형: 성적표·리포트에 그대로 쓰는 이름. choice = 5지선다, written = 서술형(fields), manual = 선생님 확인
  const TYPES = [
    ['글의 목적', 'choice', '큰 그림'], ['심경 변화', 'choice', '큰 그림'], ['주장', 'choice', '큰 그림'], ['요지', 'choice', '큰 그림'],
    ['주제', 'choice', '큰 그림'], ['제목', 'choice', '큰 그림'], ['밑줄 친 말의 뜻', 'choice', '큰 그림'],
    ['내용 일치', 'choice', '세부'], ['어법', 'choice', '세부'], ['어휘', 'choice', '세부'],
    ['빈칸 채우기', 'choice', '논리'], ['흐름에 맞지 않는 문장', 'choice', '논리'], ['글의 순서', 'choice', '논리'],
    ['문장 넣기', 'choice', '논리'], ['요약문 완성', 'choice', '논리'], ['긴 지문 묶음', 'choice', '논리'],
    ['요약문 빈칸 영작', 'written', '서술형'], ['틀린 어법 고쳐 쓰기', 'written', '서술형'], ['핵심 문장 배열', 'written', '서술형'],
    ['조건 맞춰 주제문 영작', 'written', '서술형'], ['빈칸 단어 형태 바꾸기', 'written', '서술형'],
    ['요지 우리말 쓰기', 'manual', '우리말']
  ].map(([name, format, group]) => ({ name, format, group }));
  const TYPE = Object.fromEntries(TYPES.map(t => [t.name, t]));
  const NUM = ['①', '②', '③', '④', '⑤'];
  const LIMIT = { text: 6000, field: 2000 };

  const s = v => (typeof v === 'string' ? v.trim() : '');
  const num = id => { const m = /^[pr](\d+)$/.exec(id || ''); return m ? +m[1] : 0; };
  const pad = (p, n) => p + String(n).padStart(3, '0');
  const key = q => [q.passage, q.type, s(q.prompt), s(q.display), JSON.stringify(q.choices || null), s(q.sentence), s(q.korean), JSON.stringify((q.fields || []).map(f => f.answers))].join('|');
  // 교재 문법 서술형(회원 전용): 문법 은행과 같은 유형·배점, 지문 없이 문항만
  const GTYPES = { 'error-fix': 2, blank: 2, arrange: 3, transform: 3, condition: 4, 'ox-fix': 3 };
  const isGrammar = q => q && q.kind === 'grammar';
  const LV = [1, 2, 3, 4, 5];
  const flat = t => s(t).replace(/\s+/g, ' ');

  /* 유형별 문항 본문(display) 규칙.
   * 겉(선택지·정답 번호·해설)이 멀쩡해도 본문이 비거나 자리 표시가 빠지면 학생은 풀 수 없다.
   * 예: 「글의 순서」인데 주어진 글이 없으면 단서가 사라져 답이 여러 개가 된다. */
  const hasBlank = d => /_{3,}/.test(d);
  const allNum = d => NUM.every(n => d.includes(n));
  const BODY = {
    '글의 순서': { want: d => ['(A)', '(B)', '(C)'].every(k => d.includes(k)), why: '(A) (B) (C) 세 덩어리가 모두' },
    '문장 넣기': { want: allNum, why: '① ~ ⑤ 다섯 자리가 모두' },
    '흐름에 맞지 않는 문장': { want: allNum, why: '① ~ ⑤ 다섯 문장 번호가 모두' },
    '빈칸 채우기': { want: hasBlank, why: '빈칸(___)이' },
    '요약문 완성': { want: hasBlank, why: '빈칸(___)이' },
    '요약문 빈칸 영작': { want: hasBlank, why: '빈칸(___)이' },
    '빈칸 단어 형태 바꾸기': { want: hasBlank, why: '빈칸(___)이' },
    '밑줄 친 말의 뜻': { want: d => /<u>[\s\S]*?<\/u>/.test(d), why: '밑줄(<u>…</u>)이' }
  };

  // 문항 → 화면·채점용 공통 모양 (문법 문항과 같은 칸: type·topic·fields·points)
  function toItem(q) {
    if (isGrammar(q)) return { ...q, level: LV.includes(+q.level) ? +q.level : 3, points: +q.points > 0 ? +q.points : defaultPoints(q) };
    const t = TYPE[q.type] || { format: 'choice' };
    const item = { ...q, kind: 'reading', rtype: q.type, topic: q.type, level: LV.includes(+q.level) ? +q.level : 2 };
    if (t.format === 'choice') { item.format = 'choice'; item.fields = [{ label: '답', answers: [String(q.answer)] }]; }
    if (t.format === 'manual') item.manual = true;
    item.points = +q.points > 0 ? +q.points : defaultPoints(q);
    return item;
  }
  // 난이도 4(고3) 이상 +1점: 문법 은행과 같은 규칙
  function defaultPoints(q) {
    if (isGrammar(q)) return (GTYPES[q.type] || 2) + (+q.level >= 4 ? 1 : 0);
    const f = (TYPE[q.type] || {}).format;
    return (f === 'choice' ? 2 : f === 'manual' ? 3 : 4) + (+q.level >= 4 ? 1 : 0);
  }

  function checkPassage(p) {
    if (!p || typeof p !== 'object') return '객체가 아님';
    if (!s(p.id)) return 'id 없음';
    if (s(p.text).length < 40) return '지문(text)이 비었거나 너무 짧음';
    if (p.text.length > LIMIT.text) return `지문이 너무 김 (${LIMIT.text}자 이하)`;
    if (p.source && typeof p.source !== 'object') return 'source 형식 오류';
    if (p.card && typeof p.card !== 'object') return 'card 형식 오류';
    if (p.scope && !Array.isArray(p.scope)) return 'scope는 목록이어야 함';
    return '';
  }

  function checkGrammar(q, topics) {
    const errs = [];
    if (!GTYPES[q.type]) errs.push(`알 수 없는 문법 유형(type): ${q.type} — ${Object.keys(GTYPES).join(', ')} 중 하나`);
    if (!s(q.topic)) errs.push('topic(문법 항목) 없음');
    else if (topics && !topics.includes(q.topic)) errs.push(`문법 항목 "${q.topic}"이(가) 분류표에 없음`);
    if (!LV.includes(+q.level)) errs.push('level은 1~5');
    if (!s(q.prompt)) errs.push('prompt(발문) 없음');
    if (!Array.isArray(q.fields) || !q.fields.length || q.fields.some(f => !Array.isArray(f.answers) || !f.answers.length || f.answers.some(a => !s(a)))) errs.push('fields 정답(answers) 없음');
    else if (G.gradeQuestion(q, q.fields.map(f => f.answers[0])).status !== 'correct') errs.push('모범답안이 자기 채점 조건에서 정답이 아님');
    if (q.type === 'arrange' && !Array.isArray(q.words)) errs.push('배열 문항에 words 없음');
    for (const k of ['prompt', 'sentence', 'korean', 'explanation']) if (q[k] != null && String(q[k]).length > LIMIT.field) errs.push(`${k}가 너무 김`);
    return errs;
  }

  // ptext: 이 문항이 쓰는 지문 글 (모르면 null). 빈칸·①~⑤·밑줄은 지문에 있어도 되므로 지문+본문을 함께 봄
  function checkQuestion(q, ptext = null) {
    if (!q || typeof q !== 'object') return ['객체가 아님'];
    if (isGrammar(q)) return checkGrammar(q);
    const errs = [], t = TYPE[q.type];
    if (!t) return [`알 수 없는 유형(type): ${q.type} — ${TYPES.map(x => x.name).join(', ')} 중 하나`];
    if (!s(q.passage)) errs.push('passage(지문 id) 없음');
    if (!s(q.prompt)) errs.push('prompt(발문) 없음');
    if (!LV.includes(+q.level)) errs.push('level은 1~5');
    if (!s(q.explanation)) errs.push('explanation(해설) 없음');
    const body = BODY[q.type], disp = s(q.display), all = [s(ptext), disp].join('\n');
    if (body && (disp || ptext != null)) {
      if (!all.trim()) errs.push(`${q.type}은(는) 지문이나 display(문항 본문)가 필요 — 지금은 학생이 풀 거리가 없음`);
      else if (!body.want(all)) errs.push(`지문·본문에 ${body.why} 있어야 함`);
    }
    for (const k of ['prompt', 'display', 'explanation', 'evidence']) if (q[k] != null && String(q[k]).length > LIMIT.field * (k === 'display' ? 3 : 1)) errs.push(`${k}가 너무 김`);
    if (t.format === 'choice') {
      if (!Array.isArray(q.choices) || q.choices.length !== 5 || q.choices.some(c => !s(c))) errs.push('선택지(choices) 5개가 필요');
      else if (new Set(q.choices.map(flat)).size !== 5) errs.push('같은 선택지가 있음');
      if (![1, 2, 3, 4, 5].includes(q.answer)) errs.push('answer는 정답 번호 1~5 (숫자)');
    } else {
      if (!Array.isArray(q.fields) || !q.fields.length) errs.push('서술형은 fields(정답 칸)가 필요');
      else q.fields.forEach((f, i) => {
        if (!Array.isArray(f.answers) || !f.answers.length || f.answers.some(a => !s(a))) { errs.push(`fields[${i}] 정답(answers) 없음`); return; }
        if (f.checks && !Array.isArray(f.checks)) { errs.push(`fields[${i}] checks 형식 오류`); return; }
        if (t.format === 'written') f.answers.forEach(a => {
          const r = G.gradeField(f, a);
          if (r.status !== 'correct') errs.push(`fields[${i}] 정답 "${a}"이(가) 정답으로 채점되지 않음`);
          const bad = r.checks.filter(c => !c.pass).map(c => c.label);
          if (bad.length) errs.push(`fields[${i}] 정답 "${a}"이(가) 조건을 못 지킴: ${bad.join(', ')}`);
        });
      });
      if (q.words && !Array.isArray(q.words)) errs.push('words 형식 오류');
    }
    if (q.grammar && (!Array.isArray(q.grammar) || q.grammar.some(g => !s(g)))) errs.push('grammar(문법 항목 태그)는 목록');
    return errs;
  }

  /* 올리기 전 검사: 묶음 { passages:[...], questions:[...] } + 이미 올린 은행 { passages, questions }
   * → 새 id(p001·r001…)를 붙인 결과. errors가 하나라도 있으면 올리지 않음 */
  function prepare(bundle, bank = {}, grammarTopics = null) {
    const errors = [], warnings = [];
    const have = { passages: arr(bank.passages), questions: arr(bank.questions) };
    let pn = Math.max(0, ...have.passages.map(p => num(p.id))), rn = Math.max(0, ...have.questions.map(q => num(q.id)));
    const byText = new Map(have.passages.map(p => [flat(p.text), p.id]));
    const map = new Map(), passages = [], questions = [];
    const seen = new Set(have.questions.map(key));
    if (Array.isArray(bundle)) bundle = fromList(bundle);
    if (!bundle || typeof bundle !== 'object') return { errors: ['JSON 최상위는 { "passages": [...], "questions": [...] } 모양이어야 합니다.'], warnings, passages, questions };

    arr(bundle.passages).forEach((p, i) => {
      const err = checkPassage(p);
      if (err) { errors.push(`지문 ${i + 1}(${p?.id ?? '?'}): ${err}`); return; }
      if (map.has(p.id)) { errors.push(`지문 ${i + 1}: id "${p.id}"가 두 번 나옴`); return; }
      const old = byText.get(flat(p.text));
      if (old) { map.set(p.id, old); warnings.push(`지문 ${p.id}: 이미 올린 지문(${old})과 같아 그 지문에 문항만 붙입니다.`); return; }
      const id = pad('p', ++pn);
      map.set(p.id, id); byText.set(flat(p.text), id);
      passages.push({ id, source: obj(p.source), text: p.text.trim(), card: obj(p.card), scope: arr(p.scope).map(String) });
    });
    const known = new Set(have.passages.map(p => p.id));
    // 고친 판 다시 올리기: 문항 번호(no)와 출처(source)가 같은 문항은 새로 붙이지 않고 그 자리(id)에 덮어씀
    const noKey = q => (q && s(q.no) ? `${s(q.no)}|${typeof q.source === 'string' ? s(q.source) : ''}` : '');
    const byNo = new Map(have.questions.filter(noKey).map(q => [noKey(q), q]));
    const newP = new Set(passages.map(p => p.id)), remap = new Map(), updated = [];
    const strip = ({ id, points, ...x }) => JSON.stringify(x);

    arr(bundle.questions).forEach((q, i) => {
      const tag = `문항 ${i + 1}${q?.passage ? `(지문 ${q.passage})` : ''}`;
      const g = isGrammar(q);
      const pid = q && !g ? (map.get(q.passage) || (known.has(q.passage) ? q.passage : null)) : null;
      const ptext = pid ? (passages.find(p => p.id === pid) || have.passages.find(p => p.id === pid))?.text ?? null : null;
      const errs = g ? checkGrammar(q, grammarTopics) : checkQuestion(q, ptext);
      if (q && !g && s(q.passage) && !pid) errs.push(`지문 "${q.passage}"이(가) passages에 없음`);
      if (errs.length) { errors.push(...errs.map(e => `${tag}: ${e}`)); return; }
      if (grammarTopics && q.grammar) q.grammar.filter(g => !grammarTopics.includes(g)).forEach(g => warnings.push(`${tag}: 문법 태그 "${g}"는 34개 문법 항목에 없음`));
      const { id: _drop, ...rest } = q;
      const out = g ? { ...rest, level: +q.level } : { ...rest, passage: remap.get(pid) || pid, level: +q.level };
      const prev = byNo.get(noKey(q));
      if (prev) {
        if (!g && newP.has(pid) && prev.passage && !remap.has(pid)) {   // 지문 글이 바뀜 → 예전 지문 id에 새 글
          const np = passages.find(p => p.id === pid); np.id = prev.passage; remap.set(pid, prev.passage); out.passage = prev.passage;
        }
        out.id = prev.id; out.points = +q.points > 0 ? +q.points : defaultPoints(out);
        const pChanged = !g && remap.get(pid) === out.passage;
        if (!pChanged && strip(out) === strip(prev)) { warnings.push(`${tag}: 이미 있는 문항과 같아 건너뜁니다.`); return; }
        updated.push(out.id); questions.push(out); return;
      }
      if (seen.has(key(out))) { warnings.push(`${tag}: 이미 있는 문항과 같아 건너뜁니다.`); return; }
      seen.add(key(out));
      out.id = pad('r', ++rn);
      if (!(+out.points > 0)) out.points = defaultPoints(out);
      questions.push(out);
    });

    // 정답 번호 쏠림: 5지선다가 10문항 이상이면 한 번호가 35%를 넘지 않게
    const ans = questions.filter(q => !isGrammar(q) && TYPE[q.type].format === 'choice').map(q => q.answer);
    if (ans.length >= 10) {
      const cnt = [1, 2, 3, 4, 5].map(n => ans.filter(a => a === n).length);
      const max = Math.max(...cnt);
      if (max / ans.length > 0.35) warnings.push(`정답 번호가 쏠려 있습니다: ${cnt.map((c, i) => `${NUM[i]} ${c}`).join(' · ')}`);
      if (ans.length >= 15 && cnt.includes(0)) warnings.push(`한 번도 정답이 아닌 번호가 있습니다: ${cnt.map((c, i) => `${NUM[i]} ${c}`).join(' · ')}`);
    }
    const noQ = passages.filter(p => !questions.some(q => q.passage === p.id));
    if (noQ.length) warnings.push(`문항이 없는 지문: ${noQ.map(p => p.id).join(', ')}`);
    return { errors, warnings, passages, questions, updated };
  }

  /* 시험별 묶음: 시험에 들어간 지문 + 그 지문의 모든 문항(확인 문제용) */
  function makePack(questionIds, bank) {
    const qs = arr(bank.questions), want = new Set(questionIds);
    const pids = [...new Set(qs.filter(q => want.has(q.id) && q.passage).map(q => q.passage))];
    return {
      passages: arr(bank.passages).filter(p => pids.includes(p.id)),
      questions: qs.filter(q => (q.passage && pids.includes(q.passage)) || (!q.passage && want.has(q.id)))   // 지문 없는 교재 문법 문항은 시험에 든 것만
    };
  }

  /* 문항 목록 한 파일(Duet 형식) → { passages, questions }
   * 독해: { kind:'reading', qtype, level, source:'수특B 03강 02번', pid, prompt, passage | intro+parts, given, summary, choices, answer, explanation }
   * 문법: 문법 은행과 같은 모양 + source·pid → kind:'grammar' (지문 없이 문항만) */
  const QTYPE = { 'main-idea': '요지', claim: '주장', topic: '주제', title: '제목', implication: '밑줄 친 말의 뜻', blank: '빈칸 채우기', order: '글의 순서', insert: '문장 넣기', summary: '요약문 완성', irrelevant: '흐름에 맞지 않는 문장', vocab: '어휘', grammar: '어법', purpose: '글의 목적', mood: '심경 변화', detail: '내용 일치' };
  function srcOf(label) {
    const m = /^(수특|수능특강)\s*(영어)?\s*([A-Z가-힣]*)\s*0*(\d+)강\s*0*(\d+)번/.exec(s(label));
    return m ? { kind: 'ebs', lesson: +m[4], number: +m[5], book: m[3] || '', label: s(label) } : (s(label) ? { label: s(label) } : {});
  }
  function fromList(list) {
    const passages = [], questions = [];
    list.forEach((x, i) => {
      if (!x || typeof x !== 'object') { questions.push(x); return; }
      const { kind, qtype, passage, intro, parts, given, summary, no, ...rest } = x;
      if (kind !== 'reading') { questions.push({ ...rest, kind: 'grammar', ...(no ? { no } : {}) }); return; }
      const id = `L${i + 1}`;
      passages.push({ id, source: srcOf(x.source), text: s(passage) || s(intro) });
      const part = parts && typeof parts === 'object' ? Object.entries(parts).map(([k, v]) => `(${k}) ${s(v)}`).join('\n\n') : '';
      const display = [s(given), part, s(summary)].filter(Boolean).join('\n\n');
      questions.push({ ...rest, type: QTYPE[qtype] || qtype, passage: id, ...(display ? { display } : {}), ...(no ? { no } : {}) });
    });
    return { passages, questions };
  }

  // 출처 표시: 2025 고2 9월 모의고사 31번 / 수능특강 3강 2번
  function sourceLabel(src) {
    const x = obj(src);
    if (x.label) return String(x.label);
    const kind = { mock: '모의고사', suneung: '수능', ebs: '수능특강', school: '내신', private: '사설' }[x.kind] || s(x.kind);
    const head = [x.year && `${x.year}`, x.grade && `고${x.grade}`, x.month && `${x.month}월`, kind].filter(Boolean).join(' ');
    return [head, x.lesson && `${x.lesson}강`, x.number && `${x.number}번`].filter(Boolean).join(' ');
  }

  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

  // 자료 칸: 학년(1~3, 모르면 0)과 종류(학평·모고·수특·수능·사설·내신·기타)
  function sourceCell(src) {
    const x = obj(src), g = [1, 2, 3].includes(+x.grade) ? +x.grade : 0;
    const k = x.kind === 'mock' ? (g === 3 ? '모고' : '학평') : x.kind === 'ebs' ? '수특' : x.kind === 'suneung' ? '수능' : x.kind === 'private' ? '사설' : x.kind === 'school' ? '내신' : '기타';
    return { g: g || (['수특', '수능', '모고'].includes(k) ? 3 : 0), k };
  }
  /* 같은 원래 지문(pid)에서 나온 다른 문항이 이미 담겨 있으면, 새로 담을 문항 중 그것들을 골라 낸다.
   * 같은 지문의 문항끼리는 서로 답을 알려 줄 수 있어 한 시험지에 함께 넣지 않는다. (같은 지문 묶음 안의 문항끼리는 괜찮음) */
  function originClash(inCart, adding) {
    const key = q => q && q.pid ? String(q.pid) : '';
    const have = new Map(); arr(inCart).forEach(q => { const k = key(q); if (k) have.set(k, q.passage); });
    return arr(adding).filter(q => { const k = key(q); return k && have.has(k) && have.get(k) !== q.passage; }).map(q => q.id);
  }
  const api = { originClash, sourceCell, fromList, srcOf, isGrammar, TYPES, TYPE, NUM, toItem, checkPassage, checkQuestion, prepare, makePack, sourceLabel, defaultPoints };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reading = api;
})(typeof window !== 'undefined' ? window : globalThis);
