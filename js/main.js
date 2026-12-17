/* ================= HELPERS ================= */
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms * CONFIG.timeScale));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fill = s => s.replace(/\{name\}/g, CONFIG.name).replace(/\{date\}/g, CONFIG.date);

// Media: change the files in /assets, or set CONFIG paths/URLs
const SRC = {
  cat:    CONFIG.cat        || "assets/cat.webp",
  laugh:  CONFIG.laugh      || "assets/laugh.mp3",
  scream: CONFIG.scareAudio || "assets/scream.mp3",
  video:  CONFIG.scareVideo || "assets/scare.mp4",
  poster: CONFIG.scareImage || "assets/poster.jpg",
  dino:   "assets/dino.png",
  flower: CONFIG.flowerImg  || "assets/flower.png"      // falling sakura (save your flower image here)
};

/* ================= STATE MACHINE (forward only) ================= */
const ORDER = ["START", "COUNTDOWN", "BIRTHDAY", "CRASH", "SCARE", "QUOTES", "SCROLL", "STOP", "OUTRO"];
let state = -1;
const HANDLERS = {};
function go(name) {
  const i = ORDER.indexOf(name);
  if (i !== state + 1) return;          // no skip, no replay
  state = i;
  HANDLERS[name]();
}
const inState = n => state === ORDER.indexOf(n);

/* ================= AUDIO (WebAudio, unlocked on first click) ================= */
let screamBuf, screamEl, laughEl, AC, master, musicBus, laughBuf, musicBuf, musicNodes = [], laughNode;

function audioInit() {                  // call synchronously inside click handler
  AC = new (window.AudioContext || window.webkitAudioContext)();
  const comp = AC.createDynamicsCompressor();
  master = AC.createGain(); master.connect(comp); comp.connect(AC.destination);
  musicBus = AC.createGain(); musicBus.gain.value = .8; musicBus.connect(master);
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}   // iOS: play even if the silent switch is on
  AC.resume();
  const s = AC.createBufferSource(); s.buffer = AC.createBuffer(1, 1, 22050); s.connect(AC.destination); s.start(0);
  // unlock video element (iOS/Safari autoplay policy)
  const sv = $("sv"); sv.muted = true; sv.src = SRC.video; sv.load();   // start downloading the scare video now, not when it is needed
  const p = sv.play();
  if (p && p.then) p.then(() => { sv.pause(); sv.currentTime = 0; }).catch(() => {});
  // decode media in background
  const dec = async url => {
    let ab;
    if (url.startsWith("data:")) {                 // decode base64 directly (no fetch)
      const bin = atob(url.split(",")[1]), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      ab = u8.buffer;
    } else ab = await (await fetch(url)).arrayBuffer();
    return new Promise((res, rej) => AC.decodeAudioData(ab, res, rej));
  };
  if (SRC.laugh) dec(SRC.laugh).then(b => laughBuf = b).catch(() => {});
  if (SRC.scream) dec(SRC.scream).then(b => screamBuf = b).catch(() => {});
  if (CONFIG.music) dec(CONFIG.music).then(b => musicBuf = b).catch(() => {});
  ["pointerdown", "touchstart", "keydown"].forEach(e => addEventListener(e, () => AC.state !== "running" && AC.resume(), { passive: true }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && AC.state !== "running") AC.resume(); });   // after switching tabs/apps
  AC.onstatechange = () => { if (AC.state === "interrupted") AC.resume(); };                                         // iOS call/Siri interruption
}

// synthesized Happy Birthday (fallback when no music file)
const MELODY = [
  [392, .75], [392, .25], [440, 1], [392, 1], [523.25, 1], [493.88, 2],
  [392, .75], [392, .25], [440, 1], [392, 1], [587.33, 1], [523.25, 2],
  [392, .75], [392, .25], [783.99, 1], [659.25, 1], [523.25, 1], [493.88, 1], [440, 1],
  [698.46, .75], [698.46, .25], [659.25, 1], [523.25, 1], [587.33, 1], [523.25, 2]
];
function note(f, t, d) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = "triangle"; o.frequency.value = f;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.4, t + .02);
  g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + d + .05); musicNodes.push(o);
}
function playMusic() {
  musicBus.gain.value = .8;
  if (musicBuf) {
    const s = AC.createBufferSource(); s.buffer = musicBuf; s.loop = true; s.connect(musicBus); s.start(); musicNodes.push(s); return;
  }
  const beat = .5; let t = AC.currentTime + .05;
  for (let r = 0; r < 3; r++) for (const [f, b] of MELODY) { note(f, t, b * beat * .95); t += b * beat; }
}
function stopMusic() {                  // hard cut
  if (!musicBus) return;
  musicBus.gain.cancelScheduledValues(0); musicBus.gain.value = 0;
  musicNodes.forEach(n => { try { n.stop(); } catch (e) {} }); musicNodes = [];
}
function scream() {
  if (screamBuf) { const s = AC.createBufferSource(); s.buffer = screamBuf; s.connect(master); s.start(); return; }
  try { screamEl = screamEl || new Audio(SRC.scream); screamEl.currentTime = 0; const p = screamEl.play(); if (p && p.then) p.then(() => {}, () => {}); } catch (e) {}
}
function bang() {
  const t = AC.currentTime, len = .8;
  const nb = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
  const n = AC.createBufferSource(), ng = AC.createGain(); n.buffer = nb; ng.gain.value = 1.6;
  n.connect(ng); ng.connect(master); n.start(t);
  const o = AC.createOscillator(), og = AC.createGain();
  o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(30, t + .5);
  og.gain.setValueAtTime(1.8, t); og.gain.exponentialRampToValueAtTime(.001, t + .7);
  o.connect(og); og.connect(master); o.start(t); o.stop(t + .8);
}
/* cat <-> laugh sync: cat bounces with the loudness of the laugh */
let laughAn, laughData, laughReal = false, laughStartMs = 0, laughEndMs = 0, laughAmp = 0;
function catSync() {
  const now = performance.now(), on = now <= laughEndMs;
  if (!on && laughAmp < .01) return;
  if (on) {
    let a;
    if (laughReal && laughAn) {
      laughAn.getByteTimeDomainData(laughData); let sum = 0;
      for (let i = 0; i < laughData.length; i++) { const v = (laughData[i] - 128) / 128; sum += v * v; }
      a = Math.min(1, Math.sqrt(sum / laughData.length) * 4.5);
    } else a = Math.abs(Math.sin((now - laughStartMs) / 1000 * Math.PI * 7));     // "ha-ha-ha" beat when the real sound can't be measured
    laughAmp += (a - laughAmp) * .5;
  } else laughAmp *= .8;
  const cat = document.querySelector("#cats .cat"); if (!cat) return;
  cat.style.scale = 1 + laughAmp * .28; cat.style.translate = "0 " + (-laughAmp * 16) + "px"; cat.style.rotate = (Math.sin(now / 45) * laughAmp * 8) + "deg";
}
function laugh() {
  try { laughNode && laughNode.stop(); laughEl && laughEl.pause(); } catch (e) {}
  laughStartMs = performance.now(); laughEndMs = laughStartMs + 3800; laughReal = false;
  if (laughBuf) {
    const s = AC.createBufferSource(); s.buffer = laughBuf; s.connect(master);
    if (!laughAn) { laughAn = AC.createAnalyser(); laughAn.fftSize = 512; laughData = new Uint8Array(512); }
    s.connect(laughAn); laughReal = true; laughEndMs = laughStartMs + laughBuf.duration * 1000;
    s.start(); laughNode = s; return;
  }
  if (SRC.laugh) {                                       // fallback 1: plain <audio>
    try { laughEl = laughEl || new Audio(SRC.laugh); laughEl.currentTime = 0; const p = laughEl.play(); if (p && p.then) p.then(() => {}, () => {}); return; } catch (e) {}
  }
  const t = AC.currentTime;                              // fallback 2: synthesized "ha ha ha"
  for (let i = 0; i < 6; i++) {
    const o = AC.createOscillator(), g = AC.createGain(), s = t + i * .13;
    o.type = "square"; o.frequency.setValueAtTime(420 - i * 20, s);
    g.gain.setValueAtTime(.3, s); g.gain.exponentialRampToValueAtTime(.001, s + .1);
    o.connect(g); g.connect(master); o.start(s); o.stop(s + .12);
  }
}

