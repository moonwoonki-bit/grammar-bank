/* 계정 · 세션 · 계정별 저장소
 * 지금: data/users.json 의 계정으로 브라우저 안에서 로그인 (서버 없음, 비용 0원)
 * 나중: 이 파일만 Supabase 같은 서버 로그인으로 바꾸면 나머지 코드는 그대로 씀
 */
(function (root) {
  // 순수 JS SHA-256 (https가 아닌 곳에서도 동작하도록 crypto.subtle에 기대지 않음)
  function sha256(msg) {
    const bytes = new TextEncoder().encode(msg);
    const K = [], H0 = [];
    for (let c = 2, i = 0; i < 64; c++) {
      let prime = true;
      for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
      if (!prime) continue;
      const frac = x => ((x - Math.floor(x)) * 4294967296) | 0;
      if (i < 8) H0[i] = frac(Math.pow(c, 1 / 2));
      K[i++] = frac(Math.pow(c, 1 / 3));
    }
    const len = bytes.length, total = ((len + 9 + 63) >> 6) << 4;
    const w = new Array(total).fill(0);
    for (let i = 0; i < len; i++) w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    w[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    w[total - 1] = len * 8;
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    let H = H0.slice();
    for (let j = 0; j < total; j += 16) {
      const W = w.slice(j, j + 16);
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        if (i >= 16) {
          const x = W[i - 15], y = W[i - 2];
          W[i] = (W[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + W[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0;
        }
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [a, b, c, d, e, f, g, h].map((v, i) => (v + H[i]) | 0);
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }

  const hashPw = (id, pw) => sha256(`gq:${String(id).trim().toLowerCase()}:${pw}`);

  /* 저장소 래퍼: localStorage가 막혀도(사생활 보호 모드 등) 예외 없이 동작 */
  function safe(storage) {
    return {
      get(k, d) { try { const v = JSON.parse(storage().getItem(k)); return v ?? d; } catch { return d; } },
      set(k, v) { try { storage().setItem(k, JSON.stringify(v)); } catch {} },
      del(k) { try { storage().removeItem(k); } catch {} }
    };
  }
  const local = safe(() => localStorage), session = safe(() => sessionStorage);
  const SESSION = 'gq.session.v1';

  let users = [];

  const Auth = {
    sha256, hashPw,
    setUsers(list) {
      users = (Array.isArray(list) ? list : []).filter(u => u && typeof u.id === 'string' && typeof u.pw === 'string' && /^[0-9a-f]{64}$/.test(u.pw))
        .map(u => ({ id: u.id.trim().toLowerCase(), name: String(u.name || u.id), pw: u.pw,
          role: u.role === 'teacher' ? 'teacher' : 'student', class: typeof u.class === 'string' ? u.class.trim() : '' }));
    },
    login(id, pw, keep) {
      const uid = String(id || '').trim().toLowerCase();
      const u = users.find(x => x.id === uid);
      if (!u || u.pw !== hashPw(uid, String(pw || ''))) return null;
      const s = { id: u.id, at: Date.now() };
      // '로그인 유지'를 켜지 않으면 브라우저 탭을 닫을 때 로그아웃 (공용 PC 대비)
      (keep ? local : session).set(SESSION, s);
      (keep ? session : local).del(SESSION);
      return Auth.profile(u.id);
    },
    // 이름·반·역할은 저장된 세션이 아니라 항상 계정 파일에서 읽음 (세션 위조로 선생님 권한 못 얻게)
    profile(id) { const u = users.find(x => x.id === id); return u ? { id: u.id, name: u.name, role: u.role, class: u.class } : null; },
    current() {
      const s = session.get(SESSION, null) || local.get(SESSION, null);
      return s ? Auth.profile(s.id) : null;
    },
    users() { return users.map(u => Auth.profile(u.id)); },
    classes() { return [...new Set(users.filter(u => u.role === 'student' && u.class).map(u => u.class))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })); },
    // 이 기기(브라우저)에 저장된 모든 학생의 시험 결과 (공용 PC에서 선생님이 모아 보기용)
    resultsOnThisDevice() {
      const out = [];
      for (const u of users) {
        const r = local.get(`gq.u.${u.id}.results`, null);
        if (r && typeof r === 'object') for (const res of Object.values(r)) if (res && res.testId) out.push({ user: Auth.profile(u.id), result: res });
      }
      return out;
    },
    logout() { local.del(SESSION); session.del(SESSION); },

    /* 계정별 저장: 키 앞에 계정 id를 붙여 서로 섞이지 않게 함 */
    store(uid) {
      const key = name => `gq.u.${uid}.${name}`;
      return { get: (name, d) => local.get(key(name), d), set: (name, v) => local.set(key(name), v) };
    },
    local,
    /* 한글 자판 상태로 친 영문 아이디·비밀번호를 영문 키로 되돌림 (예: ㅁ으ㅑㅜ → admin) */
    fixKeyboard(text) {
      const K = { 'ㄱ':'r','ㄲ':'R','ㄴ':'s','ㄷ':'e','ㄸ':'E','ㄹ':'f','ㅁ':'a','ㅂ':'q','ㅃ':'Q','ㅅ':'t','ㅆ':'T','ㅇ':'d','ㅈ':'w','ㅉ':'W','ㅊ':'c','ㅋ':'z','ㅌ':'x','ㅍ':'v','ㅎ':'g',
        'ㅏ':'k','ㅐ':'o','ㅑ':'i','ㅒ':'O','ㅓ':'j','ㅔ':'p','ㅕ':'u','ㅖ':'P','ㅗ':'h','ㅘ':'hk','ㅙ':'ho','ㅚ':'hl','ㅛ':'y','ㅜ':'n','ㅝ':'nj','ㅞ':'np','ㅟ':'nl','ㅠ':'b','ㅡ':'m','ㅢ':'ml','ㅣ':'l',
        'ㄳ':'rt','ㄵ':'sw','ㄶ':'sg','ㄺ':'fr','ㄻ':'fa','ㄼ':'fq','ㄽ':'ft','ㄾ':'fx','ㄿ':'fv','ㅀ':'fg','ㅄ':'qt' };
      const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
      return [...String(text ?? '')].map(ch => {
        const c = ch.charCodeAt(0) - 0xAC00;
        if (c >= 0 && c < 11172) return K[CHO[Math.floor(c / 588)]] + K[JUNG[Math.floor(c % 588 / 28)]] + (c % 28 ? K[JONG[c % 28]] : '');
        return K[ch] ?? ch;
      }).join('');
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Auth;
  else root.Auth = Auth;
})(typeof window !== 'undefined' ? window : globalThis);
