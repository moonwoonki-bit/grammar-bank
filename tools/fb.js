// Node용 Firebase REST 도우미 (tools/*.js에서 사용). js/config.js의 설정을 읽음.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { enc, dec, pwOf } = require('../js/backend.js');

function loadConfig() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/config.js'), 'utf8'), ctx);
  const c = ctx.window.GQ_CONFIG;
  if (process.env.GQ_EMULATOR) { c.emulator = { auth: 'http://127.0.0.1:9099', firestore: 'http://127.0.0.1:8080' }; c.backend = 'firebase'; }
  if (process.env.GQ_PROJECT) c.firebase.projectId = process.env.GQ_PROJECT;
  if (process.env.GQ_APIKEY) c.firebase.apiKey = process.env.GQ_APIKEY;
  return c;
}

function client(c = loadConfig()) {
  const emu = c.emulator, fb = c.firebase;
  if (!fb.apiKey || !fb.projectId) throw new Error('js/config.js의 firebase.apiKey, projectId가 비어 있습니다.');
  const AUTH = emu ? `${emu.auth}/identitytoolkit.googleapis.com/v1` : 'https://identitytoolkit.googleapis.com/v1';
  const DB = `${emu ? emu.firestore : 'https://firestore.googleapis.com'}/v1/projects/${fb.projectId}/databases/(default)/documents`;
  const KEY = `key=${encodeURIComponent(fb.apiKey)}`;
  const emailOf = id => `${String(id).trim().toLowerCase()}@${c.loginDomain}`;
  let token = null;
  const post = async (url, body, auth) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const b = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body: b };
  };
  const api = {
    config: c, emailOf,
    async signUp(id, pw) { return post(`${AUTH}/accounts:signUp?${KEY}`, { email: emailOf(id), password: pwOf(pw), returnSecureToken: true }); },
    async signIn(id, pw) { const r = await post(`${AUTH}/accounts:signInWithPassword?${KEY}`, { email: emailOf(id), password: pwOf(pw), returnSecureToken: true }); if (r.ok) token = r.body.idToken; return r; },
    useToken(t) { token = t; },
    async setDoc(p, data) {
      const r = await fetch(`${DB}/${p}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
      const b = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body: b };
    },
    async getDoc(p) {
      const r = await fetch(`${DB}/${p}`, { headers: { Authorization: `Bearer ${token}` } });
      const b = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data: r.ok ? Object.fromEntries(Object.entries(b.fields || {}).map(([k, v]) => [k, dec(v)])) : null };
    },
    async listUsers() {
      const r = await fetch(`${DB}/users?pageSize=300`, { headers: { Authorization: `Bearer ${token}` } });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`계정 목록을 읽지 못했습니다 (${r.status})`);
      return (b.documents || []).map(d => ({ uid: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)])) }));
    }
  };
  return api;
}
module.exports = { loadConfig, client };