/* ================= FX: matrix rain + particle text ================= */
const fxCanvas = $("fx"), ctx = fxCanvas.getContext("2d", { willReadFrequently: true });
let width = 0, height = 0, fxActive = false;
function fxResize() {
  width = fxCanvas.width = innerWidth; height = fxCanvas.height = innerHeight;
  initMatrix(); initStars();
}
addEventListener("resize", () => { if (fxActive) fxResize(); });

/* Matrix digital rain */
const chars = "HAPPYBIRTHDAY♥★0123456789", fontSize = 16;
let drops = [];
function initMatrix() {
  drops = [];
  for (let i = 0; i < Math.floor(width / fontSize); i++) drops[i] = Math.random() * -50;
}
function drawMatrix() {
  ctx.fillStyle = "rgba(0,0,0,0.09)"; ctx.fillRect(0, 0, width, height);
  ctx.font = fontSize + "px monospace";
  ctx.save(); ctx.globalAlpha = .55;
  for (let i = 0; i < drops.length; i++) {
    const ch = chars[Math.floor(Math.random() * chars.length)], x = i * fontSize, y = Math.floor(drops[i]) * fontSize;
    ctx.fillStyle = "#fff"; ctx.fillText(ch, x, y);
    ctx.fillStyle = "#ff2a85"; ctx.fillText(ch, x, y - fontSize);
    if (y > height && Math.random() > 0.98) drops[i] = 0;
    drops[i] += 0.28;
  }
  ctx.restore();
}

/* Starfield */
const stars = [];
function initStars() {
  stars.length = 0;
  for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * width, y: Math.random() * height, r: Math.random() * 1.3 + .3, ph: Math.random() * 6.28, sp: Math.random() * .02 + .01 });
}
function drawStars() {
  for (const s of stars) {
    s.ph += s.sp;
    ctx.save(); ctx.globalAlpha = (Math.sin(s.ph) + 1) / 2 * .6 + .1; ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill(); ctx.restore();
  }
}

/* Text particles */
const sampleCanvas = document.createElement("canvas"), sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
const textParticles = [];
let burstMode = false;
const PART_COLORS = ["#ff66b2", "#ff007f", "#ff1493", "#ff69b4", "#ffb6c1"];

class TextParticle {
  constructor(x, y) {
    this.x = x; this.y = y; this.targetX = x; this.targetY = y;
    this.radius = Math.random() * 1.5 + .8; this.ease = .06 + Math.random() * .05;
    this.alpha = 1; this.vx = 0; this.vy = 0;
    this.color = PART_COLORS[Math.floor(Math.random() * PART_COLORS.length)];
  }
  update() {
    if (burstMode) { this.vy += .06; this.x += this.vx; this.y += this.vy; this.alpha -= .012; }
    else { this.x += (this.targetX - this.x) * this.ease; this.y += (this.targetY - this.y) * this.ease; this.alpha = Math.min(1, this.alpha + .05); }
  }
  draw() {
    if (this.alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = Math.max(0, this.alpha); ctx.fillStyle = this.color;
    ctx.shadowColor = this.color; ctx.shadowBlur = burstMode ? 5 : 0;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, 6.2832); ctx.fill(); ctx.restore();
  }
}
function applyPoints(points) {
  while (textParticles.length < points.length) textParticles.push(new TextParticle(width / 2, height / 2));
  if (textParticles.length > points.length) textParticles.splice(points.length);
  for (let i = 0; i < points.length; i++) { textParticles[i].targetX = points[i].x; textParticles[i].targetY = points[i].y; }
}
function buildTextParticles(word) {
  sampleCanvas.width = width; sampleCanvas.height = height;
  sampleCtx.clearRect(0, 0, width, height);
  sampleCtx.font = "900 100px Arial";
  const px = Math.min(width * .86 / sampleCtx.measureText(word).width * 100, Math.min(170, height * .32));
  sampleCtx.font = `900 ${px}px Arial`; sampleCtx.textAlign = "center"; sampleCtx.textBaseline = "middle";
  sampleCtx.fillStyle = "#fff"; sampleCtx.fillText(word, width / 2, height / 2);
  const data = sampleCtx.getImageData(0, 0, width, height).data, pts = [], step = width < 500 ? 3 : 4;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step)
    if (data[(y * width + x) * 4 + 3] > 128) pts.push({ x: x + (Math.random() - .5) * 2.5, y: y + (Math.random() - .5) * 2.5 });
  pts.sort(() => Math.random() - .5);
  applyPoints(pts);
}
function buildHeartParticles() {
  const pts = [], sc = Math.min(width, height) * .022, cx = width / 2, cy = height / 2 + sc * 2;
  for (let t = 0; t < 6.2832; t += .02) {
    const hx = 16 * Math.pow(Math.sin(t), 3), hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push({ x: cx + hx * sc, y: cy + hy * sc });
    for (let f = .2; f < 1; f += .2) pts.push({ x: cx + hx * sc * f + (Math.random() - .5) * 4, y: cy + hy * sc * f + (Math.random() - .5) * 4 });
  }
  pts.sort(() => Math.random() - .5);
  applyPoints(pts);
}
function launchBurst() {
  burstMode = true;
  const cx = width / 2, cy = height / 2;
  for (const p of textParticles) {
    const a = Math.atan2(p.y - cy, p.x - cx) || Math.random() * 6.2832, sp = 3 + Math.random() * 6;
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 3; p.alpha = 1;
  }
}

/* Sparks (mouse / touch trail) */
const sparks = [];
class Spark {
  constructor(x, y) {
    this.x = x; this.y = y; this.vx = (Math.random() - .5) * 1.5; this.vy = (Math.random() - .5) * 1.5 - .5;
    this.r = Math.random() * 2 + 1; this.a = 1; this.c = ["#ffffff", "#ff66b2", "#ff007f"][Math.floor(Math.random() * 3)];
  }
  update() { this.x += this.vx; this.y += this.vy; this.a -= .025; }
  draw() {
    ctx.save(); ctx.globalAlpha = Math.max(0, this.a); ctx.fillStyle = this.c;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, 6.2832); ctx.fill(); ctx.restore();
  }
}
function spawnSparks(x, y) {
  if (!fxActive) return;
  for (let i = 0; i < 3; i++) sparks.push(new Spark(x, y));
  if (sparks.length > 200) sparks.splice(0, sparks.length - 200);
}
addEventListener("mousemove", e => spawnSparks(e.clientX, e.clientY));
addEventListener("touchmove", e => { const t = e.touches[0]; if (t) spawnSparks(t.clientX, t.clientY); }, { passive: true });

