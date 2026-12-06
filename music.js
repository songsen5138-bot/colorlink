// ===================== 배경음악 · 효과음 (Web Audio로 직접 만든 소리, 저작권 걱정 없음) =====================
const Music = (() => {
  let ctx = null, master = null, musicGain = null, sfxGain = null;
  let playing = false, timer = null, step = 0, nextTime = 0;
  let tempo = 118, intensity = 0;              // intensity 0: 보통, 1: 긴장(5초 이하), 2: 아주 긴장
  let muted = localStorage.getItem("ml_mute") === "1";
  let wantPlay = false;

  // A단조 긴장감 진행: Am - F - Dm - E (마지막 E에서 긴장 고조)
  const CHORDS = [
    { root: 45, notes: [57, 60, 64] },   // Am
    { root: 41, notes: [53, 57, 60] },   // F
    { root: 38, notes: [50, 53, 57] },   // Dm
    { root: 40, notes: [52, 56, 59] },   // E (G# 포함)
  ];
  const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.32; musicGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.6; sfxGain.connect(master);
  }

  function tone(freq, t, dur, type, vol, dest, attack = 0.005, filterHz = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filterHz) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = filterHz; f.Q.value = 6; o.connect(f); node = f; }
    node.connect(g); g.connect(dest || musicGain);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t, dur, vol, hp) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(musicGain); s.start(t);
  }
  function kick(t, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.22);
  }

  function schedule(s, t) {
    const sixteenth = 60 / tempo / 4;
    const bar = Math.floor(s / 16) % 4, pos = s % 16;
    const ch = CHORDS[bar];
    // 킥: 박마다 (긴장하면 8분음표마다)
    if (pos % 4 === 0 || (intensity > 0 && pos % 2 === 0)) kick(t, pos % 8 === 0 ? 0.9 : 0.6);
    // 하이햇: 16분음표 째깍째깍
    noise(t, 0.04, pos % 2 ? 0.08 : 0.14, 7000);
    // 베이스: 8분음표로 쿵쿵 (옥타브 왔다 갔다)
    if (pos % 2 === 0) tone(hz(ch.root + (pos % 8 === 6 ? 12 : 0)), t, sixteenth * 1.8, "sawtooth", 0.22, null, 0.005, 420 + intensity * 200);
    // 아르페지오: 긴장되는 반복음
    const n = ch.notes[ARP[pos % 8]] + 12;
    tone(hz(n), t, sixteenth * 0.9, "square", 0.05 + intensity * 0.02, null, 0.003, 2400);
    // 패드: 마디 처음에 길게 깔리는 화음
    if (pos === 0) ch.notes.forEach((m) => tone(hz(m), t, sixteenth * 15, "triangle", 0.05, null, 0.4));
    // 아주 긴장: 높은 경고음
    if (intensity === 2 && pos % 4 === 2) tone(hz(88), t, 0.06, "sine", 0.08);
  }

  function loop() {
    while (nextTime < ctx.currentTime + 0.12) {
      schedule(step, nextTime);
      nextTime += 60 / tempo / 4;
      step++;
    }
  }

  function start() {
    wantPlay = true;
    if (!ctx || playing) return;
    if (ctx.state === "suspended") ctx.resume();
    playing = true; step = 0; nextTime = ctx.currentTime + 0.05;
    timer = setInterval(loop, 25);
  }
  function stop() {
    wantPlay = false;
    if (!playing) return;
    playing = false; clearInterval(timer);
  }
  function setIntensity(level) {
    if (level === intensity) return;
    intensity = level;
    tempo = level === 0 ? 118 : level === 1 ? 140 : 156;
  }
  // 효과음
  function beep(n) {          // 카운트다운 (5→1)
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(n <= 1 ? 1320 : 880, t, n <= 1 ? 0.35 : 0.15, "sine", 0.5, sfxGain, 0.003);
  }
  function blip(team) {       // 칸 하나 이을 때
    if (!ctx) return;
    tone(team === 0 ? 660 : 740, ctx.currentTime, 0.07, "triangle", 0.25, sfxGain);
  }
  function place() {          // 선 완성
    if (!ctx) return;
    const t = ctx.currentTime;
    [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.06, 0.18, "triangle", 0.3, sfxGain));
  }
  function jingle(win) {      // 결과
    if (!ctx) return;
    const t = ctx.currentTime;
    const seq = win === true ? [523, 659, 784, 1047] : win === false ? [440, 415, 392, 330] : [523, 523, 659, 659];
    seq.forEach((f, i) => tone(f, t + i * 0.16, 0.3, "triangle", 0.35, sfxGain));
  }
  function unlock() {
    init();
    if (ctx && ctx.state === "suspended") ctx.resume();
    if (wantPlay && !playing) start();
  }
  function toggleMute() {
    muted = !muted; localStorage.setItem("ml_mute", muted ? "1" : "0");
    if (master) master.gain.value = muted ? 0 : 0.8;
    return muted;
  }
  return { init, start, stop, setIntensity, beep, blip, place, jingle, unlock, toggleMute, get muted() { return muted; } };
})();
