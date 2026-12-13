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
  const key = q => [q.passage, q.type, s(q.prompt), s(q.display), JSON.stringify(q.choices || null)].join('|');
  const flat = t => s(t).replace(/\s+/g, ' ');

  // 문항 → 화면·채점용 공통 모양 (문법 문항과 같은 칸: type·topic·fields·points)
  function toItem(q) {
    const t = TYPE[q.type] || { format: 'choice' };
    const item = { ...q, kind: 'reading', rtype: q.type, topic: q.type, level: [1, 2, 3].includes(+q.level) ? +q.level : 2 };
    if (t.format === 'choice') { item.format = 'choice'; item.fields = [{ label: '답', answers: [String(q.answer)] }]; }
    if (t.format === 'manual') item.manual = true;
    item.points = +q.points > 0 ? +q.points : defaultPoints(q);
    return item;
  }
  function defaultPoints(q) {
    const f = (TYPE[q.type] || {}).format;
    return (f === 'choice' ? 2 : f === 'manual' ? 3 : 4) + (+q.level === 3 ? 1 : 0);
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

  function checkQuestion(q) {
    if (!q || typeof q !== 'object') return ['객체가 아님'];
    const errs = [], t = TYPE[q.type];
    if (!t) return [`알 수 없는 유형(type): ${q.type} — ${TYPES.map(x => x.name).join(', ')} 중 하나`];
    if (!s(q.passage)) errs.push('passage(지문 id) 없음');
    if (!s(q.prompt)) errs.push('prompt(발문) 없음');
    if (![1, 2, 3].includes(+q.level)) errs.push('level은 1~3');
    if (!s(q.explanation)) errs.push('explanation(해설) 없음');
    for (const k of ['prompt', 'display', 'explanation', 'evidence']) if (q[k] != null && String(q[k]).length > LIMIT.field * (k === 'display' ? 3 : 1)) errs.push(`${k}가 너무 김`);
    if (t.format === 'choice') {
      if (!Array.isArray(q.choices) || q.choices.length !== 5 || q.choices.some(c => !s(c))) errs.push('선택지(choices) 5개가 필요');
      else if (new Set(q.choices.map(flat)).size !== 5) errs.push('같은 선택지가 있음');
      if (![1, 2, 3, 4, 5].includes(q.answer)) errs.push('answer는 정답 번호 1~5 (숫자)');
      if (!s(q.evidence)) errs.push('evidence(근거 문장) 없음');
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

    arr(bundle.questions).forEach((q, i) => {
      const tag = `문항 ${i + 1}${q?.passage ? `(지문 ${q.passage})` : ''}`;
      const errs = checkQuestion(q);
      const pid = q && (map.get(q.passage) || (known.has(q.passage) ? q.passage : null));
      if (q && s(q.passage) && !pid) errs.push(`지문 "${q.passage}"이(가) passages에 없음`);
      if (errs.length) { errors.push(...errs.map(e => `${tag}: ${e}`)); return; }
      if (grammarTopics && q.grammar) q.grammar.filter(g => !grammarTopics.includes(g)).forEach(g => warnings.push(`${tag}: 문법 태그 "${g}"는 34개 문법 항목에 없음`));
      const { id: _drop, ...rest } = q;
      const out = { ...rest, passage: pid, level: +q.level };
      if (seen.has(key(out))) { warnings.push(`${tag}: 이미 있는 문항과 같아 건너뜁니다.`); return; }
      seen.add(key(out));
      out.id = pad('r', ++rn);
      if (!(+out.points > 0)) out.points = defaultPoints(out);
      questions.push(out);
    });

    // 정답 번호 쏠림: 5지선다가 10문항 이상이면 한 번호가 35%를 넘지 않게
    const ans = questions.filter(q => TYPE[q.type].format === 'choice').map(q => q.answer);
    if (ans.length >= 10) {
      const cnt = [1, 2, 3, 4, 5].map(n => ans.filter(a => a === n).length);
      const max = Math.max(...cnt);
      if (max / ans.length > 0.35) warnings.push(`정답 번호가 쏠려 있습니다: ${cnt.map((c, i) => `${NUM[i]} ${c}`).join(' · ')}`);
      if (ans.length >= 15 && cnt.includes(0)) warnings.push(`한 번도 정답이 아닌 번호가 있습니다: ${cnt.map((c, i) => `${NUM[i]} ${c}`).join(' · ')}`);
    }
    const noQ = passages.filter(p => !questions.some(q => q.passage === p.id));
    if (noQ.length) warnings.push(`문항이 없는 지문: ${noQ.map(p => p.id).join(', ')}`);
    return { errors, warnings, passages, questions };
  }

  /* 시험별 묶음: 시험에 들어간 지문 + 그 지문의 모든 문항(확인 문제용) */
  function makePack(questionIds, bank) {
    const qs = arr(bank.questions), want = new Set(questionIds);
    const pids = [...new Set(qs.filter(q => want.has(q.id)).map(q => q.passage))];
    return {
      passages: arr(bank.passages).filter(p => pids.includes(p.id)),
      questions: qs.filter(q => pids.includes(q.passage))
    };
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
  const api = { sourceCell, TYPES, TYPE, NUM, toItem, checkPassage, checkQuestion, prepare, makePack, sourceLabel, defaultPoints };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reading = api;
})(typeof window !== 'undefined' ? window : globalThis);
