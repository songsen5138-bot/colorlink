// 고양이 블록 그리기 도우미 (SVG 문자열 생성)
const TEAM = [
  { name: "빨강", main: "#F2675A", dark: "#C9473B", light: "#FFC2B8", face: "#FF9D8F", ear: "#FFD4CC" },
  { name: "파랑", main: "#4C9CEF", dark: "#2E72C2", light: "#B9DCFF", face: "#8EC3FF", ear: "#D6EAFF" },
];

// cx, cy 중심 / s = 칸 크기(100 기준 배율)
function catFace(cx, cy, s, t, mood) {
  const k = s / 100;
  const P = (x, y) => `${(cx + x * k).toFixed(1)},${(cy + y * k).toFixed(1)}`;
  const st = (w) => (w * k).toFixed(2);
  const T = TEAM[t];
  const eyes = mood === "sad"
    ? `<path d="M${P(-17, -2)} Q${P(-11, -8)} ${P(-5, -2)}" /><path d="M${P(5, -2)} Q${P(11, -8)} ${P(17, -2)}" />`
    : mood === "wow"
      ? `<circle cx="${cx - 11 * k}" cy="${cy - 3 * k}" r="${4 * k}" fill="${T.dark}" stroke="none"/><circle cx="${cx + 11 * k}" cy="${cy - 3 * k}" r="${4 * k}" fill="${T.dark}" stroke="none"/>`
      : `<path d="M${P(-17, -4)} Q${P(-11, 3)} ${P(-5, -4)}" /><path d="M${P(5, -4)} Q${P(11, 3)} ${P(17, -4)}" />`;
  return `<g class="cat" stroke="${T.dark}" stroke-width="${st(3.2)}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M${P(-30, -6)} L${P(-27, -36)} L${P(-9, -22)} Z" fill="${T.face}"/>
    <path d="M${P(30, -6)} L${P(27, -36)} L${P(9, -22)} Z" fill="${T.face}"/>
    <path d="M${P(-24, -14)} L${P(-23, -28)} L${P(-14, -20)} Z" fill="${T.ear}" stroke="none"/>
    <path d="M${P(24, -14)} L${P(23, -28)} L${P(14, -20)} Z" fill="${T.ear}" stroke="none"/>
    <ellipse cx="${cx}" cy="${cy + 2 * k}" rx="${33 * k}" ry="${26 * k}" fill="${T.face}"/>
    <path d="M${P(-8, -22)} l${st(2)},${st(6)} M${P(0, -24)} l0,${st(7)} M${P(8, -22)} l${st(-2)},${st(6)}" stroke="${T.dark}" stroke-width="${st(2.4)}" opacity=".55"/>
    ${eyes}
    ${mood === "sad" ? `<path d="M${P(-12, 2)} q${st(-4)},${st(8)} 0,${st(10)} q${st(4)},${st(-2)} 0,${st(-10)}" fill="#7EC8FF" stroke="#4A90D9" stroke-width="${st(1.5)}"/>` : ""}
    <ellipse cx="${cx - 20 * k}" cy="${cy + 9 * k}" rx="${5.5 * k}" ry="${3.5 * k}" fill="#FF8FA3" stroke="none" opacity=".75"/>
    <ellipse cx="${cx + 20 * k}" cy="${cy + 9 * k}" rx="${5.5 * k}" ry="${3.5 * k}" fill="#FF8FA3" stroke="none" opacity=".75"/>
    <path d="M${P(-3, 4)} L${P(3, 4)} L${P(0, 7)} Z" fill="${T.dark}" stroke-width="${st(1.5)}"/>
    <path d="M${P(-7, 10)} Q${P(-3.5, 14)} ${P(0, 10)} Q${P(3.5, 14)} ${P(7, 10)}" stroke-width="${st(2.4)}"/>
    <path d="M${P(-31, 4)} L${P(-44, 1)} M${P(-31, 9)} L${P(-44, 10)} M${P(31, 4)} L${P(44, 1)} M${P(31, 9)} L${P(44, 10)}" stroke-width="${st(2)}" opacity=".6"/>
  </g>`;
}

