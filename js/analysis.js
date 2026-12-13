/* 학부모용 개인 학습 분석표: 계산만 (화면은 app.js). 브라우저(window.Analysis)와 Node(require) 양쪽에서 동작 */
(function (root) {
  const BANDS = [['하', [1, 2]], ['중', [3]], ['상', [4, 5]]];
  const pct = (a, b) => (b ? Math.round(a / b * 100) : null);
  const inRange = (at, from, to) => { const t = Number(at) || 0; return t >= from && t <= to; };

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
   * order: 항목 순서(분류표), from/to: 기간(ms)
   */
  function build({ results = [], attempts = {}, classAttempts = [], qById, order = [], from = 0, to = Infinity }) {
    const rs = results.filter(r => r && inRange(r.at, from, to)).sort((a, b) => a.at - b.at);
    const tests = rs.map(r => {
      const band = BANDS.map(([name]) => ({ name, c: 0, t: 0 }));
      (r.items || []).forEach((it, i) => {
        const q = qById(r.questionIds?.[i]); if (!q || q.kind === 'reading') return;
        const b = band[BANDS.findIndex(([, ls]) => ls.includes(q.level))]; if (!b) return;
        b.t++; if (it.status === 'correct') b.c++;
      });
      return { title: r.title, retest: !!r.self, score: r.score, max: r.max, p: pct(r.score, r.max) ?? 0, at: r.at, band };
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
      return { topic: t, n: s.n, c: s.c, p, cls: cls[t] ? pct(cls[t].c, cls[t].n) : null, mark: s.n >= 3 && p >= 80 ? 'strong' : s.n >= 2 && p < 60 ? 'weak' : '' };
    }).sort((a, b) => rank(a.topic) - rank(b.topic) || a.topic.localeCompare(b.topic));
    kpi.solved = topics.reduce((a, t) => a + t.n, 0);
    const strong = topics.filter(t => t.mark === 'strong').sort((a, b) => b.p - a.p || b.n - a.n).slice(0, 3);
    const weak = topics.filter(t => t.mark === 'weak').sort((a, b) => a.p - b.p || b.n - a.n).slice(0, 3);
    return { tests, kpi, topics, strong, weak };
  }

  // 선생님 코멘트 초안 (분석표 아래에 자동으로 넣고, 손으로 덧붙임)
  function comment(d, name) {
    const out = [];
    if (!d.kpi.tests && !d.kpi.solved) return `${name} 학생은 이 기간에 푼 문제가 아직 없습니다.`;
    if (d.kpi.tests) out.push(`이 기간에 시험 ${d.kpi.tests}회를 보았고 평균 ${d.kpi.avg}점(100점 기준)입니다.`);
    if (d.kpi.retests) out.push(`틀린 문제는 오답 클리닉(재시험) ${d.kpi.retests}회로 다시 풀었습니다.`);
    if (d.strong.length) out.push(`${d.strong.map(t => t.topic).join(', ')} 항목은 안정적으로 맞히고 있습니다.`);
    if (d.weak.length) out.push(`${d.weak.map(t => t.topic).join(', ')} 항목은 정답률이 낮아 다음 수업에서 집중해서 보완하겠습니다.`);
    else if (d.kpi.solved) out.push('정답률 60% 미만인 취약 항목은 없습니다.');
    return out.join(' ');
  }

  const api = { build, comment, topicStats, BANDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Analysis = api;
})(typeof window !== 'undefined' ? window : globalThis);
