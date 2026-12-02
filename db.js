// ชั้นกลางระหว่างเกมกับฐานข้อมูล: Firebase (ของจริง) หรือ Local (โหมดซ้อมในเบราว์เซอร์เดียว)
import { firebaseConfig } from './firebase-config.js';

const isDemo = !firebaseConfig.apiKey || /ใส่ค่า/.test(firebaseConfig.apiKey) || new URLSearchParams(location.search).has('demo');

export async function initDB({ role }) {
  return isDemo ? localDB(role) : firebaseDB(role);
}

/* ---------------- Firebase ---------------- */
async function firebaseDB(role) {
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [A, AU, D] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-database.js')]);
  const app = A.initializeApp(firebaseConfig);
  const auth = AU.getAuth(app);
  const db = D.getDatabase(app);
  const r = p => D.ref(db, p);

  const user = await new Promise((res, rej) => {
    let first = true;
    AU.onAuthStateChanged(auth, u => {
      if (u) { if (first) { first = false; res(u); } return; }
      if (role === 'host') { if (first) { first = false; res(null); } return; }
      AU.signInAnonymously(auth).catch(rej);
    });
  });

  const api = {
    mode: 'live',
    uid: user ? user.uid : null,
    email: user && !user.isAnonymous ? user.email : null,
    isHost: !!(user && !user.isAnonymous),
    TS: D.serverTimestamp(),
    async signInHost() {
      const p = new AU.GoogleAuthProvider();
      try { await AU.signInWithPopup(auth, p); }
      catch (e) { if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') await AU.signInWithRedirect(auth, p); else throw e; }
      location.reload();
    },
    async signOut() { await AU.signOut(auth); location.reload(); },
    on(path, cb, onErr) { return D.onValue(r(path), s => cb(s.val()), e => onErr && onErr(e)); },
    set: (p, v) => D.set(r(p), v),
    update: (p, v) => D.update(r(p), v),
    remove: p => D.remove(r(p)),
    async claim(path, uid) {
      const res = await D.runTransaction(r(path), cur => (cur == null || cur === uid) ? uid : undefined);
      return res.committed;
    },
    connected(cb) { let t; D.onValue(r('.info/connected'), s => { clearTimeout(t); if (s.val()) cb(true); else t = setTimeout(() => cb(false), 3500); }); },
    presence(path) {
      let off = null;
      D.onValue(r('.info/connected'), s => {
        if (!s.val()) return;
        D.onDisconnect(r(path)).set(false).then(() => D.set(r(path), true)).catch(() => {});
      });
      return () => { D.onDisconnect(r(path)).cancel().catch(() => {}); };
    }
  };
  return api;
}

/* ---------------- Local (โหมดซ้อม) ---------------- */
function localDB(role) {
  const KEY = 'ic-demo-db';
  const TS = { '.sv': 'timestamp' };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const listeners = new Set();
  const parts = p => p.split('/').filter(Boolean);
  const get = (o, p) => parts(p).reduce((a, k) => (a == null ? a : a[k]), o);
  const fix = v => (v && typeof v === 'object') ? (v['.sv'] ? Date.now() : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))) : v;
  function setIn(o, p, v) {
    const ks = parts(p); let cur = o;
    for (let i = 0; i < ks.length - 1; i++) { if (cur[ks[i]] == null || typeof cur[ks[i]] !== 'object') cur[ks[i]] = {}; cur = cur[ks[i]]; }
    const last = ks[ks.length - 1];
    if (v == null) delete cur[last]; else cur[last] = fix(v);
  }
  function fire() { const s = read(); listeners.forEach(l => { const v = get(s, l.p) ?? null; const j = JSON.stringify(v); if (j !== l.last) { l.last = j; l.cb(v); } }); }
  function commit(fn) { const s = read(); fn(s); localStorage.setItem(KEY, JSON.stringify(s)); setTimeout(fire, 0); }
  addEventListener('storage', e => { if (e.key === KEY) fire(); });
  let uid = sessionStorage.getItem('ic-uid');
  if (!uid) { uid = 'demo-' + Math.random().toString(36).slice(2, 9); sessionStorage.setItem('ic-uid', uid); }
  return {
    mode: 'demo', uid, email: 'โหมดซ้อม', isHost: role === 'host', TS,
    async signInHost() {}, async signOut() {},
    on(p, cb) { const l = { p, cb, last: undefined }; listeners.add(l); setTimeout(fire, 0); return () => listeners.delete(l); },
    async set(p, v) { if (role === 'player') guard(p); commit(s => setIn(s, p, v)); },
    async update(p, o) { if (role === 'player') guard(p); commit(s => Object.entries(o).forEach(([k, v]) => setIn(s, p + '/' + k, v))); },
    async remove(p) { commit(s => setIn(s, p, null)); },
    async claim(p, id) { const cur = get(read(), p); if (cur != null && cur !== id) return false; commit(s => setIn(s, p, id)); return true; },
    connected(cb) { cb(true); },
    presence(p) { commit(s => setIn(s, p, true)); addEventListener('pagehide', () => commit(s => setIn(s, p, false))); return () => {}; }
  };
  // จำลองกฎความปลอดภัยแบบเดียวกับ Firebase: น้องเขียนผลตาได้เฉพาะตอนเปิดรับ และเฉพาะกลุ่มตัวเอง
  function guard(p) {
    const s = read(); const m = p.match(/^groups\/(\d+)\/rounds\/(\d+)/);
    if (m) {
      const g = s.groups && s.groups[m[1]];
      if (!g || g.owner !== uid || !s.game || s.game.phase !== 'open' || String(s.game.round) !== m[2]) { const e = new Error('PERMISSION_DENIED'); e.code = 'PERMISSION_DENIED'; throw e; }
    }
  }
}