/* Confetti + floating hearts */
let confettiOn = false;
const confetti = [], hearts = [];
class Confetti {
  constructor() { this.reset(); this.y = Math.random() * -height; }
  reset() {
    this.x = Math.random() * width; this.y = -20; this.w = Math.random() * 6 + 4; this.h = Math.random() * 10 + 6;
    this.vy = Math.random() * 2 + 1.5; this.vx = (Math.random() - .5) * 1.5; this.rot = Math.random() * 3.14; this.vr = (Math.random() - .5) * .2;
    this.c = ["#ff66b2", "#ff007f", "#ffffff", "#ffb6c1", "#ff1493"][Math.floor(Math.random() * 5)];
  }
  update() { this.y += this.vy; this.x += this.vx; this.rot += this.vr; if (this.y > height + 20) this.reset(); }
  draw() {
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rot); ctx.fillStyle = this.c;
    ctx.fillRect(-this.w / 2, -this.h / 2, this.w, this.h); ctx.restore();
  }
}
class Heart {
  constructor() { this.reset(); this.y = height + Math.random() * height; }
  reset() {
    this.x = Math.random() * width; this.y = height + 20; this.size = Math.random() * 16 + 14; this.vy = Math.random() * .8 + .6;
    this.sw = Math.random() * 6.28; this.ss = Math.random() * .02 + .01; this.a = Math.random() * .5 + .5;
    this.c = ["#ff66b2", "#ff007f", "#ff98c6", "#ffffff"][Math.floor(Math.random() * 3)];
  }
  update() { this.y -= this.vy; this.sw += this.ss; this.x += Math.sin(this.sw) * .6; if (this.y < -30) this.reset(); }
  draw() {
    ctx.save(); ctx.globalAlpha = this.a; ctx.fillStyle = this.c; ctx.font = this.size + "px Arial"; ctx.textAlign = "center";
    ctx.fillText("♥", this.x, this.y); ctx.restore();
  }
}
function startConfetti() {
  confettiOn = true;
  for (let i = 0; i < 90; i++) confetti.push(new Confetti());
  for (let i = 0; i < 18; i++) hearts.push(new Heart());
}

function fxFrame() {
  drawStars(); drawMatrix();
  for (let i = textParticles.length - 1; i >= 0; i--) {
    const p = textParticles[i]; p.update(); p.draw();
    if (burstMode && p.alpha <= 0) textParticles.splice(i, 1);
  }
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.update(); s.draw(); if (s.a <= 0) sparks.splice(i, 1); }
  if (confettiOn) { confetti.forEach(c => { c.update(); c.draw(); }); hearts.forEach(h => { h.update(); h.draw(); }); }
}
function showWord(word, ms) { burstMode = false; buildTextParticles(word); return sleep(ms); }

/* ================= STEPS ================= */
HANDLERS.START = () => {
  const btn = $("startBtn");
  btn.addEventListener("click", () => {
    btn.disabled = true;
    audioInit();                                   // unlock audio inside user gesture
    $("start").style.opacity = 0;
    setTimeout(() => { $("start").style.display = "none"; }, 500);
    go("COUNTDOWN");
  }, { once: true });
};

HANDLERS.COUNTDOWN = async () => {
  fxCanvas.style.display = "block"; fxResize(); fxActive = true;
  await sleep(1500);
  for (const n of ["3", "2", "1"]) await showWord(n, 1000);
  go("BIRTHDAY");
};

/* Fake lag: choppy frames + freezes */
let fxFrozen = false, fxSkip = 1, fxN = 0;
async function fakeLag() {
  const freeze = async ms => { fxFrozen = true; await sleep(ms); fxFrozen = false; };
  fxSkip = 4;  await sleep(700);
  await freeze(900);
  fxSkip = 3;  await sleep(450);
  await freeze(1500);
  fxSkip = 6;  await sleep(350);
  await freeze(700);
  fxSkip = 8;  await sleep(250);
  await freeze(2200);                        // stays frozen -> crash
}

HANDLERS.BIRTHDAY = async () => {
  for (const w of ["Happy", "Birthday", "To", "You"]) await showWord(w, 1700);
  await showWord(CONFIG.name, 2600);
  burstMode = false; buildHeartParticles(); startConfetti();
  await sleep(1800);
  launchBurst();
  await sleep(1200);                               // confetti keeps falling
  await fakeLag();                                 // then "internet" stalls
  go("CRASH");
};


HANDLERS.CRASH = () => {
  fxActive = false; stopMusic();                   // abrupt cut
  fxCanvas.style.display = "none";
  $("dino").style.display = "flex";
  const title = document.title; document.title = "No internet";
  setTimeout(() => { $("dino").style.display = "none"; document.title = title; go("SCARE"); }, 2000);   // exactly 2s
};

/* Jump scare + cats */
$("dinoImg").src = SRC.dino;
const app = $("app"); let shakeT, vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
function shake(ms) {
  app.classList.remove("shake"); void app.offsetWidth; app.classList.add("shake");
  clearTimeout(shakeT); shakeT = setTimeout(() => app.classList.remove("shake"), ms);
}
function popCat(withSound) {
  const cats = $("cats"); cats.innerHTML = "";
  const s = Math.max(150, Math.min(innerWidth, innerHeight) * .5), im = new Image();
  im.className = "cat"; im.src = SRC.cat; im.style.width = s + "px";
  im.style.left = (Math.random() * Math.max(1, innerWidth - s)) + "px";
  im.style.top = (Math.random() * Math.max(1, innerHeight - s)) + "px";
  cats.appendChild(im);
  if (withSound) laugh();                         // one full laugh, not cut by next pop
  shake(450); vib(90);
}
HANDLERS.SCARE = async () => {
  const sv = $("sv"), flash = $("flash");
  $("si").src = SRC.poster; sv.classList.remove("on"); sv.onplaying = () => sv.classList.add("on");
  if (!sv.getAttribute("src")) sv.src = SRC.video;
  try { sv.currentTime = 0; } catch (e) {}
  $("scare").style.display = "block";
  flash.style.transition = "none"; flash.style.opacity = 1;     // white flash
  sv.muted = true;                                // sound comes from scream mp3
  bang(); scream(); vib([250, 60, 350]); shake(2200);
  const ready = sv.readyState >= 3 ? Promise.resolve() : new Promise(r => { sv.addEventListener("canplay", r, { once: true }); setTimeout(r, 700); });
  ready.then(() => { const p = sv.play(); if (p && p.catch) p.catch(() => {}); });   // wait until the video can play smoothly
  requestAnimationFrame(() => requestAnimationFrame(() => { flash.style.transition = "opacity .35s"; flash.style.opacity = 0; }));
  await sleep(2300);
  sv.pause(); $("scare").style.display = "none";
  await sleep(600);
  for (let i = 0; i < 3; i++) { popCat(i === 0); await sleep(1300); }   // 3 pops, laugh plays in full
  await sleep(1000); $("cats").innerHTML = "";               // ~1s, then text
  go("QUOTES");
};

/* Quotes */
/* Slow falling sakura flowers (start after cat laugh, behind text) */
const fallCv = $("fall"), fg = fallCv.getContext("2d"), fall = [];
let fallOn = false, fallT0 = 0;
function fallResize() { fallCv.width = innerWidth; fallCv.height = innerHeight; }
addEventListener("resize", () => fallOn && fallResize());
function fallStart() { fallResize(); fallCv.style.display = "block"; fallT0 = performance.now(); fallOn = true; }

