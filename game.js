// ===================== 게임 규칙 계산 · 승패 분석 (화면과 상관없는 순수 계산) =====================
const DEFAULT_SETTINGS = { length: 6, board: "10x10", chooser_first: true, mode: "long", turn_sec: 20 };
const BOARD_SIZE = { "5x5": [5, 5], "10x10": [10, 10], "5x10": [10, 5] };   // [세로 줄 수, 가로 칸 수] — 5x10은 가로 5 · 세로 10
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const RPS_MS = 30000, SETTINGS_MS = 100000;

const asArr = (v) => (Array.isArray(v) ? v : v ? Object.values(v) : []);   // Firebase는 배열을 객체로 돌려줄 수 있음
function linesOf(m) { return asArr(m.lines).map((l) => ({ cells: asArr(l.cells).map((c) => [c[0], c[1]]), owner: l.owner, auto: !!l.auto })); }
function dims(settings) { return BOARD_SIZE[settings.board] || [10, 10]; }

function buildBoard(rows, cols, lines) {
  const b = Array.from({ length: rows }, () => Array(cols).fill(null));
  lines.forEach((ln, i) => ln.cells.forEach(([r, c]) => { if (b[r]) b[r][c] = i; }));
  return b;
}

// 둘레 = 4 × 칸 수 − 2 × 맞닿은 변
function sharedEdges(cells) {
  const s = new Set(cells.map(([r, c]) => r + "," + c));
  let n = 0;
  cells.forEach(([r, c]) => { if (s.has(r + "," + (c + 1))) n++; if (s.has((r + 1) + "," + c)) n++; });
  return n;
}
function perimeter(cells) { return 4 * cells.length - 2 * sharedEdges(cells); }

function teamStats(lines, team) {
  const mine = lines.filter((l) => l.owner === team);
  const cells = mine.flatMap((l) => l.cells);
  return { lines: mine.length, cells: cells.length, perimeter: perimeter(cells), shared: sharedEdges(cells) };
}

function validPath(board, rows, cols, L, cells) {
  if (!cells || cells.length !== L) return false;
  const seen = new Set();
  for (let i = 0; i < cells.length; i++) {
    const [r, c] = cells[i];
    if (r < 0 || c < 0 || r >= rows || c >= cols || board[r][c] !== null || seen.has(r + "," + c)) return false;
    if (i > 0) { const [pr, pc] = cells[i - 1]; if (Math.abs(pr - r) + Math.abs(pc - c) !== 1) return false; }
    seen.add(r + "," + c);
  }
  return true;
}

