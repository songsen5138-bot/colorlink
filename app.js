// ===================== 냥냥 컬러 링크 (깃허브 페이지 + Firebase 버전) =====================
import { createNet } from "./net.js";

const $ = (id) => document.getElementById(id);
const net = await createNet();
const store = net.mode === "local" ? sessionStorage : localStorage;   // 체험 모드는 탭마다 다른 사람
let uid = store.getItem("cl_uid");
if (!uid) { uid = "u" + Math.random().toString(36).slice(2, 10); store.setItem("cl_uid", uid); }
let myName = store.getItem("cl_name") || "";
const sid = "s" + Math.random().toString(36).slice(2, 8);     // 이 화면(탭)만의 번호 — 새로고침해도 접속 표시가 지워지지 않게

let mid = null, M = null, unsubMatch = null;
let drawing = [], lastLineCount = -1, lastTurn = -1, lastPhase = "", pointerDown = false;
let resultShownFor = "", queueTimer = null, inQueue = false, atLogin = false, quitHandled = "";

const LABEL = {
  board: (v) => ({ "5x5": "5×5", "10x10": "10×10", "5x10": "5×10" }[v]),
  mode: (v) => (v === "long" ? "둘레 길게" : "둘레 짧게"),
};
const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const keyOf = (name) => encodeURIComponent(name).replace(/\./g, "%2E");

if (net.mode === "local") { $("modeBanner").textContent = "체험 모드 · 같은 브라우저의 탭끼리만 대전돼요"; $("modeBanner").classList.add("show"); }

// ------------------------------------------------ 화면
function show(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("show", s.id === "scr-" + name));
  if (name !== "game") document.body.classList.remove("in-game");
}
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 1700); }
function closeModals() { document.querySelectorAll(".modal").forEach((m) => m.classList.remove("show")); }

