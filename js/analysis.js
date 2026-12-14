/* 학부모용 개인 학습 분석표: 계산만 (화면은 app.js). 브라우저(window.Analysis)와 Node(require) 양쪽에서 동작 */
(function (root) {
  const BANDS = [['하', [1, 2]], ['중', [3]], ['상', [4, 5]]];
  const pct = (a, b) => (b ? Math.round(a / b * 100) : null);
  const inRange = (at, from, to) => { const t = Number(at) || 0; return t >= from && t <= to; };
  // 결과 종류: 클리닉 재시험(retest-…), 학생이 스스로 만든 시험(self-…, 분석에서 뺌), 배정 시험
  const kindOf = r => { const id = String(r.testId || ''); return id.startsWith('retest-') ? 'retest' : id.startsWith('self-') ? 'practice' : !id && r.self ? 'retest' : 'main'; };
  const MIN_CLS = 5;   // 반 평균 눈금: 반 전체가 5문항 이상 풀었을 때만

  // 풀이 기록 { qid: { status, at } } → 항목별 { n, c }
  function topicStats(attempts, qById, from, to) {
    const out = {};
    for (const [id, a] of Object.entries(attempts || {})) {
      if (id[0] === '_' || !a || typeof a !== 'object' || !inRange(a.at, from, to)) continue;
      const q = qById(id); if (!q || q.kind === 'reading') continue;
      const s = (out[q.topic] ||= { n: 0, c: 0 }); s.n++; if (a.status === 'correct') s.c++;
    }
    return out;
  }

  /**
   * results: 학생의 시험 결과 [{ title, self, score, max, at, questionIds, items }]
   * attempts: 학생의 풀이 기록, classAttempts: 같은 반 학생들의 풀이 기록 배열 (반 평균용)
   * order: 항목 순서(분류표), units: 대단원 [{ name, topics }], from/to: 기간(ms)
   */
  function build({ results = [], attempts = {}, classAttempts = [], qById, order = [], units = [], from = 0, to = Infinity }) {
    const rs = results.filter(r => r && kindOf(r) !== 'practice' && inRange(r.at, from, to)).sort((a, b) => a.at - b.at);
    const tests = rs.map(r => {
      const band = BANDS.map(([name]) => ({ name, c: 0, t: 0 }));
      (r.items || []).forEach((it, i) => {
        const q = qById(r.questionIds?.[i]); if (!q || q.kind === 'reading') return;
        const b = band[BANDS.findIndex(([, ls]) => ls.includes(q.level))]; if (!b) return;
        b.t++; if (it.status === 'correct') b.c++;
      });
      return { title: r.title, retest: kindOf(r) === 'retest', score: r.score, max: r.max, p: pct(r.score, r.max) ?? 0, at: r.at, band };
    });
    const main = tests.filter(t => !t.retest), ps = main.map(t => t.p);
    const items = rs.flatMap(r => r.items || []);
    const kpi = {
      tests: main.length,
      retests: tests.length - main.length,
      avg: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : null,
      best: ps.length ? Math.max(...ps) : null,
      worst: ps.length ? Math.min(...ps) : null,
      accuracy: pct(items.filter(i => i.status === 'correct').length, items.length),
      solved: 0
    };
    const mine = topicStats(attempts, qById, from, to);
    const cls = {};
    for (const a of classAttempts) for (const [t, s] of Object.entries(topicStats(a, qById, from, to))) { const x = (cls[t] ||= { n: 0, c: 0 }); x.n += s.n; x.c += s.c; }
    const rank = t => { const i = order.indexOf(t); return i < 0 ? 1e9 : i; };
    const topics = Object.entries(mine).map(([t, s]) => {
      const p = pct(s.c, s.n);
      return { topic: t, n: s.n, c: s.c, p, cls: cls[t] && cls[t].n >= MIN_CLS ? pct(cls[t].c, cls[t].n) : null, mark: s.n >= 3 && p >= 80 ? 'strong' : s.n >= 3 && p < 60 ? 'weak' : '' };
    }).sort((a, b) => rank(a.topic) - rank(b.topic) || a.topic.localeCompare(b.topic));
    kpi.solved = topics.reduce((a, t) => a + t.n, 0);
    // 대단원 묶음 (분석표는 대단원 위주로 보고, 단원 안의 약한 항목만 이름을 붙임)
    const unitOf = t => (units.find(u => u.topics.includes(t)) || { name: '기타' }).name;
    const umap = {};
    for (const t of topics) {
      const u = (umap[unitOf(t.topic)] ||= { unit: unitOf(t.topic), n: 0, c: 0, cn: 0, cc: 0, weakTopics: [] });
      u.n += t.n; u.c += t.c;
      if (cls[t.topic]) { u.cn += cls[t.topic].n; u.cc += cls[t.topic].c; }
      if (t.mark === 'weak') u.weakTopics.push(t.topic);
    }
    const uRank = n => { const i = units.findIndex(u => u.name === n); return i < 0 ? 1e9 : i; };
    const unitRows = Object.values(umap).map(u => {
      const p = pct(u.c, u.n);
      return { unit: u.unit, n: u.n, c: u.c, p, cls: u.cn >= MIN_CLS ? pct(u.cc, u.cn) : null, weakTopics: u.weakTopics, mark: u.n >= 5 && p >= 80 ? 'strong' : u.n >= 3 && p < 60 ? 'weak' : '' };
    }).sort((a, b) => uRank(a.unit) - uRank(b.unit));
    const strong = unitRows.filter(u => u.mark === 'strong').sort((a, b) => b.p - a.p || b.n - a.n).slice(0, 3);
    const weak = unitRows.filter(u => u.mark === 'weak').sort((a, b) => a.p - b.p || b.n - a.n).slice(0, 3);
    // 보완 단원이 없어도 단원 안에 약한 항목이 있으면 따로 알려 줌
    const weakTopics = topics.filter(t => t.mark === 'weak').sort((a, b) => a.p - b.p).slice(0, 4);
    return { tests, kpi, topics, units: unitRows, strong, weak, weakTopics };
  }

  // 선생님 코멘트 초안 (분석표 아래에 자동으로 넣고, 손으로 덧붙임)
  function comment(d, name) {
    const out = [];
    if (!d.kpi.tests && !d.kpi.solved) return `${name} 학생은 이 기간에 푼 문제가 아직 없습니다.`;
    if (d.kpi.tests) out.push(`이 기간에 시험 ${d.kpi.tests}회를 보았고 평균 정답률은 ${d.kpi.avg}%입니다.`);
    if (d.kpi.retests) out.push(`틀린 문제는 오답 클리닉(재시험) ${d.kpi.retests}회로 다시 풀었습니다.`);
    if (d.strong.length) out.push(`${d.strong.map(u => u.unit).join(', ')} 단원은 안정적으로 맞히고 있습니다.`);
    if (d.weak.length) out.push(`${d.weak.map(u => `${u.unit}${u.weakTopics.length ? `(${u.weakTopics.slice(0, 2).join(', ')})` : ''}`).join(', ')} 단원은 정답률이 낮아 다음 수업에서 집중해서 보완하겠습니다.`);
    else if (d.weakTopics.length) out.push(`단원 전체로는 무난하지만 ${d.weakTopics.map(t => t.topic).join(', ')} 항목은 한 번 더 짚겠습니다.`);
    else if (d.kpi.solved >= 10) out.push('정답률 60% 미만인 취약 단원은 없습니다.');
    else if (d.kpi.solved) out.push('아직 푼 문제가 적어 단원별 판단은 다음 분석표에 반영하겠습니다.');
    return out.join(' ');
  }

  /* 주간 개별 리포트 (월~일). weekStart: 그 주 월요일 0시(ms).
     시험마다 오답 클리닉 흐름(첫 점수 → 재시험 N차)과 상태(pass·done·doing)를 붙이고,
     이번 주 단원 정답률을 지난 4주와 비교, 최근 4주 누적 강점·보완을 함께 냄.
     클리닉 묶음: 재시험 testId(retest-원래시험id~…)로 원래 시험에 묶고, 예전 기록은 제목(재시험 N차 · 원래 제목)으로 묶음 */
  const DAY = 864e5, CUT = 80, MIN_NOW = 5, MIN_UNIT = 3;
  function weekly({ results = [], attempts = {}, groupAttempts = [], qById, order = [], units = [], weekStart, now = Date.now() }) {
    const from = weekStart, to = weekStart + 7 * DAY - 1;
    const rs = results.filter(r => r && kindOf(r) !== 'practice').sort((a, b) => a.at - b.at);
    const mains = rs.filter(r => kindOf(r) === 'main'), rts = rs.filter(r => kindOf(r) === 'retest');
    const rtInfo = r => {
      const m = /^retest-(.+)~[^~]*$/.exec(r.testId || ''), t = /^재시험 (\d+)차 · (.*)$/.exec(r.title || '');
      return { origin: m ? m[1] : null, round: t ? +t[1] : 1, base: t ? t[2] : null };
    };
    const chainOf = r => {
      const nextSame = mains.find(x => x.title === r.title && x.at > r.at);
      return rts.filter(x => { const k = rtInfo(x); return x.at >= r.at && x.at <= Math.min(to, now) && (k.origin ? k.origin === r.testId : k.base === r.title && (!nextSame || x.at < nextSame.at)); })
        .sort((a, b) => rtInfo(a).round - rtInfo(b).round || a.at - b.at);
    };
    // 클리닉 끝: 마지막 재시험에서 문법 문제를 다 맞힘 (조건 충족 review 포함, 독해 확인 문제는 한 번 풀면 끝)
    const finished = x => (x.items || []).every((it, i) => it.status === 'correct' || it.status === 'review' || qById(x.questionIds?.[i])?.kind === 'reading');
    const row = (r, carried) => {
      const chain = chainOf(r), p0 = pct(r.score, r.max) ?? 0, steps = [p0, ...chain.map(x => pct(x.score, x.max) ?? 0)];
      const last = chain[chain.length - 1];
      const state = p0 > CUT ? 'pass' : last && finished(last) ? 'done' : 'doing';
      return { title: r.title, at: r.at, score: r.score, max: r.max, p: p0, steps, rounds: chain.length, state, carried };
    };
    const tests = mains.filter(r => inRange(r.at, from, to)).map(r => row(r, false));
    // 지난주 이전 시험인데 이번 주에 클리닉을 이어서 한 것도 따로 보여 줌
    const carried = mains.filter(r => r.at < from && chainOf(r).some(x => inRange(x.at, from, to))).map(r => row(r, true));
    const acc = (a, f, t) => { const st = Object.values(topicStats(a, qById, f, t)); const n = st.reduce((x, y) => x + y.n, 0); return { n, p: pct(st.reduce((x, y) => x + y.c, 0), n) }; };
    const now1 = acc(attempts, from, to), prev = acc(attempts, from - 28 * DAY, from - 1);
    const cur = build({ attempts, classAttempts: groupAttempts, qById, order, units, from, to });
    const before = build({ attempts, qById, order, units, from: from - 28 * DAY, to: from - 1 });
    const unitRows = cur.units.map(u => { const b = before.units.find(x => x.unit === u.unit); return { ...u, prev: b ? b.p : null, delta: b && b.n >= MIN_UNIT && u.n >= MIN_UNIT ? u.p - b.p : null }; });
    const cum = build({ attempts, qById, order, units, from: from - 21 * DAY, to });
    const ps = tests.map(t => t.p), clin = [...tests, ...carried].filter(t => t.state !== 'pass');
    return {
      from, to, tests: [...tests, ...carried], units: unitRows, strong: cum.strong, weak: cum.weak, weakTopics: cum.weakTopics,
      kpi: { tests: tests.length, avg: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : null, solved: now1.n, acc: now1.p,
        delta: now1.n >= MIN_NOW && prev.n >= MIN_NOW ? now1.p - prev.p : null,
        clinic: !clin.length ? (tests.length ? 'none' : '') : clin.some(t => t.state === 'doing') ? 'doing' : 'done',
        rounds: Math.max(0, ...clin.map(t => t.rounds)) }
    };
  }

  // 주간 리포트 선생님 한마디: 정해진 양식으로 자동 작성 (학부모용이라 숫자는 정답률 %로, 부정적인 말은 다음 계획과 함께)
  function weeklyComment(w, name) {
    const out = [], k = w.kpi;
    if (!k.tests && !k.solved && !w.tests.length) return `${name} 학생은 이번 주에 푼 문제가 없습니다. 다음 주 과제와 시험을 꼭 챙기겠습니다.`;
    if (k.tests) out.push(`이번 주 시험 ${k.tests}회, 평균 정답률은 ${k.avg}%입니다.`);
    else if (k.solved) out.push(`이번 주에는 시험 없이 과제 ${k.solved}문항을 풀었습니다.`);
    const clin = w.tests.filter(t => t.state !== 'pass');
    for (const t of clin.slice(0, 2)) {
      const nm = t.carried ? `지난 ${t.title}` : t.title;
      if (t.state === 'done') out.push(`${nm}에서는 첫 정답률 ${t.steps[0]}%에서 오답 클리닉 ${t.rounds}차까지 진행해 모두 맞혔습니다.`);
      else if (t.rounds) out.push(`${nm}에서는 오답 클리닉 ${t.rounds}차까지 진행했고, 다 맞힐 때까지 이어갑니다.`);
      else out.push(`${nm}의 틀린 문제는 오답 클리닉으로 다시 다질 예정입니다.`);
    }
    if (clin.length > 2) out.push(`그 밖의 시험 ${clin.length - 2}개도 오답 클리닉을 이어갑니다.`);
    if (k.tests && !clin.length) out.push('모든 시험을 80%를 넘겨 클리닉 없이 통과했습니다.');
    if (k.delta != null && k.delta >= 5) out.push(`지난 4주보다 정답률이 ${k.delta}%p 올랐습니다.`);
    else if (k.delta != null && k.delta <= -5) out.push(`지난 4주보다 정답률이 ${-k.delta}%p 낮아져, 다음 주에는 복습 문제를 늘리겠습니다.`);
    if (w.strong.length) out.push(`${w.strong.map(u => u.unit).join(', ')} 단원은 안정적입니다.`);
    if (w.weak.length) {
      const up = w.weak.filter(u => (w.units.find(x => x.unit === u.unit)?.p ?? 0) >= 70), keep = w.weak.filter(u => !up.includes(u));
      if (up.length) out.push(`${up.map(u => u.unit).join(', ')} 단원은 이번 주에 좋아졌지만, 최근 4주로 보면 아직 보완이 필요해 이어서 짚겠습니다.`);
      if (keep.length) out.push(`${keep.map(u => `${u.unit}${u.weakTopics.length ? `(${u.weakTopics.slice(0, 2).join(', ')})` : ''}`).join(', ')} 단원은 다음 주 수업에서 한 번 더 짚겠습니다.`);
    } else if (w.weakTopics.length) out.push(`${w.weakTopics.slice(0, 2).map(t => t.topic).join(', ')} 항목은 다음 주에 한 번 더 짚겠습니다.`);
    return out.join(' ');
  }

  const api = { build, comment, weekly, weeklyComment, topicStats, BANDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Analysis = api;
})(typeof window !== 'undefined' ? window : globalThis);
