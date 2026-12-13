/* 시험지 자동출제: 문제은행에서 단원·유형·문항 수·난이도 비율에 맞춰 고르고, 반 기록이 있으면 반에 맞춤.
 * 화면·서버와 무관한 순수 함수라 node --test로 검사합니다.
 *
 *   classStats(attemptsList, byId)  → { n, acc, topics: { 단원: { n, acc } } }   (반 학생들의 풀이 기록 합산)
 *   mixFor(preset, stats)           → { 1: 비율, …, 5: 비율 }  (preset 'auto'는 반 정답률로 정함)
 *   build(bank, opts)               → { ids, byTopic, byLevel, mix, short, avail }
 *   swap(bank, ids, id, opts)       → 바꿀 문제 id (같은 단원·난이도 우선) 또는 null
 */
(function (root) {
  // 난이도 5단계 (1 하 ~ 5 상) 비율
  const LV = [1, 2, 3, 4, 5];
  const PRESETS = { even: { 1: 20, 2: 20, 3: 30, 4: 20, 5: 10 }, easy: { 1: 30, 2: 30, 3: 20, 4: 10, 5: 10 }, hard: { 1: 10, 2: 10, 3: 20, 4: 30, 5: 30 } };
  const zero = () => Object.fromEntries(LV.map(l => [l, 0]));
  const mixW = mix => Object.fromEntries(LV.map(l => [l, mix[l] || 0]));

  function rng(seed) {
    let h = 2166136261;
    for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  }
  const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // 합이 total이 되도록 가중치대로 나눔 (최대 나머지 방식), cap을 넘지 않게 남는 몫은 다른 칸으로
  function apportion(weights, total, caps) {
    const keys = Object.keys(weights).filter(k => weights[k] > 0 && (!caps || caps[k] > 0));
    const out = Object.fromEntries(Object.keys(weights).map(k => [k, 0]));
    let left = total, live = keys.slice();
    while (left > 0 && live.length) {
      const sum = live.reduce((a, k) => a + weights[k], 0);
      const raw = live.map(k => [k, (left * weights[k]) / sum]);
      let given = 0;
      raw.forEach(([k, v]) => { const room = caps ? caps[k] - out[k] : Infinity; const g = Math.min(Math.floor(v), room); out[k] += g; given += g; });
      raw.sort((a, b) => (b[1] % 1) - (a[1] % 1));
      for (const [k] of raw) { if (given >= left) break; if (!caps || out[k] < caps[k]) { out[k]++; given++; } }
      left -= given;
      live = live.filter(k => !caps || out[k] < caps[k]);
      if (!given) break;
    }
    return out;
  }

  function classStats(attemptsList, byId) {
    const t = {}; let n = 0, ok = 0;
    for (const a of attemptsList || []) for (const [id, x] of Object.entries(a || {})) {
      if (id[0] === '_' || !x || typeof x !== 'object') continue;
      const q = byId(id); if (!q) continue;
      const s = (t[q.topic] ||= { n: 0, ok: 0 });
      s.n++; n++; if (x.status === 'correct') { s.ok++; ok++; }
    }
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
    return { n, acc: pct(ok, n), topics: Object.fromEntries(Object.entries(t).map(([k, s]) => [k, { n: s.n, acc: pct(s.ok, s.n) }])) };
  }

  // 반 수준에 맞춤: 정답률 80% 이상이면 어렵게, 55% 미만이면 쉽게, 기록이 적으면 고르게
  function mixFor(preset, stats) {
    if (PRESETS[preset]) return { ...PRESETS[preset], why: '' };
    if (!stats || stats.n < 20 || stats.acc == null) return { ...PRESETS.even, why: '반 기록이 적어 고르게' };
    if (stats.acc >= 80) return { ...PRESETS.hard, why: `반 정답률 ${stats.acc}% → 어려움 위주` };
    if (stats.acc < 55) return { ...PRESETS.easy, why: `반 정답률 ${stats.acc}% → 쉬움 위주` };
    return { ...PRESETS.even, why: `반 정답률 ${stats.acc}% → 고르게` };
  }

  const fits = (q, o) => q.kind !== 'reading' && (!o.topics?.length || o.topics.includes(q.topic)) && (!o.types?.length || o.types.includes(q.type));

  // opts: { topics, types, count, mix:{1..5}, exclude:[id], stats, weak:bool, order:[단원], seed }
  function build(bank, o) {
    const r = rng(o.seed ?? 1), ex = new Set(o.exclude || []);
    const all = bank.filter(q => fits(q, o));
    const pool = all.filter(q => !ex.has(q.id));
    if (pool.length < o.count && ex.size && pool.length < all.length) {   // 새 문제가 모자라면: 새 문제 전부 + 낸 적 있는 문제로 채움
      const a = pool.length ? build(bank, { ...o, count: pool.length }) : { ids: [] };
      const b = build(bank, { ...o, count: o.count - a.ids.length, exclude: a.ids.concat(pool.map(q => q.id)) });
      const ids = [...a.ids, ...b.ids], qs = ids.map(id => all.find(q => q.id === id)), order = o.order || [];
      qs.sort((x, y) => ((order.indexOf(x.topic) + 1 || 1e4) - (order.indexOf(y.topic) + 1 || 1e4)) || x.topic.localeCompare(y.topic, 'ko') || x.level - y.level);
      const byLevel = zero(), byTopic = {}; qs.forEach(q => { byLevel[q.level]++; byTopic[q.topic] = (byTopic[q.topic] || 0) + 1; });
      const mix = o.mix || PRESETS.even;
      return { ids: qs.map(q => q.id), byTopic, byLevel, want: apportion(mixW(mix), qs.length), short: Math.max(0, o.count - qs.length), avail: all.length, fresh: pool.length, reused: true };
    }
    const reused = false;
    const topics = [...new Set(pool.map(q => q.topic))];
    const order = o.order || [];
    topics.sort((a, b) => ((order.indexOf(a) + 1 || 1e4) - (order.indexOf(b) + 1 || 1e4)) || a.localeCompare(b, 'ko'));
    const count = Math.min(o.count, pool.length);
    // 단원별 몫: 고르게, 반 맞춤이면 정답률 낮은 단원에 더 (가중 1~2배)
    const caps = {}, w = {};
    topics.forEach(t => {
      caps[t] = pool.filter(q => q.topic === t).length;
      const acc = o.weak && o.stats?.topics?.[t]?.n >= 5 ? o.stats.topics[t].acc : null;
      w[t] = acc == null ? 1 : 1 + (100 - acc) / 100;
    });
    const byTopic = apportion(w, count, caps);
    // 난이도 몫: 전체 목표를 단원마다 비슷하게
    const mix = o.mix || PRESETS.even, want = apportion(mixW(mix), count);
    const used = zero(), picked = [];
    topics.forEach(t => {
      const qs = pool.filter(q => q.topic === t), need = byTopic[t];
      if (!need) return;
      const lcap = zero(); qs.forEach(q => { if (q.level in lcap) lcap[q.level]++; });
      const lw = {}; LV.forEach(l => { lw[l] = Math.max(0, want[l] - used[l]) + 0.01 * (mix[l] || 0); });
      const per = apportion(lw, need, lcap);
      let got = 0;
      LV.forEach(l => {
        // 유형이 몰리지 않게: 유형별로 섞은 뒤 돌아가며
        const byType = new Map();
        shuffle(qs.filter(q => q.level === l), r).forEach(q => { if (!byType.has(q.type)) byType.set(q.type, []); byType.get(q.type).push(q); });
        const lists = shuffle([...byType.values()], r);
        let k = 0;
        while (k < per[l] && lists.some(x => x.length)) for (const x of lists) { if (k >= per[l]) break; if (x.length) { picked.push(x.shift()); k++; } }
        used[l] += k; got += k;
      });
      if (got < need) { const rest = shuffle(qs.filter(q => !picked.includes(q)), r).slice(0, need - got); picked.push(...rest); rest.forEach(q => used[q.level]++); }
    });
    picked.sort((a, b) => topics.indexOf(a.topic) - topics.indexOf(b.topic) || a.level - b.level);
    const byLevel = zero(); picked.forEach(q => byLevel[q.level]++);
    const realTopic = {}; picked.forEach(q => { realTopic[q.topic] = (realTopic[q.topic] || 0) + 1; });
    return { ids: picked.map(q => q.id), byTopic: realTopic, byLevel, want, short: Math.max(0, o.count - picked.length), avail: all.length, fresh: all.filter(q => !ex.has(q.id)).length, reused };
  }

  function swap(bank, ids, id, o = {}) {
    const cur = bank.find(q => q.id === id); if (!cur) return null;
    const ex = new Set([...(o.exclude || []), ...ids]), r = rng(o.seed ?? id);
    const cand = bank.filter(q => q.kind !== 'reading' && !ex.has(q.id) && q.topic === cur.topic && (!o.types?.length || o.types.includes(q.type)));
    const same = cand.filter(q => q.level === cur.level), pick = arr => (arr.length ? shuffle(arr, r)[0].id : null);
    return pick(same.filter(q => q.type !== cur.type)) || pick(same) || pick(cand)
      || pick(bank.filter(q => q.kind !== 'reading' && !ids.includes(q.id) && q.id !== id && q.topic === cur.topic));
  }

  const api = { LV, PRESETS, apportion, classStats, mixFor, build, swap };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Autotest = api;
})(typeof self !== 'undefined' ? self : this);
