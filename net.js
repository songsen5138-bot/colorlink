// ===================== 데이터 연결 : Firebase 실시간 데이터베이스 / 체험(로컬) 모드 =====================
// 두 모드 모두 같은 함수 모양을 가져요:
//   now(), on(path, cb) → 해제함수, get(path), set(path, v), update(path, obj), remove(path),
//   tx(path, fn) → {committed, value}, onDisconnectRemove(path), newKey()
import { firebaseConfig } from "./firebase-config.js";

const ROOT = "colorlink";
const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";

export async function createNet() {
  const ok = firebaseConfig && firebaseConfig.databaseURL && !String(firebaseConfig.databaseURL).includes("여기에");
  const forceLocal = new URLSearchParams(location.search).has("local");
  if (ok && !forceLocal) {
    try { return await firebaseNet(); } catch (e) { console.error(e); alert("Firebase 연결에 실패했어요. firebase-config.js를 확인해 주세요.\n" + e.message); }
  }
  return localNet();
}

// ---------------------------------------------------------------- Firebase
async function firebaseNet() {
  const { initializeApp } = await import(SDK + "firebase-app.js");
  const D = await import(SDK + "firebase-database.js");
  const app = initializeApp(firebaseConfig);
  const db = D.getDatabase(app);
  const R = (p) => D.ref(db, p ? `${ROOT}/${p}` : ROOT);
  let offset = 0;
  D.onValue(D.ref(db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
  let connected = false;
  const connCbs = [];
  D.onValue(D.ref(db, ".info/connected"), (s) => { connected = !!s.val(); connCbs.forEach((f) => f(connected)); });
  return {
    mode: "firebase",
    now: () => Date.now() + offset,
    on(path, cb) { return D.onValue(R(path), (s) => cb(s.val())); },
    async get(path) { return (await D.get(R(path))).val(); },
    set: (path, v) => D.set(R(path), v),
    update: (path, obj) => D.update(R(path), obj),
    remove: (path) => D.remove(R(path)),
    async tx(path, fn) {
      const r = await D.runTransaction(R(path), (cur) => fn(cur));
      return { committed: r.committed, value: r.snapshot.val() };
    },
    onDisconnectRemove: (path) => D.onDisconnect(R(path)).remove(),
    newKey: () => D.push(R("matches")).key,
    onConnection(cb) { connCbs.push(cb); cb(connected); },
  };
}

// ---------------------------------------------------------------- 체험(로컬) 모드
// 같은 브라우저의 여러 탭끼리만 대전돼요. (Firebase 설정 전에 혼자 시험해 보기)
// IndexedDB 트랜잭션으로 여러 탭이 동시에 고쳐도 한 번에 하나씩만 적용돼요.
function localNet() {
  const bc = "BroadcastChannel" in window ? new BroadcastChannel("colorlink_local") : null;
  const subs = [];
  const parts = (p) => (p ? p.split("/").filter(Boolean) : []);
  const getAt = (o, p) => parts(p).reduce((a, k) => (a == null ? undefined : a[k]), o);
  const clean = (v) => {                    // Firebase처럼 빈 값은 지움
    if (v === null || v === undefined) return undefined;
    if (Array.isArray(v)) { const a = v.map(clean); return a.length ? a : undefined; }
    if (typeof v === "object") {
      const o = {}; for (const k in v) { const c = clean(v[k]); if (c !== undefined) o[k] = c; }
      return Object.keys(o).length ? o : undefined;
    }
    return v;
  };
  const setAt = (o, p, v) => {
    const ks = parts(p);
    let cur = o;
    for (let i = 0; i < ks.length - 1; i++) { if (typeof cur[ks[i]] !== "object" || cur[ks[i]] === null) cur[ks[i]] = {}; cur = cur[ks[i]]; }
    const c = clean(JSON.parse(JSON.stringify(v ?? null)));
    if (c === undefined) delete cur[ks[ks.length - 1]]; else cur[ks[ks.length - 1]] = c;
    return o;
  };
  const dbp = new Promise((res, rej) => {
    const rq = indexedDB.open("colorlink_local", 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
  // 전체 데이터를 읽고 → 바꾸고 → 저장하는 일을 한 트랜잭션으로
  async function rmw(fn) {
    const db = await dbp;
    return new Promise((res, rej) => {
      const t = db.transaction("kv", "readwrite"), st = t.objectStore("kv");
      let out;
      const g = st.get("db");
      g.onsuccess = () => {
        const data = g.result || {};
        const r = fn(data);
        out = r;
        if (r && r.write) st.put(clean(data) || {}, "db");
      };
      t.oncomplete = () => { if (out && out.write) { notify(); if (bc) bc.postMessage("x"); } res(out); };
      t.onerror = () => rej(t.error);
    });
  }
  async function readAll() {
    const db = await dbp;
    return new Promise((res) => { const g = db.transaction("kv").objectStore("kv").get("db"); g.onsuccess = () => res(g.result || {}); });
  }
  async function notify() {
    const data = await readAll();
    subs.forEach((s) => {
      const v = getAt(data, s.path); const j = JSON.stringify(v ?? null);
      if (j !== s.last) { s.last = j; s.cb(v === undefined ? null : JSON.parse(j)); }
    });
  }
  if (bc) bc.onmessage = () => notify();
  const dcPaths = new Set();
  window.addEventListener("pagehide", () => { rmw((d) => { dcPaths.forEach((p) => setAt(d, p, null)); return { write: true }; }); });
  return {
    mode: "local",
    now: () => Date.now(),
    on(path, cb) { const s = { path, cb, last: undefined }; subs.push(s); notify(); return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; },
    async get(path) { const v = getAt(await readAll(), path); return v === undefined ? null : JSON.parse(JSON.stringify(v)); },
    set: (path, v) => rmw((d) => { setAt(d, path, v); return { write: true }; }),
    update: (path, obj) => rmw((d) => { for (const k in obj) setAt(d, (path ? path + "/" : "") + k, obj[k]); return { write: true }; }),
    remove: (path) => rmw((d) => { setAt(d, path, null); return { write: true }; }),
    async tx(path, fn) {
      const r = await rmw((d) => {
        const cur = getAt(d, path);
        const next = fn(cur === undefined ? null : JSON.parse(JSON.stringify(cur)));
        if (next === undefined) return { write: false, committed: false };
        setAt(d, path, next);
        return { write: true, committed: true };
      });
      return { committed: r.committed, value: await this.get(path) };
    },
    onDisconnectRemove(path) { dcPaths.add(path); return Promise.resolve(); },
    newKey: () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    onConnection(cb) { cb(true); },
  };
}
