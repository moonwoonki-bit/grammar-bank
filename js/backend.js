/* 데이터 계층: 화면 코드는 이 인터페이스만 씁니다.
 *   local    : 브라우저 저장 (서버 없음). 계정은 data/users.json
 *   firebase : Firebase Auth + Firestore (REST 호출, 라이브러리 없음)
 *
 * 공통 인터페이스 (모두 async)
 *   init() · restore() · login(id, pw, keep) · logout() · changePassword(oldPw, newPw)
 *   loadMine() · myResults() · saveMine(key, value) · flush()
 *   listTests() · saveTest(t) · deleteTest(id)
 *   submitResult(res) · listResults(testId) · resetResult(testId, uid)
 *   listUsers() · classes() · createStudents(list)
 *   listCourses() · saveCourse(c) · deleteCourse(id) · attemptsOf(uid)   (강좌 커리큘럼)
 *   listNotices() · saveNotice(n) · deleteNotice(id)   (공지)
 */
(function (root) {
  const CFG = root.GQ_CONFIG || { backend: 'local' };
  const MINE_KEYS = ['attempts', 'cart', 'drafts', 'custom', 'selfTest'];
  const MINE_DEFAULTS = { attempts: {}, cart: [], drafts: {}, custom: [], selfTest: null };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  // Firebase는 비밀번호 6자 이상을 요구하므로, 학원 비밀번호(예: 1111) 앞에 고정 문구를 붙여 보냄
  const pwOf = pw => `enpeak#${String(pw ?? '')}`;

  class BackendError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

  /* ======================= 로컬 ======================= */
  function Local() {
    const LOCAL_TESTS = 'gq.tests.local.v1', LOCAL_COURSES = 'gq.courses.local.v1', LOCAL_NOTICES = 'gq.notices.local.v1';
    let me = null, store = null, baseTests = [];
    const L = Auth.local;
    return {
      mode: 'local', shared: false,
      async init() {
        const get = url => fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
        const [us, ts] = await Promise.allSettled([get('data/users.json'), get('data/tests.json')]);
        if (us.status !== 'fulfilled') throw new BackendError('계정 정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.', 'users');
        Auth.setUsers(us.value);
        baseTests = ts.status === 'fulfilled' && Array.isArray(ts.value) ? ts.value : [];
      },
      async restore() { me = Auth.current(); if (me) store = Auth.store(me.id); return me; },
      async login(id, pw, keep) { me = Auth.login(id, pw, keep); if (me) store = Auth.store(me.id); return me; },
      async logout() { Auth.logout(); me = null; store = null; },
      async changePassword() { throw new BackendError('서버 모드에서만 비밀번호를 바꿀 수 있습니다.', 'unsupported'); },
      async loadMine() {
        const legacy = L.get('gq.attempts.v1', null);   // 로그인 도입 전 기록은 처음 로그인한 계정으로 옮김
        if (legacy && !store.get('attempts', null)) {
          store.set('attempts', legacy); store.set('custom', L.get('gq.custom.v1', [])); store.set('cart', L.get('gq.cart.v1', []));
        }
        ['gq.attempts.v1', 'gq.custom.v1', 'gq.cart.v1'].forEach(k => L.del(k));
        const out = {};
        for (const k of MINE_KEYS) out[k] = store.get(k, MINE_DEFAULTS[k]);
        out.results = Object.values(store.get('results', {}) || {});
        return out;
      },
      async saveMine(key, value) { store.set(key, value); },
      async myResults() { return Object.values(store.get('results', {}) || {}); },
      async flush() {},
      async listTests() { return [...baseTests.map(t => ({ ...t, shared: true })), ...(L.get(LOCAL_TESTS, []) || []).map(t => ({ ...t, shared: false }))]; },
      async saveTest(t) { const list = (L.get(LOCAL_TESTS, []) || []).filter(x => x.id !== t.id); list.push(t); L.set(LOCAL_TESTS, list); },
      async deleteTest(id) { L.set(LOCAL_TESTS, (L.get(LOCAL_TESTS, []) || []).filter(x => x.id !== id)); },
      async submitResult(res) {
        const all = store.get('results', {}) || {};
        if (!res.self && all[res.testId]) throw new BackendError('이미 제출한 시험입니다.', 'exists');
        all[res.testId] = { ...res, uid: me.id }; store.set('results', all);
      },
      async resultsOfUser(uid) { return Auth.resultsOnThisDevice().filter(r => (r.user.uid || r.user.id) === uid).map(r => r.result); },
      async listResults(testId) { return Auth.resultsOnThisDevice().filter(r => r.result.testId === testId).map(r => ({ user: r.user, result: r.result })); },
      async resetResult(testId, uid) {
        const s = Auth.store(uid), all = s.get('results', {}) || {};
        delete all[testId]; s.set('results', all);
      },
      async listUsers() { return Auth.users(); },
      async classes() { return Auth.classes(); },
      async createStudents() { throw new BackendError('서버 모드에서만 화면에서 계정을 만들 수 있습니다. 로컬 모드는 tools/roster.js를 쓰세요.', 'unsupported'); },
      async listCourses() { return L.get(LOCAL_COURSES, []) || []; },
      async saveCourse(c) { const list = (L.get(LOCAL_COURSES, []) || []).filter(x => x.id !== c.id); list.push(c); L.set(LOCAL_COURSES, list); },
      async deleteCourse(id) { L.set(LOCAL_COURSES, (L.get(LOCAL_COURSES, []) || []).filter(x => x.id !== id)); },
      async attemptsOf(uid) { const a = Auth.store(uid).get('attempts', {}) || {}; return a; },
      async listNotices() { return L.get(LOCAL_NOTICES, []) || []; },
      async saveNotice(n) { const list = (L.get(LOCAL_NOTICES, []) || []).filter(x => x.id !== n.id); list.push(n); L.set(LOCAL_NOTICES, list); },
      async deleteNotice(id) { L.set(LOCAL_NOTICES, (L.get(LOCAL_NOTICES, []) || []).filter(x => x.id !== id)); },
      async listReading() { const b = L.get('gq.reading.v1', null) || {}; return { passages: b.passages || [], questions: b.questions || [] }; },
      async saveReading({ passages = [], questions = [] }) {
        const b = await this.listReading(), up = (list, add) => [...list.filter(x => !add.some(y => y.id === x.id)), ...add];
        L.set('gq.reading.v1', { passages: up(b.passages, passages), questions: up(b.questions, questions) });
      },
      async deleteReading(kind, id) { const b = await this.listReading(), k = kind === 'passage' ? 'passages' : 'questions'; b[k] = b[k].filter(x => x.id !== id); L.set('gq.reading.v1', b); },
      async getPack(tid) { return (L.get('gq.packs.v1', {}) || {})[tid] || null; },
      async savePack(tid, pack) { const m = L.get('gq.packs.v1', {}) || {}; m[tid] = pack; L.set('gq.packs.v1', m); },
      async deletePack(tid) { const m = L.get('gq.packs.v1', {}) || {}; delete m[tid]; L.set('gq.packs.v1', m); }
    };
  }

  // 문제별로 더 최근(at) 기록을, 날짜별 학습량(_log)은 큰 값을 남김
  // 같은 계정 두 기기 기록 합치기: 문제별로 더 최근(at) 기록, 날짜별 학습량(_log)은 큰 값.
  // '기록 지우기'(_reset 시각) 이전 기록은 버림
  function mergeAttempts(server, local) {
    server = isObj(server) ? server : {}; local = isObj(local) ? local : {};
    const R = Math.max(Number(server._reset) || 0, Number(local._reset) || 0);
    const out = {};
    for (const src of [server, local]) for (const [k, v] of Object.entries(src)) {
      if (k[0] === '_' || !isObj(v) || !(Number(v.at) >= R)) continue;
      const o = out[k];
      out[k] = !o || Number(v.at) >= Number(o.at) ? { ...v, tries: Math.max(v.tries || 0, o?.tries || 0) } : { ...o, tries: Math.max(o.tries || 0, v.tries || 0) };
    }
    const sR = Number(server._reset) || 0, lR = Number(local._reset) || 0;
    const logs = [lR >= sR ? local._log : null, sR >= lR ? server._log : null].filter(isObj);
    const log = {};
    for (const l of logs) for (const [d, n] of Object.entries(l)) log[d] = Math.max(Number(log[d]) || 0, Number(n) || 0);
    if (Object.keys(log).length) out._log = log;
    if (R) out._reset = R;
    return out;
  }

  /* ======================= Firebase (REST) ======================= */
  // Firestore 값 변환
  const enc = v => {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
  };
  const dec = v => {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]));
    return null;
  };
  const docData = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
  const docId = d => d.name.split('/').pop();
  const json = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };

  function Firebase() {
    const fb = CFG.firebase || {}, emu = CFG.emulator;
    if (!fb.apiKey || !fb.projectId) throw new BackendError('Firebase 설정(apiKey, projectId)이 비어 있습니다. js/config.js를 확인하세요.', 'config');
    const AUTH = emu ? `${emu.auth}/identitytoolkit.googleapis.com/v1` : 'https://identitytoolkit.googleapis.com/v1';
    const TOKEN = emu ? `${emu.auth}/securetoken.googleapis.com/v1/token` : 'https://securetoken.googleapis.com/v1/token';
    const DB = `${emu ? emu.firestore : 'https://firestore.googleapis.com'}/v1/projects/${fb.projectId}/databases/(default)/documents`;
    const KEY = `key=${encodeURIComponent(fb.apiKey)}`;
    const SESSION = 'gq.fb.session.v1';
    const sess = { local: (() => { try { return localStorage; } catch { return null; } })(), session: (() => { try { return sessionStorage; } catch { return null; } })() };
    const domain = CFG.loginDomain || 'enpeak.example.com';
    const emailOf = id => `${String(id).trim().toLowerCase()}@${domain}`;
    const idOf = email => String(email || '').split('@')[0];

    let tok = null;   // { idToken, refreshToken, uid, exp, keep }
    let me = null;

    const saveSession = () => {
      const s = tok ? JSON.stringify({ refreshToken: tok.refreshToken, uid: tok.uid }) : null;
      for (const [k, st] of Object.entries(sess)) {
        if (!st) continue;
        try { if (s && ((k === 'local') === !!tok.keep)) st.setItem(SESSION, s); else st.removeItem(SESSION); } catch {}
      }
    };

    async function call(url, opts = {}, authed = true, retried = false) {
      const headers = { 'Content-Type': 'application/json' };
      if (authed) { await ensureToken(); headers.Authorization = `Bearer ${tok.idToken}`; }
      let r;
      try { r = await fetch(url, { ...opts, headers }); }
      catch { throw new BackendError('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.', 'network'); }
      if (r.status === 401 && authed && !retried) { tok.exp = 0; return call(url, opts, authed, true); }
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        const m = body?.error?.message || '';
        if (r.status === 403 || m.includes('PERMISSION_DENIED')) throw new BackendError('권한이 없습니다.', 'denied');
        if (r.status === 404) throw new BackendError('없는 항목입니다.', 'notfound');
        if (r.status === 409 || m.includes('ALREADY_EXISTS')) throw new BackendError('이미 있는 항목입니다.', 'exists');
        throw new BackendError(`서버 오류 (${m || r.status})`, m || String(r.status));
      }
      return body;
    }

    async function ensureToken() {
      if (!tok) throw new BackendError('로그인이 필요합니다.', 'auth');
      if (tok.idToken && Date.now() < tok.exp - 60000) return;
      let r;
      try {
        r = await fetch(`${TOKEN}?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(tok.refreshToken)}` });
      } catch { throw new BackendError('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.', 'network'); }
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { tok = null; saveSession(); throw new BackendError('로그인이 만료되었습니다. 다시 로그인해 주세요.', 'auth'); }
      tok.idToken = b.id_token; tok.refreshToken = b.refresh_token; tok.exp = Date.now() + Number(b.expires_in || 3600) * 1000;
      saveSession();
    }

    // 없는 문서도 404(콘솔 오류) 없이 null로 받도록 batchGet 사용
    async function getDoc(path) {
      const name = `projects/${fb.projectId}/databases/(default)/documents/${path}`;
      const r = await call(`${DB}:batchGet`, { method: 'POST', body: JSON.stringify({ documents: [name] }) });
      return (Array.isArray(r) ? r : []).find(x => x.found)?.found || null;
    }
    const setDoc = (path, data, mustCreate = false) =>
      call(`${DB}/${path}${mustCreate ? '?currentDocument.exists=false' : ''}`, { method: 'PATCH', body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
    const delDoc = path => call(`${DB}/${path}`, { method: 'DELETE' });
    async function listDocs(coll) {
      const out = []; let page = '';
      do {
        const b = await call(`${DB}/${coll}?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
        out.push(...(b.documents || [])); page = b.nextPageToken || '';
      } while (page);
      return out;
    }
    async function query(coll, field, value) {
      const b = await call(`${DB}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: enc(value) } } } }) });
      return (Array.isArray(b) ? b : []).filter(x => x.document).map(x => x.document);
    }

    async function loadProfile() {
      const d = await getDoc(`users/${tok.uid}`);
      if (!d) return null;
      const u = docData(d);
      return { id: u.loginId || idOf(''), uid: tok.uid, name: u.name || u.loginId, role: u.role === 'teacher' ? 'teacher' : 'student', class: u.class || '', groups: Array.isArray(u.groups) ? u.groups : [], school: u.school || '' };
    }

    // 내 기록은 문서 하나(userdata/{uid})에 모아 저장, 잦은 저장은 묶어서 보냄 (무료 한도 절약)
    let pending = {}, timer = null, flushing = null;
    async function flush() {
      clearTimeout(timer); timer = null;
      if (!tok || !Object.keys(pending).length) return flushing;
      const batch = pending; pending = {};
      // 같은 계정을 두 기기에서 동시에 쓰면 서로 덮어쓰지 않도록, 저장 직전 서버 기록과 합침
      if (batch.attempts) {
        try { const d = await getDoc(`userdata/${tok.uid}`); if (d) batch.attempts = mergeAttempts(json(docData(d).attempts, {}), batch.attempts); }
        catch (e) { pending = { ...batch, ...pending }; throw e; }
      }
      const fields = Object.fromEntries(Object.entries(batch).map(([k, v]) => [k, JSON.stringify(v)]));
      const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${k}`).join('&');
      flushing = call(`${DB}/userdata/${tok.uid}?${mask}`, { method: 'PATCH', body: JSON.stringify({ fields: enc(fields).mapValue.fields }) })
        .catch(e => { pending = { ...batch, ...pending }; throw e; });
      return flushing;
    }

    const parseResult = (d, users) => {
      const x = docData(d);
      return { uid: x.uid, testId: x.testId, title: x.title, self: !!x.self, questionIds: x.questionIds || [], answers: json(x.answers, []), items: json(x.items, []), score: x.score, max: x.max, at: x.at };
    };

    return {
      mode: 'firebase', shared: true,
      async init() {},
      async restore() {
        let s = null;
        for (const st of [sess.session, sess.local]) { try { s = s || JSON.parse(st?.getItem(SESSION) || 'null'); } catch {} }
        if (!s?.refreshToken) return null;
        tok = { refreshToken: s.refreshToken, uid: s.uid, exp: 0, keep: !!sess.local?.getItem(SESSION) };
        try { me = await loadProfile(); } catch (e) { if (e.code === 'auth') return null; throw e; }
        if (!me) { tok = null; saveSession(); }
        return me;
      },
      async login(id, pw, keep) {
        let r;
        try {
          r = await fetch(`${AUTH}/accounts:signInWithPassword?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: emailOf(id), password: pwOf(pw), returnSecureToken: true }) });
        } catch { throw new BackendError('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.', 'network'); }
        const b = await r.json().catch(() => ({}));
        if (!r.ok) {
          const m = b?.error?.message || '';
          if (m.includes('TOO_MANY_ATTEMPTS')) throw new BackendError('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.', 'rate');
          return null;
        }
        tok = { idToken: b.idToken, refreshToken: b.refreshToken, uid: b.localId, exp: Date.now() + Number(b.expiresIn || 3600) * 1000, keep: !!keep };
        me = await loadProfile();
        if (!me) { tok = null; throw new BackendError('등록되지 않은 계정입니다. 선생님께 문의하세요.', 'nouser'); }
        saveSession();
        return me;
      },
      async logout() { try { await flush(); } catch {} tok = null; me = null; pending = {}; saveSession(); },
      async changePassword(oldPw, newPw) {
        const ok = await fetch(`${AUTH}/accounts:signInWithPassword?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: emailOf(me.id), password: pwOf(oldPw), returnSecureToken: true }) }).then(r => r.ok).catch(() => false);
        if (!ok) throw new BackendError('현재 비밀번호가 맞지 않습니다.', 'auth');
        await ensureToken();
        const r = await fetch(`${AUTH}/accounts:update?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: tok.idToken, password: pwOf(newPw), returnSecureToken: true }) });
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new BackendError(String(b?.error?.message || '').includes('WEAK_PASSWORD') ? '비밀번호는 4자 이상이어야 합니다.' : '비밀번호를 바꾸지 못했습니다.', 'pw');
        tok.idToken = b.idToken; tok.refreshToken = b.refreshToken; tok.exp = Date.now() + Number(b.expiresIn || 3600) * 1000; saveSession();
      },
      async loadMine() {
        const [d, rs] = await Promise.all([getDoc(`userdata/${tok.uid}`), query('results', 'uid', tok.uid)]);
        const x = d ? docData(d) : {};
        const out = {};
        for (const k of MINE_KEYS) out[k] = json(x[k], MINE_DEFAULTS[k]);
        out.results = rs.map(r => parseResult(r));
        return out;
      },
      async myResults() { return (await query('results', 'uid', tok.uid)).map(r => parseResult(r)); },
      async saveMine(key, value) {
        pending[key] = value;
        clearTimeout(timer);
        timer = setTimeout(() => flush().catch(e => root.dispatchEvent(new CustomEvent('gq-save-error', { detail: e }))), key === 'drafts' ? 2500 : 600);
      },
      flush,
      async listTests() {
        return (await listDocs('tests')).map(d => { const x = docData(d); return { id: docId(d), title: x.title, classes: x.classes || [], questions: x.questions || [], created: x.created || '', shared: true }; });
      },
      async saveTest(t) { await setDoc(`tests/${t.id}`, { title: t.title, classes: t.classes, questions: t.questions, created: t.created }); },
      async deleteTest(id) { await delDoc(`tests/${id}`); },
      async listCourses() {
        return (await listDocs('courses')).map(d => { const x = docData(d); return { ...json(x.plan, {}), id: docId(d), name: x.name, classes: x.classes || [], created: x.created || '' }; });
      },
      async saveCourse(c) {
        const { id, name, classes, created, ...plan } = c;
        await setDoc(`courses/${id}`, { name, classes, created, plan: JSON.stringify(plan) });
      },
      async deleteCourse(id) { await delDoc(`courses/${id}`); },
      async attemptsOf(uid) { const d = await getDoc(`userdata/${uid}`); return d ? json(docData(d).attempts, {}) : {}; },
      async listNotices() { return (await listDocs('notices')).map(d => ({ id: docId(d), ...docData(d) })); },
      async saveNotice(n) { await setDoc(`notices/${n.id}`, { date: n.date, tag: n.tag, title: n.title, body: n.body || '' }); },
      async deleteNotice(id) { await delDoc(`notices/${id}`); },
      async submitResult(res) {
        const rid = `${res.testId}__${tok.uid}`;
        try {
          await setDoc(`results/${rid}`, { uid: tok.uid, testId: res.testId, title: res.title, self: !!res.self, questionIds: res.questionIds,
            answers: JSON.stringify(res.answers), items: JSON.stringify(res.items), score: res.score, max: res.max, at: res.at }, true);
        } catch (e) {
          if (e.code === 'exists' || e.code === 'FAILED_PRECONDITION' || String(e.code).includes('FAILED_PRECONDITION')) throw new BackendError('이미 제출한 시험입니다.', 'exists');
          throw e;
        }
      },
      async listResults(testId) {
        const [rs, users] = await Promise.all([query('results', 'testId', testId), this.listUsers()]);
        return rs.map(d => { const r = parseResult(d); return { user: users.find(u => u.uid === r.uid) || { id: '?', name: '(삭제된 계정)', class: '', role: 'student', uid: r.uid }, result: r }; });
      },
      // 학생 한 명의 모든 결과 (배정 시험 + 재시험·자기 시험) — 학부모용 분석표
      async resultsOfUser(uid) { return (await query('results', 'uid', uid)).map(r => parseResult(r)); },
      async resetResult(testId, uid) { await delDoc(`results/${testId}__${uid}`); },
      async listUsers() {
        if (me.role !== 'teacher') return [me];
        return (await listDocs('users')).map(d => { const u = docData(d); return { id: u.loginId, uid: docId(d), name: u.name, role: u.role === 'teacher' ? 'teacher' : 'student', class: u.class || '', groups: Array.isArray(u.groups) ? u.groups : [], school: u.school || '' }; })
          .sort((a, b) => String(a.id).localeCompare(String(b.id)));
      },
      async classes() {
        const us = await this.listUsers();
        return [...new Set(us.filter(u => u.role === 'student' && u.class).map(u => u.class))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
      },
      // 선생님이 학생 계정 생성: [{ loginId, name, class, password }] → 결과 목록
      async createStudents(list) {
        const out = [];
        for (const s of list) {
          try {
            const r = await fetch(`${AUTH}/accounts:signUp?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: emailOf(s.loginId), password: pwOf(s.password), returnSecureToken: true }) });
            const b = await r.json().catch(() => ({}));
            if (!r.ok) { out.push({ ...s, ok: false, error: String(b?.error?.message || '').includes('EMAIL_EXISTS') ? '이미 있는 아이디' : '생성 실패' }); continue; }
            await setDoc(`users/${b.localId}`, { loginId: s.loginId, name: s.name, class: s.class, groups: s.groups || [], ...(s.school ? { school: s.school } : {}), role: 'student' });
            out.push({ ...s, uid: b.localId, ok: true });
          } catch (e) { out.push({ ...s, ok: false, error: e.message }); }
        }
        return out;
      },
      // 독해 은행·시험별 묶음 (문서마다 data 칸 하나에 JSON)
      async listReading() {
        const [ps, qs] = await Promise.all([listDocs('passages'), listDocs('readingQuestions')]);
        const rows = list => list.map(d => ({ ...json(docData(d).data, {}), id: docId(d) }));
        return { passages: rows(ps), questions: rows(qs) };
      },
      async saveReading({ passages = [], questions = [] }) {
        const jobs = [...passages.map(p => [`passages/${p.id}`, p]), ...questions.map(q => [`readingQuestions/${q.id}`, q])];
        for (let i = 0; i < jobs.length; i += 10) await Promise.all(jobs.slice(i, i + 10).map(([path, x]) => { const { id, ...rest } = x; return setDoc(path, { data: JSON.stringify(rest) }); }));
      },
      async deleteReading(kind, id) { await delDoc(`${kind === 'passage' ? 'passages' : 'readingQuestions'}/${id}`); },
      async getPack(tid) { const d = await getDoc(`readingPacks/${tid}`); return d ? json(docData(d).data, null) : null; },
      async savePack(tid, pack) { await setDoc(`readingPacks/${tid}`, { data: JSON.stringify(pack) }); },
      async deletePack(tid) { try { await delDoc(`readingPacks/${tid}`); } catch (e) { if (e.code !== 'notfound') throw e; } },
      async updateStudent(uid, patch) { const cur = (await this.listUsers()).find(u => u.uid === uid); await setDoc(`users/${uid}`, { loginId: cur.id, name: patch.name ?? cur.name, class: patch.class ?? cur.class, groups: patch.groups ?? cur.groups ?? [], ...((patch.school ?? cur.school) ? { school: patch.school ?? cur.school } : {}), role: cur.role }); }
    };
  }

  if (typeof window === 'undefined') { module.exports = { enc, dec, pwOf, mergeAttempts }; return; }   // Node(tools/)에서는 값 변환기만 씀
  let impl;
  try { impl = CFG.backend === 'firebase' ? Firebase() : Local(); }
  catch (e) { console.error(e); impl = Local(); impl.configError = e.message; }
  impl.BackendError = BackendError;
  impl.idleMinutes = Number(CFG.idleLogoutMinutes) || 0;
  root.Backend = impl;
})(typeof window !== 'undefined' ? window : globalThis);
