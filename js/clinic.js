/* 오답 클리닉(재시험) 만들기: 화면과 분리한 순수 함수라 node --test로 검사합니다.
 *   make(res, prev, ctx) → 다음 재시험 또는 null (클리닉 끝)
 *   left(rt, exists)     → 재시험 전에 남은 확인 수 (해설 + 개념 카드)
 * ctx: { byId, pool(문법 문항 배열), readingItems(독해 문항 배열), attempts, today, random }
 *
 * 규칙 (docs/검수-체크리스트.md와 tests/clinic.test.js가 함께 지킴)
 * - 첫 시험은 정답률 80% 이하면 클리닉, 재시험은 문법 문제를 다 맞힐 때까지 다음 차수
 * - '확인 필요'(조건은 다 맞음)와 독해 서술(manual)은 클리닉 대상이 아님 → 무한 반복 방지
 * - 같은 문법의 다른 문제 중 같은 쌍둥이 묶음(family) → 같은 유형 순으로 고름
 * - 같은 문법에 새 문제가 없으면 틀린 그 문제를 다시 냄
 * - 독해는 첫 클리닉에서만, 틀린 지문마다 같은 지문의 다른 유형 확인 문제 최대 2개
 * - 3차부터 틀린 문법의 개념 카드를 읽어야 재시험이 열림
 * - 재시험 id = retest-원래시험id~시각 (주간 리포트가 제목 대신 id로 묶음)
 */
(function (root) {
  const RETEST_CUT = 80, CONCEPT_ROUND = 3;
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const ok = it => it.status === 'correct' || it.status === 'review';

  function make(res, prev, ctx) {
    const { byId, pool = [], readingItems = [], attempts = {}, today = '', random = Math.random } = ctx;
    const round = (prev?.round || 0) + 1;
    if (prev ? res.items.every(ok) : pct(res.score, res.max) > RETEST_CUT) return null;
    const used = new Set([...(prev?.chain || []), ...res.questionIds]), qs = [], wrong = [], perPassage = {};
    res.items.forEach((it, i) => {
      if (ok(it)) return;
      const q = byId(res.questionIds[i]); if (!q || q.manual) return;
      if (q.kind === 'reading') {
        if (prev) return;
        wrong.push(i);
        if ((perPassage[q.passage] || 0) >= 2) return;
        const pl = readingItems.filter(x => x.passage === q.passage && !used.has(x.id) && !x.manual);
        const rank = x => (x.type === q.type ? 1 : 0), best = Math.min(...pl.map(rank)), c = pl.filter(x => rank(x) === best);
        const pick = c.length ? c[Math.floor(random() * c.length)] : (qs.includes(q.id) ? null : q);
        if (!pick) return;
        qs.push(pick.id); used.add(pick.id); perPassage[q.passage] = (perPassage[q.passage] || 0) + 1;
        return;
      }
      wrong.push(i);
      const pl = pool.filter(x => x.topic === q.topic && !used.has(x.id));
      if (!pl.length) { if (!qs.includes(q.id)) qs.push(q.id); return; }
      // 쌍둥이 묶음(family)이 있으면 같은 묶음(같은 함정·유형·난이도)의 안 푼 문항을 먼저, 없으면 같은 유형
      const rank = x => (q.family && x.family === q.family ? 0 : 4) + (x.type === q.type ? 0 : 2) + (attempts[x.id]?.status === 'correct' ? 1 : 0);
      const best = Math.min(...pl.map(rank)), c = pl.filter(x => rank(x) === best);
      const pick = c[Math.floor(random() * c.length)];
      qs.push(pick.id); used.add(pick.id);
    });
    if (!qs.length) return null;
    const base = prev?.baseTitle || res.title;
    const concepts = round >= CONCEPT_ROUND ? [...new Set(wrong.map(i => byId(res.questionIds[i])).filter(q => q && q.kind !== 'reading').map(q => q.topic))] : [];
    const origin = prev?.origin || res.testId;
    return { id: `retest-${origin}~${Date.now().toString(36)}`, retest: true, round, from: res.testId, origin, baseTitle: base,
      title: `재시험 ${round}차 · ${base}`, classes: [], questions: qs, chain: [...used], wrong, studied: [], concepts, read: [], created: today };
  }

  function left(rt, exists = () => true) {
    return rt.wrong.filter(i => exists(i) && !rt.studied.includes(i)).length + (rt.concepts || []).filter(t => !(rt.read || []).includes(t)).length;
  }

  const api = { make, left, RETEST_CUT, CONCEPT_ROUND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Clinic = api;
})(typeof window !== 'undefined' ? window : globalThis);