/* sakura sprite: the grey background of the image is keyed out so only the flower falls */
const flowerSprite = document.createElement("canvas");
let flowerReady = false;
(() => {                                           // built-in pixel sakura: shows right away, no file needed
  const N = 28, c = flowerSprite.getContext("2d"), TAU = 2 * Math.PI;
  flowerSprite.width = flowerSprite.height = N;
  const R = N * .47, cx = N / 2 - .5, cy = N / 2, S = TAU / 5;
  const polar = (x, y) => {
    const dx = x - cx, dy = y - cy; let a = Math.atan2(dy, dx) + Math.PI / 2; a = ((a % TAU) + TAU) % TAU;
    return { d: Math.hypot(dx, dy), u: (a / S) % 1 - .5 };
  };
  const inside = (x, y) => {
    const { d, u } = polar(x, y);
    const rho = R * (.58 + .42 * Math.pow(Math.cos(Math.PI * u), .6)) - R * .16 * Math.exp(-(u * u) / .006);   // 5 petals, notched tips
    return d <= rho;
  };
  const dots = [];
  for (let k = 0; k < 5; k++) { const a = k * S + S / 2 - Math.PI / 2; dots.push((Math.round(cx + Math.cos(a) * R * .34)) + "," + (Math.round(cy + Math.sin(a) * R * .34))); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1);
    const { d, u } = polar(x, y);
    c.fillStyle = edge ? "#2a1a1f"
      : dots.includes(x + "," + y) ? "#f7c46c"
      : d < R * .22 ? "#d4607c"
      : Math.abs(u) > .44 ? "#ea8fa4"
      : u > .12 ? "#f6a9ba" : "#ffc6d1";
    c.fillRect(x, y, 1, 1);
  }
  flowerReady = true;
  const im = new Image();                          // if assets/flower.png exists, use your own picture instead
  im.onload = () => {
    const w = flowerSprite.width = im.naturalWidth, h = flowerSprite.height = im.naturalHeight;
    const c = flowerSprite.getContext("2d", { willReadFrequently: true });
    c.drawImage(im, 0, 0);
    const d = c.getImageData(0, 0, w, h), px = d.data, r0 = px[0], g0 = px[1], b0 = px[2];   // top-left pixel = background colour
    for (let i = 0; i < px.length; i += 4)
      if (Math.abs(px[i] - r0) + Math.abs(px[i + 1] - g0) + Math.abs(px[i + 2] - b0) < 40) px[i + 3] = 0;
    c.putImageData(d, 0, 0); flowerReady = true;
  };
  im.src = SRC.flower;
})();

function fallFrame(now) {
  const ramp = clamp((now - fallT0) / (14000 * CONFIG.timeScale));   // slow build-up
  fg.clearRect(0, 0, fallCv.width, fallCv.height);
  if (Math.random() < .02 + ramp * .22) fall.push({
    x: Math.random() * fallCv.width, y: -30, s: Math.random() * 14 + 28, v: (Math.random() * .7 + .35) * (.5 + ramp * .7),
    sw: Math.random() * 6.28, rot: Math.random() * 6.28, vr: (Math.random() - .5) * .03, a: Math.random() * .3 + .7
  });
  fg.imageSmoothingEnabled = false;                                   // keep the pixel-art look
  for (let i = fall.length - 1; i >= 0; i--) {
    const p = fall[i]; p.y += p.v; p.sw += .02; p.x += Math.sin(p.sw) * .6; p.rot += p.vr;
    if (p.y > fallCv.height + 30) { fall.splice(i, 1); continue; }
    fg.save(); fg.translate(p.x, p.y); fg.rotate(p.rot);
    fg.globalAlpha = p.a * Math.min(1, ramp * 3 + .25);
    if (flowerReady) fg.drawImage(flowerSprite, -p.s / 2, -p.s / 2, p.s, p.s);
    else { fg.fillStyle = "#ffb6c1"; fg.beginPath(); fg.ellipse(0, 0, p.s / 2, p.s / 3, 0, 0, 6.2832); fg.fill(); }   // fallback until the image loads
    fg.restore();
  }
  fg.globalAlpha = 1;
}

async function typeInto(el, text) {
  for (const ch of text) { el.textContent += ch; await sleep(55 + Math.random() * 70); }
}
HANDLERS.QUOTES = async () => {
  fallStart();
  $("quotes").style.display = "flex";
  const q = $("quoteText");
  await sleep(700);
  for (const raw of CONFIG.quotes) {
    const [a, b] = fill(raw).split("|");
    q.innerHTML = '<span id="qa"></span><span id="qb" class="nl"></span><span class="cur"></span>';
    void q.offsetWidth; q.style.opacity = 1;
    await typeInto($("qa"), a);
    if (b !== undefined) {                          // cross out, then rewrite
      await sleep(1000);
      $("qa").classList.add("strike");
      await sleep(800);
      await typeInto($("qb"), b);
    }
    await sleep(2200);
    q.style.opacity = 0;
    await sleep(1100);
  }
  go("SCROLL");
};