function paw(cx, cy, s, color, op) {
  const k = s / 100;
  return `<g fill="${color}" opacity="${op}">
    <ellipse cx="${cx}" cy="${cy + 7 * k}" rx="${12 * k}" ry="${10 * k}"/>
    <ellipse cx="${cx - 13 * k}" cy="${cy - 5 * k}" rx="${5 * k}" ry="${6.5 * k}"/>
    <ellipse cx="${cx - 4.5 * k}" cy="${cy - 12 * k}" rx="${5 * k}" ry="${6.5 * k}"/>
    <ellipse cx="${cx + 4.5 * k}" cy="${cy - 12 * k}" rx="${5 * k}" ry="${6.5 * k}"/>
    <ellipse cx="${cx + 13 * k}" cy="${cy - 5 * k}" rx="${5 * k}" ry="${6.5 * k}"/>
  </g>`;
}

// 아바타용 독립 SVG
function catAvatar(t, size, mood) {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <rect x="4" y="4" width="92" height="92" rx="26" fill="${TEAM[t].main}"/>
    <rect x="4" y="4" width="92" height="40" rx="22" fill="#fff" opacity=".18"/>
    ${catFace(50, 60, 100, t, mood)}</svg>`;
}

// ---------------------------------------------------------------- 보드 그리기 (각진 사각형 · 빈틈 없음)
// lines: [{cells, owner}], drawing: 내가 그리는 중인 칸, preview: 상대가 그리는 중인 칸
function boardSVG(rows, cols, cs, lines, opt) {
  opt = opt || {};
  const W = cols * cs, H = rows * cs;
  const own = Array.from({ length: rows }, () => Array(cols).fill(-1));     // 칸의 팀
  const lid = Array.from({ length: rows }, () => Array(cols).fill(-1));     // 칸의 선 번호
  lines.forEach((ln, i) => ln.cells.forEach(([r, c]) => { own[r][c] = ln.owner; lid[r][c] = i; }));
  let bg = "", fill = "", deco = "", seps = "", outline = "";
  // 1) 빈칸 바탕 + 격자
  bg += `<rect x="0" y="0" width="${W}" height="${H}" fill="#FFF7E8"/>`;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (own[r][c] < 0) {
      const hl = opt.hl && opt.hl.has(r + "," + c);
      if (hl) bg += `<rect x="${c * cs}" y="${r * cs}" width="${cs}" height="${cs}" fill="#FFE9B8"/>`;
      bg += paw(c * cs + cs / 2, r * cs + cs / 2, cs * 0.5, "#EAD5B0", 0.75);
    }
  }
  for (let r = 1; r < rows; r++) bg += `<line x1="0" y1="${r * cs}" x2="${W}" y2="${r * cs}" stroke="#E6D0A8" stroke-width="1"/>`;
  for (let c = 1; c < cols; c++) bg += `<line x1="${c * cs}" y1="0" x2="${c * cs}" y2="${H}" stroke="#E6D0A8" stroke-width="1"/>`;
  // 2) 블록 칸 채우기 (칸 전체, 빈틈 없음)
  lines.forEach((ln) => {
    const T = TEAM[ln.owner];
    ln.cells.forEach(([r, c], i) => {
      fill += `<rect x="${c * cs}" y="${r * cs}" width="${cs + 0.6}" height="${cs + 0.6}" fill="${T.main}"/>`;
      const cx = c * cs + cs / 2, cy = r * cs + cs / 2, k = cs / 100;
      if (i === 0) deco += catFace(cx, cy + 6 * k, cs * 0.8, ln.owner);
      else if (i === ln.cells.length - 1) deco += paw(cx, cy, cs * 0.7, T.dark, 0.5);
      else deco += `<g stroke="${T.dark}" stroke-width="${5 * k}" stroke-linecap="round" opacity=".25">
          <path d="M${cx - 14 * k},${cy - 18 * k} l0,${16 * k}"/><path d="M${cx},${cy - 22 * k} l0,${20 * k}"/><path d="M${cx + 14 * k},${cy - 18 * k} l0,${16 * k}"/></g>`;
    });
  });
  // 3) 같은 팀의 서로 다른 선 사이 : 가는 점선 (같은 땅이라 둘레에는 안 들어감)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (own[r][c] < 0) continue;
    const T = TEAM[own[r][c]];
    if (c + 1 < cols && own[r][c + 1] === own[r][c] && lid[r][c + 1] !== lid[r][c])
      seps += `<line x1="${(c + 1) * cs}" y1="${r * cs + 3}" x2="${(c + 1) * cs}" y2="${(r + 1) * cs - 3}" stroke="${T.dark}" stroke-width="${Math.max(1, cs * 0.025)}" stroke-dasharray="${cs * 0.08} ${cs * 0.08}" opacity=".55"/>`;
    if (r + 1 < rows && own[r + 1][c] === own[r][c] && lid[r + 1][c] !== lid[r][c])
      seps += `<line x1="${c * cs + 3}" y1="${(r + 1) * cs}" x2="${(c + 1) * cs - 3}" y2="${(r + 1) * cs}" stroke="${T.dark}" stroke-width="${Math.max(1, cs * 0.025)}" stroke-dasharray="${cs * 0.08} ${cs * 0.08}" opacity=".55"/>`;
  }
  // 4) 팀 영역의 둘레 : 굵은 테두리 (칸 안쪽으로 그려서 두 팀 테두리가 겹치지 않음)
  const w = Math.max(2, cs * 0.075), h = w / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = own[r][c]; if (t < 0) continue;
    const col = TEAM[t].dark, x = c * cs, y = r * cs;
    const same = (rr, cc) => rr >= 0 && cc >= 0 && rr < rows && cc < cols && own[rr][cc] === t;
    const ln = (x1, y1, x2, y2) => { outline += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}"/>`; };
    if (!same(r - 1, c)) ln(x, y + h, x + cs, y + h);
    if (!same(r + 1, c)) ln(x, y + cs - h, x + cs, y + cs - h);
    if (!same(r, c - 1)) ln(x + h, y, x + h, y + cs);
    if (!same(r, c + 1)) ln(x + cs - h, y, x + cs - h, y + cs);
  }
  // 5) 그리는 중인 칸 (나 / 상대)
  const pend = (cells, team, faint) => {
    if (!cells || !cells.length) return "";
    const T = TEAM[team]; let s = `<g opacity="${faint ? 0.6 : 1}">`;
    cells.forEach(([r, c], i) => {
      s += `<rect x="${c * cs}" y="${r * cs}" width="${cs + 0.6}" height="${cs + 0.6}" fill="${T.light}"/>`;
      s += `<text x="${c * cs + cs / 2}" y="${r * cs + cs * 0.66}" text-anchor="middle" font-size="${cs * 0.42}" fill="${T.dark}" font-family="Jua, sans-serif">${i + 1}</text>`;
    });
    // 그리는 중인 칸 묶음의 바깥 테두리 (점선)
    const set = new Set(cells.map(([r, c]) => r + "," + c));
    cells.forEach(([r, c]) => {
      const x = c * cs, y = r * cs, st = `stroke="${T.dark}" stroke-width="${Math.max(2, cs * 0.05)}" stroke-dasharray="${cs * 0.12} ${cs * 0.08}"`;
      if (!set.has((r - 1) + "," + c)) s += `<line x1="${x}" y1="${y + 1}" x2="${x + cs}" y2="${y + 1}" ${st}/>`;
      if (!set.has((r + 1) + "," + c)) s += `<line x1="${x}" y1="${y + cs - 1}" x2="${x + cs}" y2="${y + cs - 1}" ${st}/>`;
      if (!set.has(r + "," + (c - 1))) s += `<line x1="${x + 1}" y1="${y}" x2="${x + 1}" y2="${y + cs}" ${st}/>`;
      if (!set.has(r + "," + (c + 1))) s += `<line x1="${x + cs - 1}" y1="${y}" x2="${x + cs - 1}" y2="${y + cs}" ${st}/>`;
    });
    return s + "</g>";
  };
  const pending = pend(opt.preview, opt.previewTeam, true) + pend(opt.drawing, opt.drawingTeam, false);
  return `${bg}${fill}${seps}${deco}<g stroke-linecap="square" stroke-width="${w}">${outline}</g>${pending}`;
}