// 그을 수 있는 L칸 경로 하나 찾기 (없으면 null). random=true면 무작위 순서로 찾음
function findPath(board, rows, cols, L, random) {
  const starts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (board[r][c] === null) starts.push([r, c]);
  if (random) shuffle(starts);
  for (const st of starts) {
    const stack = [[st]];
    while (stack.length) {
      const path = stack.pop();
      if (path.length === L) return path;
      const [y, x] = path[path.length - 1];
      const ds = random ? shuffle(DIRS.slice()) : DIRS;
      for (const [dy, dx] of ds) {
        const ny = y + dy, nx = x + dx;
        if (ny >= 0 && nx >= 0 && ny < rows && nx < cols && board[ny][nx] === null && !path.some((p) => p[0] === ny && p[1] === nx)) stack.push(path.concat([[ny, nx]]));
      }
    }
  }
  return null;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function judge(lines, mode) {
  const p0 = teamStats(lines, 0).perimeter, p1 = teamStats(lines, 1).perimeter;
  let winner = null;
  if (p0 !== p1) winner = mode === "long" ? (p0 > p1 ? 0 : 1) : (p0 < p1 ? 0 : 1);
  return { winner, p: [p0, p1] };
}

// L칸 선 하나가 가질 수 있는 가장 긴 둘레 / 가장 짧은 둘레
const maxLinePerim = (L) => 2 * L + 2;
const minLinePerim = (L) => 2 * Math.ceil(2 * Math.sqrt(L));

// ===================== 승패 분석 =====================
// m: 경기 데이터, me: 내 색(0 빨강 선공 / 1 파랑 후공)
function analyze(m, me) {
  const s = m.settings, L = s.length, mode = s.mode, long = mode === "long";
  const lines = linesOf(m), op = 1 - me;
  const A = teamStats(lines, me), B = teamStats(lines, op);
  const res = judge(lines, mode);
  const iWon = res.winner === me, draw = res.winner === null;
  const autoMe = lines.filter((l) => l.owner === me && l.auto).length;
  const total = lines.length;
  const [rows, cols] = dims(s);
  const myLinePer = lines.filter((l) => l.owner === me).map((l) => perimeter(l.cells));
  const avgLine = myLinePer.length ? myLinePer.reduce((a, b) => a + b, 0) / myLinePer.length : 0;
  const straight = myLinePer.filter((p) => p === maxLinePerim(L)).length;
  const compact = myLinePer.filter((p) => p === minLinePerim(L)).length;

  // 둘레 = 선 개수 × (2L+2) − 2 × (더 맞닿은 변)   ※ 더 맞닿은 변 = 선이 꺾이거나 내 다른 선과 붙어서 생긴 맞닿은 변
  const extraA = A.shared - A.lines * (L - 1), extraB = B.shared - B.lines * (L - 1);
  const dLines = A.lines - B.lines, dShared = extraA - extraB;
  const effLines = (2 * L + 2) * dLines, effShape = -2 * dShared;     // 내 둘레 − 상대 둘레에 대한 기여
  const good = (v) => (long ? v > 0 : v < 0);                    // 나에게 유리한 방향인가

  const reasons = [];
  reasons.push({
    title: "둘레 차이 계산",
    text: `내 둘레 ${A.perimeter} − 상대 둘레 ${B.perimeter} = ${A.perimeter - B.perimeter}. 이 차이는 ① 선 개수 차이 때문에 ${fmt(effLines)}, ② 블록 모양(꺾이거나 붙은 곳) 차이 때문에 ${fmt(effShape)}만큼 생겼어요.`,
  });
  if (dLines !== 0) {
    reasons.push({
      title: good(effLines) ? (dLines > 0 ? "👍 선을 더 많이 그은 게 도움이 됐어요" : "👍 선을 덜 그은 게 도움이 됐어요")
        : (dLines > 0 ? "⚠️ 선을 더 많이 그은 게 불리했어요" : "⚠️ 선 개수가 모자랐어요"),
      text: `판에 선이 모두 ${total}개(${total % 2 ? "홀수" : "짝수"}) 그어져 ${dLines > 0 ? "내가" : "상대가"} ${Math.abs(dLines)}개 더 그었어요. ${L}칸 선 하나를 일자로 그으면 둘레가 ${maxLinePerim(L)}까지 늘어나요. ${long ? "둘레 길게에서는 선을 더 많이 긋는 쪽이 유리해요." : "둘레 짧게에서는 선을 더 많이 긋는 쪽이 불리해요."}`,
    });
  } else {
    reasons.push({ title: "선 개수는 같았어요", text: `두 사람 모두 선을 ${A.lines}개씩 그었어요. 그래서 승부는 블록 모양(맞닿은 변)에서 갈렸어요.` });
  }
  reasons.push({
    title: good(effShape) ? "👍 블록 모양이 좋았어요" : (dShared === 0 ? "블록 모양은 비슷했어요" : "⚠️ 블록 모양이 아쉬웠어요"),
    text: `선을 꺾거나 내 다른 블록에 붙여서 '더 맞닿은 변'이 나는 ${extraA}개(둘레 ${2 * extraA} 줄어듦), 상대는 ${extraB}개(둘레 ${2 * extraB} 줄어듦)예요. ` +
      (long ? "둘레 길게에서는 더 맞닿은 변이 적을수록(일자로, 떨어뜨려서) 좋아요." : "둘레 짧게에서는 더 맞닿은 변이 많을수록(뭉쳐서, 붙여서) 좋아요.") +
      ` 내 선 한 개의 평균 둘레는 ${avgLine.toFixed(1)} (가장 길면 ${maxLinePerim(L)}, 가장 짧으면 ${minLinePerim(L)}).`,
  });
  if (autoMe > 0) reasons.push({ title: "⏰ 시간 초과가 있었어요", text: `시간 안에 못 그어서 컴퓨터가 대신 그은 선이 ${autoMe}개 있어요. 무작위 선은 내 작전과 다르게 그어질 수 있어요.` });

  // ---- 다음에 이기려면 : 게임 설정 바꾸기 (가위바위보에서 이기면 고를 수 있어요)
  const set = [];
  const parityHurt = dLines !== 0 && !good(effLines);
  if (parityHurt || (!iWon && !draw)) {
    const want = long ? "선공(빨강)" : "후공(파랑)";
    const amFirst = me === 0;
    if ((long && !amFirst) || (!long && amFirst)) set.push(`게임 순서를 바꿔 보세요 → ${want}. ${long ? "둘레 길게는 선을 하나 더 긋기 쉬운 선공이 유리해요." : "둘레 짧게는 선을 하나 덜 긋기 쉬운 후공이 유리해요."}`);
  }
  if (parityHurt) {
    const alt = [5, 6, 7, 8].filter((x) => x !== L).map((x) => x + "칸").join(", ");
    set.push(`연결하는 블록의 수를 바꿔 보세요 (지금 ${L}칸 → ${alt}). 칸 수가 바뀌면 판에 들어가는 선의 개수가 달라져서, 마지막 선을 누가 긋는지가 바뀌어요.`);
  }
  if (L >= 7) set.push(`연결하는 블록의 수를 줄여 보세요 (${L}칸 → 5~6칸). 선이 짧을수록 그을 수 있는 선이 많아지고, 모양을 내 뜻대로 만들기 쉬워요.`);
  if (s.board === "5x5") set.push("보드를 10×10으로 키워 보세요. 판이 작으면 선이 몇 개 안 들어가서 운이 크게 작용해요.");
  if (autoMe > 0 || s.turn_sec === 15) set.push(`한 턴 시간을 늘려 보세요 (${s.turn_sec}초 → 25초). 생각할 시간이 길면 원하는 모양으로 그을 수 있어요.`);
  if (long && compact > straight && myLinePer.length) set.push("이기는 방법을 '둘레 짧게'로 바꿔 보세요. 블록을 뭉쳐 그리는 내 습관에는 둘레 짧게가 더 잘 맞아요.");
  if (!long && straight > compact && myLinePer.length) set.push("이기는 방법을 '둘레 길게'로 바꿔 보세요. 블록을 일자로 길게 그리는 내 습관에는 둘레 길게가 더 잘 맞아요.");
  if (!set.length) set.push(iWon ? "지금 설정이 나에게 잘 맞아요. 다음에 가위바위보에서 이기면 같은 설정으로 해 보세요!" : "설정보다는 그리는 방법을 바꿔 보는 게 좋아요. 아래 작전을 참고하세요.");

  // ---- 다음에 이기려면 : 그리는 작전
  const play = [];
  if (long) {
    play.push(`블록을 길게 연결해 보세요. ${L}칸을 꺾지 않고 일자로 이으면 둘레가 ${maxLinePerim(L)}으로 가장 길어요.`);
    play.push("내 블록끼리 떨어뜨려 그어 보세요. 내 블록끼리 붙으면 맞닿은 변 하나마다 둘레가 2씩 줄어요.");
    play.push("상대가 길게 그을 넓은 빈 공간을 먼저 잘라 놓아 보세요.");
  } else {
    play.push(`블록을 네모나게 접어 그려 보세요. ${L}칸을 뭉치면 둘레가 ${minLinePerim(L)}까지 짧아져요.`);
    play.push("내 블록 바로 옆에 붙여 그어 보세요. 맞닿은 변이 많을수록 둘레가 줄어요. 잘 붙이면 선을 그었는데도 둘레가 줄어들어요!");
    play.push("상대 블록 옆의 빈자리를 먼저 차지해서 상대가 붙여 그리지 못하게 막아 보세요.");
  }

  const headline = draw ? "무승부! 두 사람의 둘레가 똑같아요"
    : iWon ? (good(effShape) && Math.abs(effShape) >= Math.abs(effLines) ? "블록 모양으로 이겼어요!" : "선 개수에서 앞서서 이겼어요!")
      : (Math.abs(effLines) > Math.abs(effShape) ? "선 개수에서 밀렸어요" : "블록 모양에서 밀렸어요");
  // ---- 짧은 요약 : 원인 한 줄 + 제안 2~3개
  const why = dLines === 0 && dShared === 0 ? "선 개수도, 블록 모양도 똑같았어요."
    : `둘레 차이 ${fmt(A.perimeter - B.perimeter)} = 선 개수 ${fmt(effLines)} + 블록 모양 ${fmt(effShape)}`;
  const tips = [];
  if (!iWon) {
    if (parityHurt) tips.push(long ? "다음엔 선공(빨강)을 골라 보세요" : "다음엔 후공(파랑)을 골라 보세요");
    if (parityHurt) tips.push(`연결하는 칸 수를 바꿔 보세요 (지금 ${L}칸)`);
    if (!good(effShape) && dShared !== 0) tips.push(long ? "블록을 일자로 길게, 서로 떨어뜨려 그어 보세요" : "블록을 네모나게 접고, 내 블록에 붙여 그어 보세요");
    if (autoMe > 0) tips.push("한 턴 시간을 늘려 보세요 (25초)");
    if (long && compact > straight && myLinePer.length) tips.push("이기는 방법을 '둘레 짧게'로 바꿔 보세요");
    if (!long && straight > compact && myLinePer.length) tips.push("이기는 방법을 '둘레 길게'로 바꿔 보세요");
  } else {
    tips.push(good(effShape) && dShared !== 0 ? (long ? "일자로 길게 그린 작전이 잘 통했어요" : "뭉쳐서 붙인 작전이 잘 통했어요") : "마지막 선을 유리하게 가져갔어요");
    tips.push("가위바위보에서 이기면 같은 설정으로 다시 해 보세요");
  }
  if (tips.length < 2) tips.push(long ? "상대가 길게 그을 넓은 빈 공간을 먼저 잘라 보세요" : "상대 블록 옆 빈자리를 먼저 막아 보세요");
  return { iWon, draw, headline, A, B, reasons, set, play, L, mode, total, why, tips: tips.slice(0, 3) };
}
function fmt(v) { return (v > 0 ? "+" : "") + v; }

if (typeof module !== "undefined") module.exports = { perimeter, sharedEdges, teamStats, validPath, findPath, judge, analyze, buildBoard, linesOf, dims, DEFAULT_SETTINGS, minLinePerim, maxLinePerim };