/* Scroll unlock + scroll scenes */
let locked = true;
const blocker = e => { if (locked) e.preventDefault(); };
addEventListener("wheel", blocker, { passive: false });
addEventListener("touchmove", blocker, { passive: false });
addEventListener("keydown", e => {
  if (locked && [" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) e.preventDefault();
});

HANDLERS.SCROLL = () => {
  $("quotes").style.display = "none";
  const ft = $("finalText"); ft.innerHTML = "";
  fill(CONFIG.finalText).split("\n").forEach((ln, i, arr) => {
    const sp = document.createElement("span"); sp.style.display = "block"; sp.textContent = ln;
    if (i === arr.length - 1) sp.className = "late";
    ft.appendChild(sp);
  });
  zoomWords = $("zoomT").textContent.trim().split(/\s+/); btnReady = false; revealStarted = false;
  $("dateStamp").textContent = CONFIG.date;
  $("stage").style.display = "block";
  tunnelStart();
  $("scrollSpace").style.height = "500vh";
  document.documentElement.classList.add("scrollable");
  scrollTo(0, 0); locked = false;
  $("stopBtn").addEventListener("click", () => go("STOP"), { once: true });
};
/* Star tunnel: walls made of stars, flying past as you scroll */
const tn = $("tunnel"), tg = tn.getContext("2d"), TS = [];
let tW = 0, tH = 0, tD = 1, tLastP = 0, tSpeed = 0, tT0 = 0;
function tunnelStart() {
  tn.style.display = "block"; tT0 = performance.now(); tLastP = 0; tSpeed = 0;
  TS.length = 0;
  for (let i = 0; i < 520; i++) TS.push({ sx: Math.random(), sy: Math.random(), a: Math.random() * 6.2832, r: .3 + Math.random() * .75, z: Math.random() * 3, s: .6 + Math.random() * 1.1, c: Math.random() < .18 ? "255,236,190" : Math.random() < .25 ? "200,220,255" : "255,255,255" });
}
function tunnelFrame(p) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (tW !== innerWidth || tH !== innerHeight || tD !== dpr) { tW = innerWidth; tH = innerHeight; tD = dpr; tn.width = tW * dpr; tn.height = tH * dpr; }
  tSpeed += (Math.abs(p - tLastP) * 60 - tSpeed) * .15; tLastP = p;
  const now = performance.now(), el = (now - tT0) / 1000;
  const g0 = clamp(p / .3), ge = g0 * g0 * (3 - 2 * g0);              // 0 = loose dust, 1 = full tunnel
  const depth = p * 16 + el * .12, trail = (.03 + Math.min(tSpeed, 1.2) * .22) * ge;
  const cx = tW / 2, cy = tH / 2, R = Math.max(tW, tH) * .55;
  tg.setTransform(dpr, 0, 0, dpr, 0, 0); tg.clearRect(0, 0, tW, tH); tg.lineCap = "round";
  for (const st of TS) {
    const z = (((st.z - depth) % 3) + 3) % 3 + .08, zp = z + trail;
    const k = R * st.r, tx1 = cx + Math.cos(st.a) * k / z, ty1 = cy + Math.sin(st.a) * k / z, tx0 = cx + Math.cos(st.a) * k / zp, ty0 = cy + Math.sin(st.a) * k / zp;
    const sx = st.sx * tW, sy = ((st.sy * tH + el * 22 * st.s) % tH);   // loose stars drifting down, like the dust before
    const x1 = sx + (tx1 - sx) * ge, y1 = sy + (ty1 - sy) * ge, x0 = x1 + (tx0 - tx1) * ge, y0 = y1 + (ty0 - ty1) * ge;
    if (x1 < -50 || x1 > tW + 50 || y1 < -50 || y1 > tH + 50) continue;
    const al = (1 - ge) * .7 + ge * Math.min(1, (3.1 - z) / 1.2) * Math.min(1, z / .25);
    tg.strokeStyle = `rgba(${st.c},${al})`; tg.lineWidth = (1 - ge) * 1.6 + ge * st.s * (.5 + 1.4 / z);
    tg.beginPath(); tg.moveTo(x0, y0); tg.lineTo(x1 + .01, y1); tg.stroke();
  }
  tn.style.opacity = clamp(ge * 2.5);                                  // tunnel stars take over from the dust...
  if (fallOn) {                                                        // ...which fades out as they gather
    fallCv.style.opacity = 1 - clamp(ge * 1.4);
    if (ge >= .7) { fallOn = false; fallCv.style.display = "none"; }
  }
}
let zoomWords = [], btnReady = false, revealStarted = false;
function scrollFrame() {
  const max = document.documentElement.scrollHeight - innerHeight;
  const p = max > 0 ? clamp(scrollY / max) : 0;
  // scene 1: zoom into text
  const p1 = clamp(p / .5), n = zoomWords.length || 1, f = Math.min(p1 * n, n - .0001), wi = Math.floor(f), lc = f - wi, zt = $("zoomT");
  if (zt.dataset.w !== String(wi)) { zt.dataset.w = wi; zt.textContent = zoomWords[wi] || ""; }
  if (wi < n - 1) {                                            // one word per scroll step
    zt.style.transform = `scale(${.85 + lc * .5})`;
    zt.style.opacity = clamp(lc / .2) * (1 - clamp((lc - .8) / .2));
  } else {                                                     // last word zooms through
    zt.style.transform = `scale(${Math.exp(lc * 4.4)})`; zt.style.opacity = clamp(lc / .2);
  }
  tunnelFrame(p);
  $("zoom").style.opacity = 1 - clamp((p1 - .82) / .18);
  $("zoom").style.display = p1 >= 1 ? "none" : "flex";
  // scene 2: final text + STOP
  $("final").style.opacity = clamp((p - .52) / .22);
  const b = $("stopBtn");
  if (p > .74 && !revealStarted) {                             // 2s of silence, then last line + button
    revealStarted = true;
    sleep(2000).then(() => { btnReady = true; const l = document.querySelector("#finalText .late"); if (l) l.classList.add("on"); });
  }
  b.style.opacity = btnReady ? 1 : 0; b.style.pointerEvents = btnReady ? "auto" : "none";
  $("hint").style.opacity = p < .04 ? 1 : 0;
}

/* STOP */
HANDLERS.STOP = () => {
  locked = true; fallOn = false;
  if (master) { master.gain.cancelScheduledValues(0); master.gain.value = 0; }     // mute
  $("stopBtn").style.pointerEvents = "none";
  $("curtain").classList.add("up");                                               // black slides up
  setTimeout(() => go("OUTRO"), 1200);
};

/* ================= OUTRO: flower (software 3D, no libraries) ================= */
const FL = (() => {
  const cv = $("flower"), g = cv.getContext("2d");
  let W, H, DPR, F, dprCap = 1.5, avgFt = 16;
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const raw = (t, [a, b], d = 0) => clamp((t - a - d) / (b - a));
  const prog = (t, r, d = 0) => ease(raw(t, r, d));
  const back = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
  const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

  // timeline (same as reference)
  const T = { stem: [2.2, 4.8], leaves: [4.6, 7.4], branches: [7.0, 9.2], bloom: [7.4, 10.8], fill: [10.5, 14.5] };

  /* --- tiny matrix lib (row-major 4x4, column vectors) --- */
  const mMul = (a, b) => { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let s = 0; for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c]; o[r * 4 + c] = s; } return o; };
  const chain = (...ms) => ms.reduce(mMul);
  const mT = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
  const mS = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const mRX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; };
  const mRY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; };
  const mRZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const tp = (M, x, y, z) => [M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]];

  /* --- camera --- */
  const norm = v => { const l = Math.hypot(...v); return v.map(a => a / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const eye = [0, 5.2, 7.6], tgt = [0, 2.3, 0];
  const fwd = norm([tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]]), rgt = norm(cross(fwd, [0, 1, 0])), up = cross(rgt, fwd);
  const V = [...rgt, -dot(rgt, eye), ...up, -dot(up, eye), ...fwd, -dot(fwd, eye), 0, 0, 0, 1];
  const Lw = norm([2, 5, 5]), Lc = [dot(rgt, Lw), dot(up, Lw), dot(fwd, Lw)];

  function resize() {
    W = innerWidth; H = innerHeight; DPR = Math.min(window.devicePixelRatio || 1, dprCap);
    cv.width = W * DPR; cv.height = H * DPR;
    F = (H / 2) / Math.tan(52 * Math.PI / 360);
    initStars();
  }

  /* --- curves --- */
  const stemPts = [[0, 0, 0], [.12, .9, .04], [.26, 1.9, -.02], [.04, 2.8, -.08], [.15, 3.6, .06], [-.02, 4.2, 0]];
  function cr(pts, t) {                                // Catmull-Rom
    const n = pts.length; let p = (n - 1) * t, i = Math.floor(p), w = p - i;
    if (w === 0 && i === n - 1) { i = n - 2; w = 1; }
    const P1 = pts[i], P2 = pts[i + 1];
    const P0 = i === 0 ? P1.map((v, k) => 2 * v - P2[k]) : pts[i - 1];
    const P3 = i + 2 >= n ? P2.map((v, k) => 2 * v - P1[k]) : pts[i + 2], w2 = w * w, w3 = w2 * w;
    return P1.map((_, k) => .5 * (2 * P1[k] + (-P0[k] + P2[k]) * w + (2 * P0[k] - 5 * P1[k] + 4 * P2[k] - P3[k]) * w2 + (-P0[k] + 3 * P1[k] - 3 * P2[k] + P3[k]) * w3));
  }
  const stemAt = t => cr(stemPts, t);
  const SPINE = Array.from({ length: 91 }, (_, i) => stemAt(i / 90));
  const pointAt = (pts, p) => { const f = clamp(p) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), a = pts[i], b = pts[i + 1], w = f - i; return [lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)]; };
  const partial = (pts, p) => { const f = clamp(p) * (pts.length - 1), i = Math.floor(f); return pts.slice(0, i + 1).concat(i < pts.length - 1 ? [pointAt(pts, p)] : []); };

  /* --- geometry --- */
  function bladePos(len, wid, curl, cup, u, v) {
    const w = Math.pow(Math.sin(Math.PI * Math.pow(v, .8)), .6) * wid;
    return [-curl * v * v * len + cup * u * u * w, v * len, u * w];
  }
  function blade(len, wid, curl, cup, su, sv) {
    const pos = new Float32Array((su + 1) * (sv + 1) * 3);
    for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
      const p = bladePos(len, wid, curl, cup, i / su * 2 - 1, j / sv), k = (j * (su + 1) + i) * 3;
      pos[k] = p[0]; pos[k + 1] = p[1]; pos[k + 2] = p[2];
    }
    return { nu: su + 1, nv: sv + 1, pos };
  }
  function sphere(r, su, sv, oy) {
    const pos = new Float32Array((su + 1) * (sv + 1) * 3);
    for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
      const ph = j / sv * Math.PI, th = i / su * 6.2832, k = (j * (su + 1) + i) * 3;
      pos[k] = r * Math.sin(ph) * Math.cos(th); pos[k + 1] = r * Math.cos(ph) + oy; pos[k + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    return { nu: su + 1, nv: sv + 1, pos };
  }

  /* --- scene data --- */
  const STRANDS = [[-.07, .02, .78, .03, 0], [0, 0, 1, .036, 2], [.07, .03, .93, .03, 4]];
  const rods = STRANDS.map(([ox, oz, share, r, ph]) => {
    const pts = SPINE.slice(0, Math.floor(SPINE.length * share)).map(p =>
      [p[0] + ox + (Math.sin(p[1] * 2.5 + ph) * .012 + Math.sin(p[1] * 7.3 + ph * 2) * .006), p[1], p[2] + oz]);
    return { r, pts, edges: [-r, r].map(off => pts.map(p => [p[0] + off, p[1], p[2]])) };
  });
  const NODES = [.3, .85, 1.22, 1.9, 2.35, 3.0, 3.45];
  const LEAF_DEFS = [[.35, .5, 1.5], [.65, 3.6, 1.5], [1.15, 1.9, 1.3], [1.5, 4.9, 1.25], [2.1, 2.7, 1], [2.5, 5.8, .95]];
  const leaves = LEAF_DEFS.map(([h, rot, s], i) => ({
    i, rot, pt: stemAt(h / 4.2), tilt: 1.1 + (i % 3 - 1) * .18,
    geo: blade(s, .4, .4, .16, 8, 12), wgeo: blade(s, .4, .4, .16, 2, 9)
  }));

  const mixc = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const FCc = CONFIG.flowerColor || [232, 130, 150], cream = [252, 220, 165], peach = [248, 170, 125];
  const bases = [cream, mixc(cream, peach, .8), mixc(peach, FCc, .45), mixc(peach, FCc, .8), FCc];
  const ringRGB = bases.map((bc, k) => {                       // base -> tip, lighter toward the edge
    const tip = mixc(bc, [255, 236, 236], k === 0 ? .1 : .12 + k * .03);
    const lut = Array.from({ length: 24 }, (_, i) => mixc(bc, tip, i / 23));
    return v => lut[Math.min(23, Math.floor(v * 24))];
  });
  // peony: rings of wide cupped petals, tight in the middle, open and loose outside
  const RINGS = [[5, .55, .30, .18, .10, .30], [7, .72, .38, .40, .15, .30], [8, .88, .48, .65, .22, .28], [9, 1.02, .56, .92, .30, .25], [8, 1.10, .62, 1.25, .40, .22]];
  const LILIES = [
    { pos: [.03, 4.0, .05], rot: [1.05, .3, -.12], delay: 0, bf: .93, seed: 1, size: 1.05 }
  ].map(d => {
    const rnd = seeded(d.seed * 99), petals = [];
    RINGS.forEach(([n, len0, wid0, open, curl0, cup0], k) => {
      for (let i = 0; i < n; i++) {
        const ang = i * 6.2832 / n + k * .7 + (rnd() - .5) * .35;
        const len = len0 * (.92 + rnd() * .16), wid = wid0 * (.9 + rnd() * .2), curl = curl0 * (.7 + rnd() * .6), cup = cup0 * (.8 + rnd() * .4);
        petals.push({ ring: k, ang, open: open + (rnd() - .5) * .12, jit: (rnd() - .5) * .3, dl: (4 - k) * .2, fr: [], rgb: ringRGB[k], geo: blade(len, wid, curl, cup, 4, 6) });
      }
    });
    const stamens = Array.from({ length: 18 }, (_, i) => {
      const a = i * 6.2832 / 18 + (rnd() - .5) * .4, rr = .05 + rnd() * .16;
      return [Math.sin(a) * rr, .5 + rnd() * .14, Math.cos(a) * rr];
    });
    const s = stemAt(d.bf), e = d.pos, ctrl = [s[0] + (e[0] - s[0]) * .2, lerp(s[1], e[1], .7), s[2]];
    const bez = Array.from({ length: 41 }, (_, i) => { const t = i / 40, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; return [a * s[0] + b * ctrl[0] + c * e[0], a * s[1] + b * ctrl[1] + c * e[1], a * s[2] + b * ctrl[2] + c * e[2]]; });
    return { ...d, petals, stamens, bez };
  });
  const budGeo = sphere(.11, 10, 8, .11);
  const BUDS = [];   // on the stem, leaning left, clear of the top flower

  /* --- particles --- */
  const COUNT = 40, prnd = seeded(42), home = [], target = [], phase = [];
  for (let i = 0; i < COUNT; i++) {
    home.push([(prnd() - .5) * 4.4, .6 + prnd() * 4.4, (prnd() - .5) * 2.4]);
    target.push({ f: prnd(), o: [(prnd() - .5) * 2.2, (prnd() - .5) * 1.1, (prnd() - .5) * 1.4] });
    phase.push(prnd() * 6.28);
  }

  /* --- falling stars --- */
  let stars = [];
  function initStars() {
    stars = Array.from({ length: W < 600 ? 55 : 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + .4, v: Math.random() * 1.1 + .35, ph: Math.random() * 6.28 }));
  }

  /* --- renderer --- */
  const items = [], bx = new Float64Array(800), by = new Float64Array(800), bz = new Float64Array(800);
  // vmax: draw only quads up to this height (petal fill sweep). dOff: depth bias.
  function emit(geo, M, rgb, so, wo, wc, vmax = 2, dOff = 0) {
    if (so < .01 && wo < .01) return;
    const { nu, nv, pos } = geo, n = nu * nv;
    for (let k = 0; k < n; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      bx[k] = M[0] * x + M[1] * y + M[2] * z + M[3]; by[k] = M[4] * x + M[5] * y + M[6] * z + M[7]; bz[k] = M[8] * x + M[9] * y + M[10] * z + M[11];
    }
    for (let j = 0; j < nv - 1; j++) {
      const vm = (j + .5) / (nv - 1); if (vm > vmax) break;
      for (let i = 0; i < nu - 1; i++) {
        const a = j * nu + i, b = a + 1, c = a + nu + 1, d = a + nu, zz = (bz[a] + bz[b] + bz[c] + bz[d]) / 4;
        if (zz < .3) continue;
        const ux = bx[b] - bx[a], uy = by[b] - by[a], uz = bz[b] - bz[a], vx = bx[d] - bx[a], vy = by[d] - by[a], vz = bz[d] - bz[a];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const lam = .55 + .8 * Math.abs((nx * Lc[0] + ny * Lc[1] + nz * Lc[2]) / nl);
        const col = rgb(vm), q = { t: 0, d: zz + dOff, so, wo, wc, f: `rgb(${Math.min(255, col[0] * lam) | 0},${Math.min(255, col[1] * lam) | 0},${Math.min(255, col[2] * lam) | 0})` };
        const ia = F / bz[a], ib = F / bz[b], ic = F / bz[c], id = F / bz[d];
        q.x0 = W / 2 + bx[a] * ia; q.y0 = H / 2 - by[a] * ia; q.x1 = W / 2 + bx[b] * ib; q.y1 = H / 2 - by[b] * ib;
        q.x2 = W / 2 + bx[c] * ic; q.y2 = H / 2 - by[c] * ic; q.x3 = W / 2 + bx[d] * id; q.y3 = H / 2 - by[d] * id;
        items.push(q);
      }
    }
  }
  const scr = c => [W / 2 + c[0] / c[2] * F, H / 2 - c[1] / c[2] * F];
  function poly(pts, M, rad, style, alpha) {              // thick polyline (branches, outlines)
    if (pts.length < 2) return;
    const cs = pts.map(p => tp(M, p[0], p[1], p[2])); let zs = 0;
    g.beginPath();
    cs.forEach((c, i) => { const s = scr(c); zs += c[2]; i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); });
    g.globalAlpha = alpha; g.strokeStyle = style; g.lineWidth = Math.max(1, 2 * rad * F / (zs / cs.length));
    g.lineCap = g.lineJoin = "round"; g.stroke();
  }
  function polyGrad(pts, M, rad, front) {                 // stem fill: dark behind, bright at the rising front
    if (pts.length < 2) return;
    const cs = pts.map(p => tp(M, p[0], p[1], p[2])), sc = cs.map(scr);
    g.lineCap = "butt"; g.globalAlpha = .8;
    for (let i = 0; i < cs.length - 1; i++) {
      const y = (pts[i][1] + pts[i + 1][1]) / 2, k = clamp((y / 4.2 - (front * 1.3 - .28)) / .28), kk = k * k;
      g.strokeStyle = `rgb(${lerp(62, 130, kk) | 0},${lerp(100, 165, kk) | 0},${lerp(52, 110, kk) | 0})`;
      g.lineWidth = Math.max(1, 2 * rad * F / ((cs[i][2] + cs[i + 1][2]) / 2));
      const j = k > .02 && front < 1 ? (Math.random() - .5) * 7 * k : 0;           // glitch jitter at the front
      if (j && Math.random() < .12) continue;                                      // dropped segment
      g.beginPath(); g.moveTo(sc[i][0] + j, sc[i][1]); g.lineTo(sc[i + 1][0] + j, sc[i + 1][1]); g.stroke();
    }
  }
  function dot3(M, p, rad, style, alpha) {
    const c = tp(M, p[0], p[1], p[2]); if (c[2] < .3) return; const s = scr(c);
    g.globalAlpha = alpha; g.fillStyle = style; g.beginPath(); g.arc(s[0], s[1], Math.max(.8, rad * F / c[2]), 0, 6.2832); g.fill();
  }
  function ring(M, cx, cy, cz, rad, alpha) {
    const top = [], bot = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; top.push(scr(tp(M, cx + Math.cos(a) * rad, cy + .0175, cz + Math.sin(a) * rad))); bot.push(scr(tp(M, cx + Math.cos(a) * rad, cy - .0175, cz + Math.sin(a) * rad))); }
    g.globalAlpha = alpha; g.strokeStyle = "#e8e8e8"; g.lineWidth = 1; g.beginPath();
    [top, bot].forEach(r => { r.forEach((s, i) => i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1])); g.closePath(); });
    top.forEach((s, i) => { g.moveTo(s[0], s[1]); g.lineTo(bot[i][0], bot[i][1]); });
    g.stroke();
  }

  let last = 0;
  function frame(t, dt) {
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H); g.globalAlpha = 1;
    // soft white glow
    const gl = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.min(W, H) * .6), pulse = .09 + Math.sin(t * .8) * .02;
    gl.addColorStop(0, `rgba(255,190,160,${pulse})`); gl.addColorStop(1, "rgba(255,190,160,0)");
    g.fillStyle = gl; g.fillRect(0, 0, W, H);
    // falling stars
    g.fillStyle = "#fff";
    for (const s of stars) {
      s.y += s.v * dt * 60; s.ph += .03; if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
      g.globalAlpha = .3 + .5 * Math.abs(Math.sin(s.ph)); g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.2832); g.fill();
    }
    g.globalAlpha = 1;

    const P = mRY(Math.sin(t * .35) * .3), VP = mMul(V, P);

    // particles
    const gather = prog(t, T.stem), spread = lerp(.3, 1, prog(t, [6, 11])), pop = prog(t, [0, .8]) * (.3 + .55 * prog(t, [1.6, 3.2]));
    for (let i = 0; i < COUNT; i++) {
      const s = stemAt(target[i].f), o = target[i].o, h = home[i], ph = phase[i];
      const dx = Math.sin(t * (.4 + ph % .5) + ph) * .1 + Math.sin(t * 1.7 + ph * 3) * .03, dy = Math.cos(t * (.35 + ph % .4) + ph) * .1 + Math.cos(t * 1.4 + ph * 2) * .03;
      dot3(VP, [lerp(h[0] + dx, s[0] + o[0] * spread + dx * .3, gather), lerp(h[1] + dy, s[1] + o[1] * spread + dy * .3, gather), lerp(h[2], s[2] + o[2] * spread, gather)], .0175, "#fff", pop);
    }

    // stem: white outline first, then fill rises
    const outline = 1 - Math.pow(1 - raw(t, [2.0, 3.4]), 3), fillP = raw(t, [2.8, 5.4]);
    rods.forEach(r => {
      polyGrad(partial(r.pts, fillP), VP, r.r, fillP);
      r.edges.forEach(e => poly(partial(e, outline), VP, .004, "#dfe4cf", .75));
    });
    // glitch blocks at the stem tip: while growing, then short bursts every ~2.6s
    const gAmt = fillP > 0 && fillP < 1 ? 1 : (fillP >= 1 && t % 2.6 < .18 ? .7 : 0);
    if (gAmt) {
      const tc = tp(VP, ...pointAt(rods[1].pts, fillP)), ts = scr(tc), u = F / 700;
      for (let k = 0; k < 7; k++) {
        g.globalAlpha = (.45 + Math.random() * .55) * gAmt;
        g.fillStyle = ["#c9d6a3", "#ffffff", "#2a9a3c", "#7ddc6a"][Math.floor(Math.random() * 4)];
        g.fillRect(ts[0] + (Math.random() - .5) * 46 * u, ts[1] + (Math.random() - .5) * 34 * u, (4 + Math.random() * 24) * u, (1 + Math.random() * 3) * u);
      }
    }
    NODES.forEach(h => {
      const k = clamp((outline - h / 4.2) * 6); if (k <= .01) return;
      const c = stemAt(h / 4.2); ring(VP, c[0], c[1], c[2] + .015, .075 * k, .8);
    });
    LILIES.forEach(L => poly(partial(L.bez, prog(t, T.branches, L.delay * .5)), VP, .022, "#2a9a3c", .6));
    g.globalAlpha = 1;

    // sorted surfaces
    items.length = 0;
    const lf = prog(t, [8, 11.5]);
    leaves.forEach(L => {
      const gs = prog(t, T.leaves, [0, .2, .45, .55, .9, 1.05][L.i]); if (gs < .002) return;
      const M = chain(VP, mT(...L.pt), mRY(L.rot), mS(gs, gs, gs), mRZ(L.tilt), mS(1, 1, lerp(.3, 1, lf)));
      emit(L.geo, M, () => [46, 82, 46], lf * .92, 0, null);        // dark green leaf
      emit(L.wgeo, M, () => [46, 82, 46], 0, .9 * (1 - .6 * lf), "#8fb584", 2, -.004);
    });
    LILIES.forEach((L, li) => {
      const bloom = prog(t, T.bloom, L.delay), fl = prog(t, T.fill, L.delay);
      if (bloom <= .001) return;
      const sc = lerp(.08, L.size, bloom);
      const R = chain(VP, mT(...L.pos), mRX(L.rot[0]), mRY(L.rot[1]), mRZ(L.rot[2] + Math.sin(t * .7 + L.seed * 2) * .03 + Math.sin(t * 1.9 + L.seed) * .012), mS(sc, sc, sc));
      L.petals.forEach((pt, i) => {
        const bo = back(raw(t, T.bloom, L.delay + pt.dl));
        const open = lerp(.1, pt.open, bo) + pt.jit * bloom + Math.sin(t * .8 + i + L.seed) * .012;
        const M = chain(R, mRY(pt.ang), mRZ(open));
        if (fl > 0) {                                        // petal fill sweeps base -> tip
          emit(pt.geo, M, pt.rgb, 1, 0, null, fl * 1.05);
          pt.fr.forEach(f => {
            if (f.v > fl * 1.05) return;
            const c = tp(M, f.p[0], f.p[1], f.p[2]); if (c[2] < .3) return;
            const s = scr(c); items.push({ t: 1, d: c[2] - .03, x: s[0], y: s[1], r: Math.max(.6, f.r * F / c[2]), a: 1 });
          });
        }
        emit(pt.geo, M, pt.rgb, 0, bloom * (1 - .6 * fl), "#ffe3dc", 2, -.004);
      });
      if (bloom > .4) L.stamens.forEach(tip => {
        const a = tp(R, 0, 0, 0), b = tp(R, tip[0], tip[1], tip[2]);
        if (a[2] < .3 || b[2] < .3) return;
        const sa = scr(a), sb = scr(b);
        items.push({ t: 2, d: (a[2] + b[2]) / 2 - .05, x0: sa[0], y0: sa[1], x1: sb[0], y1: sb[1], r: Math.max(.9, .035 * F / b[2]) });
      });
    });
    const bb = prog(t, [8.5, 10.8]), bf = prog(t, [10.5, 13.5]);
    if (bb > 0) BUDS.forEach(([x, y, z, rz, ry]) => {
      emit(budGeo, chain(VP, mT(x, y, z), mRY(ry), mRZ(rz), mS(bb, 2.6 * bb, bb)), () => (CONFIG.flowerColor || [214, 90, 130]), bf, bb * (1 - .85 * bf), "#ffffff");
    });

    items.sort((a, b) => b.d - a.d);
    g.lineJoin = "round";
    for (const q of items) {
      if (q.t === 1) { g.globalAlpha = q.a; g.fillStyle = "#a31515"; g.beginPath(); g.arc(q.x, q.y, q.r, 0, 6.2832); g.fill(); continue; }
      if (q.t === 2) {
        g.globalAlpha = 1; g.strokeStyle = "#f3d98a"; g.lineWidth = 1; g.beginPath(); g.moveTo(q.x0, q.y0); g.lineTo(q.x1, q.y1); g.stroke();
        g.fillStyle = "#e6a93c"; g.beginPath(); g.arc(q.x1, q.y1, q.r, 0, 6.2832); g.fill(); continue;
      }
      g.beginPath(); g.moveTo(q.x0, q.y0); g.lineTo(q.x1, q.y1); g.lineTo(q.x2, q.y2); g.lineTo(q.x3, q.y3); g.closePath();
      if (q.so > .01) {
        g.globalAlpha = q.so; g.fillStyle = q.f; g.fill();
        if (q.so > .6) { g.strokeStyle = q.f; g.lineWidth = .6; g.stroke(); }
      }
      if (q.wo > .01) {
        g.globalAlpha = q.wo; g.strokeStyle = q.wc; g.lineWidth = 1; g.stroke();
        g.beginPath(); g.moveTo(q.x0, q.y0); g.lineTo(q.x2, q.y2); g.stroke();
      }
    }
    if (t > 11) {                                                // slow falling petals after the bloom
      const FC = CONFIG.flowerColor || [214, 90, 130];
      if (fpet.length < 28 && Math.random() < dt * 2) fpet.push({ x: Math.random() * W, y: -20, s: 5 + Math.random() * 7, v: 18 + Math.random() * 22, sw: Math.random() * 6.28, r: Math.random() * 6.28, vr: (Math.random() - .5) * 1.2 });
      for (let i = fpet.length - 1; i >= 0; i--) {
        const q = fpet[i]; q.y += q.v * dt; q.sw += dt * 1.2; q.x += Math.sin(q.sw) * 22 * dt; q.r += q.vr * dt;
        if (q.y > H + 20) { fpet.splice(i, 1); continue; }
        g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.globalAlpha = .85;
        g.fillStyle = `rgb(${FC[0] + (255 - FC[0]) * .35 | 0},${FC[1] + (255 - FC[1]) * .35 | 0},${FC[2] + (255 - FC[2]) * .35 | 0})`;
        g.beginPath(); g.ellipse(0, 0, q.s, q.s * .55, 0, 0, 6.2832); g.fill(); g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  const fpet = [];
  let t = 0, capShown = false, noteShown = false;
  return {
    start() {
      cv.style.display = "block"; resize(); addEventListener("resize", resize); last = performance.now();
      this.run = true;
    },
    tick(now) {
      if (!this.run) return;
      const ft = Math.min(now - last, 100); avgFt = avgFt * .94 + ft * .06;
      if (avgFt > 24 && dprCap > 1) { dprCap = Math.max(1, dprCap - .25); avgFt = 16; resize(); }   // slow device: lower resolution
      const dt = Math.min((now - last) / 1000, .05); last = now; t += dt;
      frame(t, dt);
      if (!capShown && t > 12) { capShown = true; $("cap").classList.add("show"); }
      if (!noteShown && t > 15) { noteShown = true; $("note").classList.add("show"); }
    }
  };
})();