// ------------------------------------------------ 접속 표시
async function presence() {
  await net.set(`online/${uid}/${sid}`, { name: myName || "?", ts: net.now() });
  net.onDisconnectRemove(`online/${uid}/${sid}`);
}
let onlineData = null;
net.on("online", (v) => { onlineData = v; $("onlineCount").textContent = v ? Object.keys(v).length : 0; renderWho(); });
function renderWho() {
  const v = onlineData || {};
  const people = Object.entries(v).filter(([u]) => u !== uid).map(([u, sids]) => {
    const list = Object.values(sids || {}).filter((x) => x && typeof x === "object");
    const name = (list.find((x) => x.name && x.name !== "?") || {}).name;
    return { u, name, busy: list.some((x) => x.busy) };
  }).filter((p) => p.name);
  $("whoList").innerHTML = people.length
    ? people.map((p) => `<button class="who-chip${p.busy ? " busy" : ""}" data-u="${p.u}" data-n="${esc(p.name)}" ${p.busy ? "disabled" : ""}>🐾 ${esc(p.name)}${p.busy ? "<small>게임 중</small>" : ""}</button>`).join("")
    : '<div class="who-empty">아직 다른 친구가 없어요</div>';
  document.querySelectorAll("#whoList .who-chip").forEach((b) => b.onclick = () => { Music.unlock(); sendInvite(b.dataset.u, b.dataset.n ? b.dataset.n.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'") : ""); });
}

// ------------------------------------------------ 아이디를 눌러 대결 신청 → 상대가 수락하면 시작
const INVITE_MS = 30000;
let pendingInvite = null, incoming = null, inviteTimer = null;
async function sendInvite(toUid, toName) {
  if (pendingInvite || mid) return;
  if (inQueue) await cancelQueue();
  pendingInvite = { uid: toUid, name: toName };
  await net.set(`invites/${toUid}/${uid}`, { name: myName, ts: net.now() });
  net.onDisconnectRemove(`invites/${toUid}/${uid}`);
  $("waitText").textContent = `${toName} 님의 대답을 기다리는 중이에요… (30초)`;
  $("waitModal").classList.add("show");
  clearTimeout(inviteTimer);
  inviteTimer = setTimeout(() => { if (pendingInvite) { cancelInvite(); toast("대답이 없어요. 다른 친구에게 신청해 보세요"); } }, INVITE_MS);
}
async function cancelInvite() {
  const p = pendingInvite; pendingInvite = null; clearTimeout(inviteTimer);
  $("waitModal").classList.remove("show");
  if (p) await net.remove(`invites/${p.uid}/${uid}`);
}
$("waitCancelBtn").onclick = () => cancelInvite();
// 내가 보낸 신청에 대한 대답 (거절)
net.on(`inviteReplies/${uid}`, (v) => {
  if (!v) return;
  net.remove(`inviteReplies/${uid}`);
  if (pendingInvite && v.from === pendingInvite.uid) {
    const nm = pendingInvite.name;
    pendingInvite = null; clearTimeout(inviteTimer); $("waitModal").classList.remove("show");
    toast(v.ans === "busy" ? `${nm} 님은 지금 게임 중이에요` : `${nm} 님이 거절했어요`);
  }
});
// 나에게 온 신청
net.on(`invites/${uid}`, (v) => {
  const now = net.now();
  const list = Object.entries(v || {}).filter(([k, x]) => x && now - (x.ts || 0) < INVITE_MS).sort((a, b) => b[1].ts - a[1].ts);
  if (incoming && !list.some(([k]) => k === incoming.from)) { incoming = null; $("inviteModal").classList.remove("show"); }
  if (!list.length || incoming) return;
  const [from, x] = list[0];
  if (mid) { replyInvite(from, "busy"); return; }
  incoming = { from, name: x.name, ts: x.ts };
  $("inviteCat").innerHTML = catAvatar(1, 72, "wow");
  $("inviteTitle").textContent = `${x.name} 님이 대결을 신청했어요!`;
  $("inviteModal").classList.add("show");
});
async function replyInvite(from, ans) {
  await net.remove(`invites/${uid}/${from}`);
  if (ans !== "yes") await net.set(`inviteReplies/${from}`, { from: uid, ans, ts: net.now() });
}
$("inviteNoBtn").onclick = async () => { const i = incoming; incoming = null; $("inviteModal").classList.remove("show"); if (i) await replyInvite(i.from, "no"); };
$("inviteYesBtn").onclick = async () => {
  Music.unlock();
  const i = incoming; incoming = null; $("inviteModal").classList.remove("show");
  if (!i) return;
  if (net.now() - i.ts > INVITE_MS) { toast("신청 시간이 지났어요"); await replyInvite(i.from, "no"); return; }
  if (await net.get(`players/${i.from}/match`)) { toast("상대가 이미 다른 게임을 하고 있어요"); await net.remove(`invites/${uid}/${i.from}`); return; }
  if (pendingInvite) await cancelInvite();
  if (inQueue) { inQueue = false; clearInterval(queueTimer); await net.remove(`queue/${uid}`); }
  await net.remove(`invites/${uid}/${i.from}`);
  await createMatch({ uid: i.from, name: i.name });
};
setInterval(() => { if (incoming && net.now() - incoming.ts > INVITE_MS) { incoming = null; $("inviteModal").classList.remove("show"); } }, 1000);

// ------------------------------------------------ 아이디 만들기
async function claimName(name) {
  const k = keyOf(name);
  const cur = await net.get(`names/${k}`);
  let stale = false;
  if (cur && cur.uid !== uid) stale = !(await net.get(`online/${cur.uid}`)) && net.now() - (cur.ts || 0) > 60000;
  const r = await net.tx(`names/${k}`, (c) => {
    if (c && c.uid !== uid && !(stale && cur && c.uid === cur.uid)) return undefined;
    return { uid, ts: net.now() };
  });
  return r.committed;
}
$("joinBtn").onclick = async () => {
  const name = $("nameInput").value.trim().slice(0, 10);
  if (!name) { $("joinMsg").textContent = "아이디를 입력해 주세요."; return; }
  if (/[\/\[\]#$]/.test(name)) { $("joinMsg").textContent = "/ [ ] # $ 기호는 쓸 수 없어요."; return; }
  $("joinBtn").disabled = true;
  const ok = await claimName(name);
  $("joinBtn").disabled = false;
  if (!ok) { $("joinMsg").textContent = "지금 접속 중인 친구가 쓰는 아이디예요. 다른 아이디를 써 주세요."; return; }
  if (myName && myName !== name) net.remove(`names/${keyOf(myName)}`);
  myName = name; store.setItem("cl_name", name); atLogin = false;
  $("joinMsg").textContent = "";
  await presence();
  goHome();
};
$("nameInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("joinBtn").click(); });
$("renameBtn").onclick = () => { $("nameInput").value = myName; show("join"); };

function goHome() {
  show("home");
  $("homeName").innerHTML = `🐾 ${esc(myName)}`;
}

// ------------------------------------------------ 자동 매칭 (대기열)
const QUEUE_FRESH = 30000;
async function startQueue() {
  inQueue = true;
  show("queue"); $("queueName").innerHTML = `🐾 ${esc(myName)}`;
  let partner = null;
  const r = await net.tx("queue", (q) => {
    q = q || {}; partner = null;
    delete q[uid];
    const now = net.now();
    const others = Object.entries(q).filter(([k, v]) => v && now - (v.ts || 0) < QUEUE_FRESH).sort((a, b) => a[1].ts - b[1].ts);
    for (const [k, v] of Object.entries(q)) if (!v || now - (v.ts || 0) >= QUEUE_FRESH) delete q[k];   // 오래된 대기 정리
    if (others.length) { partner = { uid: others[0][0], name: others[0][1].name }; delete q[partner.uid]; }
    else q[uid] = { name: myName, ts: now };
    return q;
  });
  if (!r.committed) { toast("다시 시도해 주세요"); goHome(); inQueue = false; return; }
  if (partner) { await createMatch(partner); return; }
  net.onDisconnectRemove(`queue/${uid}`);
  clearInterval(queueTimer);
  queueTimer = setInterval(() => { if (inQueue) net.update(`queue/${uid}`, { name: myName, ts: net.now() }); }, 8000);
}
async function cancelQueue() {
  inQueue = false; clearInterval(queueTimer);
  await net.remove(`queue/${uid}`);
  goHome();
}
async function createMatch(p) {
  const id = net.newKey();
  const now = net.now();
  await net.set(`matches/${id}`, {
    players: [p.uid, uid], names: { [p.uid]: p.name, [uid]: myName },
    phase: "rps", rps: { round: 1 }, settings: DEFAULT_SETTINGS, deadline: now + RPS_MS, created: now,
    log: "가위바위보로 게임 설정할 사람을 정해요!",
  });
  await net.set(`players/${p.uid}/match`, id);
  await net.set(`players/${uid}/match`, id);
}
$("quickBtn").onclick = async () => { Music.unlock(); if (pendingInvite) await cancelInvite(); startQueue(); };
$("cancelQueueBtn").onclick = cancelQueue;

// ------------------------------------------------ 경기 연결
net.on(`players/${uid}/match`, (id) => attachMatch(id || null));
function attachMatch(id) {
  if (id === mid) return;
  if (unsubMatch) { unsubMatch(); unsubMatch = null; }
  mid = id; M = null; lastLineCount = -1; lastTurn = -1; lastPhase = ""; drawing = []; resultShownFor = "";
  if (myName && !atLogin) net.update(`online/${uid}/${sid}`, { busy: !!id });
  if (!id) { Music.stop(); if (!inQueue && myName && !atLogin) goHome(); return; }
  if (pendingInvite) { const p = pendingInvite; pendingInvite = null; clearTimeout(inviteTimer); net.remove(`invites/${p.uid}/${uid}`); }
  incoming = null; $("waitModal").classList.remove("show"); $("inviteModal").classList.remove("show");
  inQueue = false; clearInterval(queueTimer); net.remove(`queue/${uid}`);
  net.set(`matches/${id}/online/${uid}/${sid}`, true); net.onDisconnectRemove(`matches/${id}/online/${uid}/${sid}`);
  unsubMatch = net.on(`matches/${id}`, (m) => {
    if (!m) { net.set(`players/${uid}/match`, null); return; }
    M = m; render();
  });
}
// 경기 데이터를 안전하게 바꾸기 (두 사람이 동시에 바꿔도 하나만 적용)
async function mtx(fn) {
  if (!mid) return { committed: false };
  return net.tx(`matches/${mid}`, (m) => {
    if (!m) return m;
    const r = fn(m, net.now());
    if (r === false) return undefined;
    if (r === "DELETE") return null;
    return m;
  });
}
const opp = (m) => m.players.find((p) => p !== uid);
const myColor = () => (M && M.colors ? M.colors[uid] : 0);

// ------------------------------------------------ 규칙 진행 (모두 트랜잭션 안에서)
function resolveRps(m, now) {
  const [a, b] = m.players, ca = m.rps.picks[a], cb = m.rps.picks[b];
  const beats = { rock: "scissors", scissors: "paper", paper: "rock" };
  if (ca === cb) {
    m.rps = { round: (m.rps.round || 1) + 1, last: { [a]: ca, [b]: cb } };
    m.log = "비겼어요! 한 번 더!"; m.deadline = now + RPS_MS; return;
  }
  const w = beats[ca] === cb ? a : b;
  m.chooser = w; m.phase = "settings"; m.settings = { ...DEFAULT_SETTINGS }; m.deadline = now + SETTINGS_MS;
  m.rps.result = { [a]: ca, [b]: cb };
  m.log = `${m.names[w]} 님이 이겼어요! 게임을 설정해요.`;
}
function startGame(m, now) {
  const ch = m.chooser, other = m.players.find((p) => p !== ch);
  const first = m.settings.chooser_first ? ch : other, second = first === ch ? other : ch;
  m.colors = { [first]: 0, [second]: 1 };
  m.lines = []; m.turn = 0; m.preview = null; m.result = null; m.rematch = null; m.phase = "game";
  m.deadline = now + m.settings.turn_sec * 1000;
  m.log = `${m.names[first]} 님(빨강)이 먼저 시작해요.`;
}
function placeLine(m, cells, auto, now) {
  const lines = linesOf(m);
  const mover = m.players.find((p) => m.colors[p] === m.turn);
  lines.push({ cells, owner: m.turn, auto: !!auto });
  m.lines = lines; m.preview = null;
  m.log = auto ? `⏰ ${m.names[mover]} 님 시간 초과! 무작위로 선이 그어졌어요.` : `${m.names[mover]} 님이 선을 그었어요. (이 선의 둘레 ${perimeter(cells)})`;
  const [rows, cols] = dims(m.settings);
  if (!findPath(buildBoard(rows, cols, lines), rows, cols, m.settings.length, false)) {
    m.phase = "over"; m.deadline = 0; m.result = judge(lines, m.settings.mode);
    m.log = "더 이상 선을 그을 자리가 없어요. 게임 끝!";
  } else { m.turn = 1 - m.turn; m.deadline = now + m.settings.turn_sec * 1000; }
}
// 시간이 지나면 (내 화면이든 상대 화면이든) 먼저 알아챈 쪽이 처리
setInterval(() => {
  if (!M || !M.deadline || M.phase === "over") return;
  const isMover = M.phase === "game" && M.colors && M.colors[uid] === M.turn;
  const grace = isMover ? 350 : 900;
  if (net.now() < M.deadline + grace) return;
  mtx((m, now) => {
    if (!m.deadline || now < m.deadline + 250) return false;
    if (m.phase === "rps") {
      m.rps.picks = m.rps.picks || {};
      m.players.forEach((p) => { if (!m.rps.picks[p]) m.rps.picks[p] = ["rock", "paper", "scissors"][Math.floor(Math.random() * 3)]; });
      resolveRps(m, now);
    } else if (m.phase === "settings") startGame(m, now);
    else if (m.phase === "game") {
      const [rows, cols] = dims(m.settings);
      const path = findPath(buildBoard(rows, cols, linesOf(m)), rows, cols, m.settings.length, true);
      if (!path) return false;
      placeLine(m, path, true, now);
    } else return false;
  });
}, 300);

// ------------------------------------------------ 그리기 (공통)
function render() {
  const m = M;
  if (m.phase === "quit") {
    if (quitHandled !== mid) {
      quitHandled = mid;
      if (m.quitter !== uid) { toast(`${m.names[m.quitter] || "상대"} 님이 게임을 그만했어요`); closeModals(); Music.stop(); leaveMatch(); }
    }
    return;
  }
  if (m.phase === "rps") renderRps(m);
  else if (m.phase === "settings") renderSettings(m);
  else renderGame(m);
  if (["rps", "settings", "game"].includes(m.phase)) Music.start(); else Music.stop();
  if (m.phase !== "game") Music.setIntensity(0);
  lastPhase = m.phase;
}

// ---- 가위바위보
function renderRps(m) {
  show("rps"); closeModals();
  const o = opp(m), picks = m.rps.picks || {};
  $("rpsMe").textContent = "나 · " + myName;
  $("rpsOpp").textContent = m.names[o] + (m.online && m.online[o] ? "" : " (연결 중…)");
  $("rpsTitle").textContent = m.rps.round > 1 ? `가위바위보! (${m.rps.round}판째)` : "가위바위보!";
  document.querySelectorAll(".rps").forEach((b) => { b.classList.toggle("picked", picks[uid] === b.dataset.c); b.disabled = !!picks[uid]; });
  $("rpsStatus").textContent = picks[uid] ? (picks[o] ? "결과를 확인하는 중…" : "상대가 고르기를 기다려요…") : (picks[o] ? "상대는 이미 골랐어요! 얼른 골라요" : "");
  const E = { rock: "✊", paper: "🖐️", scissors: "✌️" };
  $("rpsLast").textContent = m.rps.last ? `지난 판: 나 ${E[m.rps.last[uid]]}  vs  ${E[m.rps.last[o]]} 상대 → 비겼어요!` : "";
}
document.querySelectorAll(".rps").forEach((b) => b.onclick = () => {
  const c = b.dataset.c;
  mtx((m, now) => {
    if (m.phase !== "rps") return false;
    m.rps.picks = m.rps.picks || {};
    if (m.rps.picks[uid]) return false;
    m.rps.picks[uid] = c;
    if (m.players.every((p) => m.rps.picks[p])) resolveRps(m, now);
  });
});

// ---- 설정
const GROUPS = [
  { key: "length", title: "연결할 칸의 수", opts: [5, 6, 7, 8] },
  { key: "board", title: "보드 크기 (가로 × 세로)", opts: ["5x5", "10x10", "5x10"] },
  { key: "chooser_first", title: "나의 순서", opts: [true, false] },
  { key: "mode", title: "이기는 방법", opts: ["long", "short"] },
  { key: "turn_sec", title: "한 턴 시간", opts: [15, 20, 25] },
];
function renderSettings(m) {
  show("set"); closeModals();
  const mine = m.chooser === uid, o = opp(m), s = m.settings;
  $("setMe").textContent = "나 · " + myName; $("setOpp").textContent = m.names[o];
  $("setTitle").textContent = mine ? "내가 이겼어요! 게임 설정" : "게임 설정 보기";
  $("setHint").textContent = mine ? "원하는 대로 고르고 시작해요." : `${m.names[o]} 님이 설정하는 중이에요…`;
  $("setGroups").innerHTML = GROUPS.map((g) => {
    const chips = g.opts.map((v) => {
      let label = g.key === "length" ? v + "칸" : g.key === "turn_sec" ? v + "초" : g.key === "board" ? LABEL.board(v) : g.key === "mode" ? LABEL.mode(v) : "";
      let cls = "chip";
      if (g.key === "chooser_first") { const meFirst = mine ? v : !v; label = (mine ? "" : "나 ") + (meFirst ? "선공 (빨강)" : "후공 (파랑)"); cls += meFirst ? " red" : " blue"; }
      return `<button class="${cls}${s[g.key] === v ? " on" : ""}" data-k="${g.key}" data-v='${JSON.stringify(v)}' ${mine ? "" : "disabled"}>${label}</button>`;
    }).join("");
    return `<div class="set-group"><div class="g-title">${g.title}</div><div class="chips">${chips}</div></div>`;
  }).join("");
  $("setBtns").style.display = mine ? "flex" : "none";
  $("setDefaultInfo").style.display = mine ? "block" : "none";
  document.querySelectorAll("#setGroups .chip").forEach((b) => b.onclick = () => net.update(`matches/${mid}/settings`, { [b.dataset.k]: JSON.parse(b.dataset.v) }));
}
$("defaultBtn").onclick = () => mtx((m, now) => { if (m.phase !== "settings" || m.chooser !== uid) return false; m.settings = { ...DEFAULT_SETTINGS }; startGame(m, now); });
$("confirmBtn").onclick = () => mtx((m, now) => { if (m.phase !== "settings" || m.chooser !== uid) return false; startGame(m, now); });

// ---- 게임
function renderGame(m) {
  show("game"); document.body.classList.add("in-game");
  const me = myColor(), op = 1 - me, s = m.settings, lines = linesOf(m), o = opp(m);
  if (lines.length !== lastLineCount || m.turn !== lastTurn || m.phase !== lastPhase) {
    if (lastLineCount >= 0 && lines.length > lastLineCount) Music.place();
    if (lines.length !== lastLineCount || m.turn !== me) drawing = [];
    lastLineCount = lines.length; lastTurn = m.turn;
  }
  $("gRule").innerHTML = `${s.length}칸 연결 · ${LABEL.board(s.board)}<br>${LABEL.mode(s.mode)} · ${s.turn_sec}초`;
  const st = [teamStats(lines, 0), teamStats(lines, 1)];
  card($("oppCard"), $("oppPerim"), m.names[o], op, st[op], false, m.phase === "game" && m.turn === op, !!(m.online && m.online[o]));
  card($("meCard"), $("mePerim"), myName, me, st[me], true, m.phase === "game" && m.turn === me, true);
  winBar(st, s.mode, me);
  $("gLog").textContent = m.phase === "over" ? "" : (m.log || "");
  drawBoard();
  if (m.phase === "over") {
    if (lastPhase === "game") { const w = m.result.winner; Music.jingle(w === null ? null : w === me); }
    if (lastPhase !== "over" || $("resultModal").classList.contains("show")) showResult(m);
  } else $("resultModal").classList.remove("show");
}
function card(el, pel, name, team, st, isMe, turn, online) {
  const T = TEAM[team];
  el.classList.toggle("turn", turn); pel.classList.toggle("turn", turn);
  pel.style.background = pel.style.borderColor = T.main;
  pel.innerHTML = `<div class="k">전체 둘레</div><div class="v">${st.perimeter}</div>`;
  el.innerHTML = `${catAvatar(team, 32, turn ? "wow" : "")}
    <div class="who"><div class="pname">${isMe ? '<b class="me-dot">나</b>' : ""}${esc(name)}</div>
      <span class="ptag" style="background:${T.main}">${team === 0 ? "선공" : "후공"}</span></div>
    <div class="stats">
      <div class="stat"><div class="k">선</div><div class="v">${st.lines}</div></div>
      <div class="stat"><div class="k">칸</div><div class="v">${st.cells}</div></div>
    </div>${online ? "" : '<span class="offline">연결 끊김</span>'}`;
}
function winBar(st, mode, me) {
  const box = $("diffBox"), mine = st[me].perimeter, theirs = st[1 - me].perimeter;
  let txt, lead = null;
  if (M && M.phase === "over") txt = "더 이상 선을 그을 자리가 없어요. 게임 끝!";
  else if (mine === theirs) txt = mine === 0 ? "아직 아무도 선을 긋지 않았어요" : "두 사람의 둘레가 똑같아요";
  else {
    const n = Math.abs(mine - theirs), word = mode === "long" ? "길어요" : "짧아요";
    const winning = mode === "long" ? (mine > theirs ? me : 1 - me) : (mine < theirs ? me : 1 - me);
    lead = winning;
    txt = `${winning === me ? "나의" : "상대의"} 둘레가 ${n}만큼 더 ${word}`;
  }
  box.textContent = txt;
  box.className = "diff-box" + (M && M.phase === "over" ? " over" : lead === null ? "" : lead === me ? " me t" + me : " opp t" + (1 - me));
}

// ---- 보드
function geom() {
  const [rows, cols] = dims(M.settings);
  const W = Math.min($("app").clientWidth - 14, 560);
  const Hmax = Math.max(260, window.innerHeight - 300);
  return { rows, cols, cs: Math.floor(Math.min(W / cols, Hmax / rows)) };
}
function drawBoard() {
  if (!M || !M.settings || !M.colors) return;
  const { rows, cols, cs } = geom();
  const svg = $("board");
  svg.setAttribute("width", cols * cs); svg.setAttribute("height", rows * cs); svg.setAttribute("viewBox", `0 0 ${cols * cs} ${rows * cs}`);
  const me = myColor(), lines = linesOf(M);
  const board = buildBoard(rows, cols, lines);
  const hl = new Set();
  const last = drawing[drawing.length - 1];
  if (M.phase === "game" && M.turn === me && last) DIRS.forEach(([dy, dx]) => { const r = last[0] + dy, c = last[1] + dx; if (r >= 0 && c >= 0 && r < rows && c < cols && board[r][c] === null && !inDrawing(r, c)) hl.add(r + "," + c); });
  const pv = M.preview && M.preview.team !== me ? asArr(M.preview.cells).map((c) => [c[0], c[1]]) : [];
  svg.innerHTML = boardSVG(rows, cols, cs, lines, { hl, drawing, drawingTeam: me, preview: pv, previewTeam: 1 - me });
}
const inDrawing = (r, c) => drawing.some((d) => d[0] === r && d[1] === c);
function cellAt(ev) {
  const rect = $("board").getBoundingClientRect();
  const [rows, cols] = dims(M.settings);
  const c = Math.floor(((ev.clientX - rect.left) / rect.width) * cols), r = Math.floor(((ev.clientY - rect.top) / rect.height) * rows);
  return r < 0 || c < 0 || r >= rows || c >= cols ? null : [r, c];
}
function tryAdd(cell, fromMove) {
  if (!M || M.phase !== "game") return;
  const me = myColor();
  if (M.turn !== me) { if (!fromMove) toast("상대 차례예요. 기다려 주세요!"); return; }
  const [r, c] = cell, [rows, cols] = dims(M.settings), board = buildBoard(rows, cols, linesOf(M));
  const last = drawing[drawing.length - 1], prev = drawing[drawing.length - 2];
  if (last && last[0] === r && last[1] === c) { if (!fromMove) { drawing.pop(); changed(); } return; }
  if (fromMove && prev && prev[0] === r && prev[1] === c) { drawing.pop(); changed(); return; }
  if (board[r][c] !== null) { if (!fromMove) toast("이미 선이 지나간 칸이에요"); return; }
  if (inDrawing(r, c)) { if (!fromMove) { drawing = drawing.slice(0, drawing.findIndex((d) => d[0] === r && d[1] === c) + 1); changed(); } return; }
  if (last && Math.abs(last[0] - r) + Math.abs(last[1] - c) !== 1) {
    if (fromMove) return;
    if (drawing.length === 1) { drawing = [[r, c]]; changed(); return; }
    toast("선의 끝 칸과 상하좌우로 붙은 칸만 이을 수 있어요"); return;
  }
  drawing.push([r, c]); Music.blip(me); changed();
}
function changed() {
  const L = M.settings.length, me = myColor();
  if (drawing.length === L) {
    const cells = drawing.slice(); pointerDown = false;
    mtx((m, now) => {
      if (m.phase !== "game" || m.colors[uid] !== m.turn) return false;
      const [rows, cols] = dims(m.settings);
      if (!validPath(buildBoard(rows, cols, linesOf(m)), rows, cols, m.settings.length, cells)) return false;
      placeLine(m, cells, false, now);
    }).then((r) => { if (!r.committed) { toast("그을 수 없는 선이에요. 다시 그려 주세요"); drawing = []; drawBoard(); } });
  } else net.set(`matches/${mid}/preview`, { team: me, cells: drawing.length ? drawing : null });
  drawBoard();
}
const board = $("board");
board.addEventListener("pointerdown", (e) => { const c = M && cellAt(e); if (!c) return; pointerDown = true; board.setPointerCapture(e.pointerId); tryAdd(c, false); });
board.addEventListener("pointermove", (e) => { if (!pointerDown || !M) return; const c = cellAt(e); if (c) tryAdd(c, true); });
const up = () => { pointerDown = false; };
board.addEventListener("pointerup", up); board.addEventListener("pointercancel", up);
window.addEventListener("resize", () => drawBoard());

// ---- 결과 + 승패 분석
function showResult(m) {
  const me = myColor(), o = opp(m), A = analyze(m, me);
  const p = m.result.p;
  $("resultCat").innerHTML = catAvatar(me, 84, A.draw ? "" : A.iWon ? "wow" : "sad");
  $("resultTitle").textContent = A.draw ? "무승부! 🤝" : A.iWon ? "승리했어요! 🎉" : "아쉽게 졌어요 😿";
  $("resultScore").innerHTML = [0, 1].map((t) => `<div class="rs" style="background:${TEAM[t].main}"><div class="k">${t === me ? "나" : esc(m.names[o])} · ${TEAM[t].name}</div><div class="v">${p[t]}</div></div>`).join("");
  $("resultDesc").textContent = `${LABEL.mode(m.settings.mode)}: 전체 둘레가 더 ${m.settings.mode === "long" ? "긴" : "짧은"} 사람이 이겨요`;
  $("anaHead").textContent = A.headline;
  $("anaWhy").textContent = A.why;
  $("anaTips").innerHTML = A.tips.map((t) => `<li>${esc(t)}</li>`).join("");
  const rm = m.rematch || {}, left = m.left || {};
  $("resultNote").textContent = left[o] ? "상대가 나갔어요. 새 상대를 찾아보세요!" : rm[uid] ? (rm[o] ? "" : "상대의 대답을 기다리는 중…") : rm[o] ? `${m.names[o]} 님이 한 판 더 하자고 해요!` : "";
  $("rematchBtn").disabled = !!rm[uid] || !!left[o];
  $("resultModal").classList.add("show");
}
$("rematchBtn").onclick = () => mtx((m, now) => {
  if (m.phase !== "over") return false;
  m.rematch = { ...(m.rematch || {}), [uid]: true };
  if (m.players.every((p) => m.rematch[p])) {
    m.phase = "rps"; m.rps = { round: 1 }; m.chooser = null; m.lines = null; m.result = null; m.rematch = null; m.colors = null;
    m.settings = { ...DEFAULT_SETTINGS }; m.deadline = now + RPS_MS; m.log = "다시 한 판! 가위바위보로 설정할 사람을 정해요.";
  }
});
async function leaveMatch() {
  const id = mid;
  await net.set(`players/${uid}/match`, null);
  if (id) await net.tx(`matches/${id}`, (m) => {
    if (!m) return m;
    m.left = { ...(m.left || {}), [uid]: true };
    if (m.players.every((p) => m.left[p])) return null;
    return m;
  });
}
$("newOppBtn").onclick = async () => { closeModals(); await leaveMatch(); startQueue(); };
$("homeBtn").onclick = async () => { closeModals(); await leaveMatch(); goHome(); };
// ---- 그만하기 → 아이디(로그인) 화면으로
$("quitBtn").onclick = () => $("quitModal").classList.add("show");
$("quitYesBtn").onclick = async () => {
  closeModals(); Music.stop();
  atLogin = true;
  const id = mid;
  if (id) {
    quitHandled = id;
    await net.tx(`matches/${id}`, (m) => {
      if (!m) return m;
      m.left = { ...(m.left || {}), [uid]: true };
      if (m.phase !== "over") { m.phase = "quit"; m.quitter = uid; m.deadline = 0; m.preview = null; }
      if (m.players.every((p) => m.left[p])) return null;
      return m;
    });
    await net.set(`players/${uid}/match`, null);
  }
  await net.remove(`online/${uid}/${sid}`);
  $("nameInput").value = myName; $("joinMsg").textContent = "";
  show("join");
};
$("viewBoardBtn").onclick = () => $("resultModal").classList.remove("show");
$("gTimer").onclick = () => { if (M && M.phase === "over") showResult(M); };

// ---- 도움말
function openHelp() {
  const s = M && M.settings ? M.settings : DEFAULT_SETTINGS;
  $("helpBody").innerHTML = `
    <h3>🐾 지금 게임 설정</h3><p>${s.length}칸 연결 · 보드 ${LABEL.board(s.board)} · ${LABEL.mode(s.mode)} · 한 턴 ${s.turn_sec}초</p>
    <h3>🐱 선 긋는 방법</h3>
    <ul><li>빈칸을 누르고, 상하좌우로 붙은 칸을 이어서 누르거나 손가락으로 쭉 끌어요.</li>
      <li>${s.length}번째 칸을 이으면 선이 내 색 고양이 블록으로 완성돼요.</li>
      <li>이미 그어진 선은 지나갈 수 없어요. 대각선도 안 돼요.</li>
      <li>마지막 칸을 다시 누르면 한 칸씩 취소돼요.</li>
      <li>시간 안에 못 그으면 컴퓨터가 아무 데나 선을 그어 버려요. ⏰</li></ul>
    <h3>📏 보드 보는 법</h3>
    <ul><li><b>굵은 테두리</b>는 각 팀 땅의 둘레예요. 테두리 길이(칸의 변 개수)를 모두 더한 것이 <b>전체 둘레</b>예요.</li>
      <li>같은 팀 블록끼리 붙으면 그 사이에는 테두리가 없어요. 붙은 곳은 둘레에 들어가지 않아요. (점선은 선과 선의 경계일 뿐이에요)</li>
      <li>둘레 = 4 × 칸 수 − 2 × (내 블록끼리 맞닿은 변의 수)</li>
      <li>위쪽 막대는 빨강·파랑 중 누가 유리한지 보여 줘요.</li></ul>
    <h3>🏆 이기는 방법</h3>
    <p>더 이상 ${s.length}칸 선을 그을 자리가 없으면 끝! <b>둘레 길게</b>는 둘레가 긴 사람, <b>둘레 짧게</b>는 둘레가 짧은 사람이 이겨요.</p>`;
  $("helpModal").classList.add("show");
}
$("helpBtn2").onclick = openHelp;
document.querySelectorAll("[data-close]").forEach((b) => b.onclick = closeModals);

// ---- 친구 부르기 QR
$("inviteBtn").onclick = () => {
  const url = location.origin + location.pathname;
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();
  $("qrBox").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $("qrUrl").textContent = url;
  $("qrModal").classList.add("show");
};

// ---- 시간 · 카운트다운 · 소리
let cdShown = "";
function tick() {
  if (!M) return;
  const rem = Math.max(0, Math.ceil((M.deadline - net.now()) / 1000));
  if (M.phase === "rps") { $("rpsTimer").textContent = rem; $("rpsTimer").classList.toggle("urgent", rem <= 3); }
  if (M.phase === "settings") { $("setTimer").textContent = rem; $("setTimer").classList.toggle("urgent", rem <= 5); }
  if (M.phase === "game" || M.phase === "over") {
    const t = $("gTimer");
    if (M.phase === "over") { $("gTurnLabel").textContent = "게임 끝"; $("gTimeNum").textContent = "🏁"; t.className = "g-timer wait"; countdown(0); }
    else {
      const mine = M.turn === myColor();
      $("gTurnLabel").textContent = mine ? "내 차례" : "상대 차례"; $("gTimeNum").textContent = rem;
      t.className = "g-timer" + (mine ? (rem <= 5 ? " urgent" : "") : " wait");
      countdown(rem);
    }
  } else countdown(0);
}
function countdown(rem) {
  const el = $("countdown");
  if (M && M.phase === "game" && rem >= 1 && rem <= 5) {
    const mine = M.turn === myColor(), key = `${M.turn}-${linesOf(M).length}-${rem}`;
    if (key !== cdShown) {
      el.className = "countdown show" + (mine ? "" : " opp");
      el.style.setProperty("--cd", TEAM[M.turn].dark);
      el.innerHTML = `<span>${rem}</span><small>${mine ? "서둘러요! 시간이 얼마 안 남았어요" : "상대가 고민 중…"}</small>`;
      if (mine) Music.beep(rem);
      cdShown = key;
    }
    Music.setIntensity(rem <= 3 && mine ? 2 : 1);
  } else {
    if (cdShown) { el.className = "countdown"; el.innerHTML = ""; cdShown = ""; }
    if (M && M.phase === "game") Music.setIntensity(0);
  }
}
setInterval(tick, 200);
document.addEventListener("pointerdown", () => Music.unlock(), true);
function setSoundIcons() { $("soundBtn").textContent = $("soundIco2").textContent = Music.muted ? "🔇" : "🔊"; }
setSoundIcons();
$("soundBtn").onclick = $("soundBtn2").onclick = () => { Music.unlock(); Music.toggleMute(); setSoundIcons(); };

// ------------------------------------------------ 시작
$("heroCats").innerHTML = catAvatar(0, 72, "") + catAvatar(1, 72, "wow");
$("homeCat").innerHTML = catAvatar(0, 96, "");
$("queueCat").innerHTML = catAvatar(1, 96, "wow");
$("conn").classList.remove("show");
if (net.onConnection) net.onConnection((ok) => $("conn").classList.toggle("show", !ok));
if (myName) { presence(); if (!mid) goHome(); }
else show("join");
window.__cl = { get M() { return M; }, uid };   // 확인용
