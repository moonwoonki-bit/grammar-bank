/* 강좌 커리큘럼: 회차 날짜를 만들고, 문제은행에서 회차별 과제를 골라 묶습니다.
 * 화면·서버와 무관한 순수 함수라 node --test로 검사합니다.
 *
 *   dates(start, days, weeks)            → ['2026-12-22', ...]  (days: 0=일 … 6=토)
 *   plan(pool, opts, seed)               → { sessions:[{no,date,q:[id…]}], need, unique, repeats }
 *   progress(course, attempts, now)      → 오늘 과제·강좌 전체 진도
 */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };

  function dates(start, days, weeks) {
    const set = new Set((days || []).map(Number)), out = [];
    if (!set.size || !(weeks > 0)) return out;
    const d = parse(start);
    for (let i = 0; i < weeks * 7; i++, d.setDate(d.getDate() + 1)) if (set.has(d.getDay())) out.push(key(d));
    return out;
  }

  // 같은 seed면 같은 결과 (다시 만들어도 회차 문제가 바뀌지 않게)
  function rng(seed) {
    let h = 2166136261;
    for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  }
  const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // 유형이 한쪽으로 몰리지 않게 섞기 (어법 수정 25개 연속 방지)
  function interleave(qs) {
    const groups = new Map();
    qs.forEach(q => { if (!groups.has(q.type)) groups.set(q.type, []); groups.get(q.type).push(q); });
    const lists = [...groups.values()], out = [];
    while (out.length < qs.length) lists.forEach(l => { if (l.length) out.push(l.shift()); });
    return out;
  }

  function filterPool(pool, o) {
    const lv = new Set((o.levels || []).map(Number)), tp = new Set(o.types || []), tc = new Set(o.topics || []);
    return pool.filter(q => (!lv.size || lv.has(Number(q.level))) && (!tp.size || tp.has(q.type)) && (!tc.size || tc.has(q.topic)));
  }

  function plan(pool, o, seed = 'course') {
    const ds = dates(o.start, o.days, o.weeks);
    const src = filterPool(pool, o);
    const r = rng(seed);
    // 진도 순서: 직접 고른 항목 순서 > 분류표 단원 순서 > 문제은행 순서
    const topicOrder = o.topics && o.topics.length ? o.topics : [...(o.order || []), ...new Set(src.map(q => q.topic))];
    const rank = q => { const i = topicOrder.indexOf(q.topic); return i < 0 ? 999 : i; };
    // 1바퀴째: 쉬운 것부터, 같은 난이도 안에서는 문법 항목 순서 + 약간 섞기
    const byLevel = lv => shuffle(src.filter(q => Number(q.level) === lv), r).sort((a, b) => rank(a) - rank(b));
    const levels = [...new Set(src.map(q => Number(q.level)))].sort();
    const first = levels.flatMap(byLevel);
    const per = Math.max(0, Math.min(Number(o.per) || 0, src.length));
    const need = ds.length * per;
    let seq = first.slice();
    while (seq.length < need + per) seq = seq.concat(levels.flatMap(lv => shuffle(src.filter(q => Number(q.level) === lv), r)));
    const sessions = ds.map((date, i) => {
      const picked = [], seen = new Set();
      while (picked.length < per && seq.length) {
        const k = seq.findIndex(q => !seen.has(q.id));
        if (k < 0) break;
        const [q] = seq.splice(k, 1); seen.add(q.id); picked.push(q);
      }
      return { no: i + 1, date, q: interleave(picked).map(q => q.id) };
    });
    return { sessions, need, unique: Math.min(src.length, need), repeats: Math.max(0, need - src.length), pool: src.length };
  }

  // 과제 완료 = 그 회차 날짜 이후에 푼 문제 (전에 연습한 문제도 과제일에 다시 풀어야 인정)
  function sessionDone(s, attempts) {
    const from = parse(s.date).getTime();
    return s.q.filter(id => attempts[id] && attempts[id].at >= from).length;
  }

  function progress(course, attempts, now = Date.now()) {
    const today = key(new Date(now));
    const ss = course.sessions || [];
    const rows = ss.map(s => ({ ...s, n: s.q.length, done: sessionDone(s, attempts || {}) }));
    const total = rows.reduce((a, s) => a + s.n, 0);
    const done = rows.reduce((a, s) => a + s.done, 0);
    const open = rows.filter(s => s.date <= today);
    return {
      total, done,
      today: rows.find(s => s.date === today) || null,
      next: rows.find(s => s.date > today) || null,
      overdue: open.filter(s => s.date < today && s.done < s.n),
      finished: rows.filter(s => s.done >= s.n).length,
      sessions: rows
    };
  }

  const api = { dates, plan, progress, sessionDone, key, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Curriculum = api;
})(typeof window !== 'undefined' ? window : globalThis);