HANDLERS.OUTRO = () => {
  $("app").style.display = "none";
  $("scrollSpace").style.display = "none";
  document.documentElement.classList.remove("scrollable");
  scrollTo(0, 0);
  $("capName").textContent = "Happy Birthday, " + CONFIG.name;
  $("capDate").textContent = CONFIG.date;
  $("note").textContent = fill(CONFIG.note).replace(/\{from\}/g, CONFIG.from);
  $("secret").textContent = CONFIG.secret;
  let taps = 0, tapT = 0;
  $("flower").addEventListener("pointerdown", e => {           // tap the flower 3 times
    if (Math.abs(e.clientX - innerWidth / 2) > innerWidth * .35 || e.clientY > innerHeight * .75) return;
    const now = performance.now(); taps = now - tapT < 1200 ? taps + 1 : 1; tapT = now;
    if (taps >= 3) { taps = 0; const sc = $("secret"); sc.classList.add("show"); setTimeout(() => sc.classList.remove("show"), 6000); }
  });
  FL.start();
};

/* ================= MAIN LOOP ================= */
function loop(now) {
  if (fxActive && !fxFrozen && ++fxN % fxSkip === 0) fxFrame();
  if (fallOn) fallFrame(now);
  catSync();
  if (inState("SCROLL")) scrollFrame();
  FL.tick(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
go("START");
