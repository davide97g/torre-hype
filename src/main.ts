import { beat, initAudio, isMuted, setIntensity, sfx, startMusic, stopMusic, toggleMute } from "./audio";
import { board, player, setNick, submit, type Board } from "./scores";
import { buildSprites, FRAMES, SPRITE_H, SPRITE_W, type FrameName } from "./sprite";

// Tutto è disegnato su un buffer a bassa risoluzione (pixel di gioco), poi ingrandito senza smussare.
// La larghezza del buffer segue quella dello schermo: la torre si allarga fino ai bordi.
// Mood: discoteca underground, neon, graffiti, tutto che pompa a tempo.

// ---------- costanti di gioco (in pixel di gioco) ----------
const TS = 18; // tile Kenney
const FS = 60; // distanza tra i piani (≈ 6,5–7 piani visibili)
const GRAV = 2700; // salto piccolo ≈ 0,5 s in aria
const ACC_GROUND = 1080; // da fermo a velocità massima ≈ 0,5 s
const ACC_AIR = 710;
const MAX_VX = 430;
const TURN = 2.4; // inversione ≈ 0,17 s
const FRICTION = 3300; // frenata corta ≈ 0,13 s (sul ghiaccio dell'AGI molto meno)
const PW = 18; // larghezza collisioni del giocatore
const ZOOM = 2; // il personaggio è disegnato al doppio
const PH = SPRITE_H * ZOOM;
const FONT = "'Press Start 2P', monospace";

const NEON = ["#ff2bd6", "#22f3ff", "#b6ff00", "#ffe600", "#ff7a00", "#9d4dff"];
const hue = (h: number, l = 60) => `hsl(${((h % 360) + 360) % 360} 100% ${l}%)`;

// ---------- immagini ----------
function img(src: string) {
  const i = new Image();
  i.src = src;
  return i;
}
const SHEET = {
  tiles: { img: img("./kenney/tiles.png"), cols: 20, ts: 18 },
  ind: { img: img("./kenney/industrial.png"), cols: 16, ts: 18 },
  bg: { img: img("./kenney/backgrounds.png"), cols: 8, ts: 24 },
};
type SheetName = keyof typeof SHEET;
type TileRef = [SheetName, number];

const sprites = buildSprites();
// sagome colorate del personaggio per le scie
const TRAIL_COLORS = NEON;
const silhouettes = {} as Record<FrameName, HTMLCanvasElement[][]>;
for (const f of Object.keys(FRAMES) as FrameName[]) {
  silhouettes[f] = TRAIL_COLORS.map((col) =>
    sprites[f].map((src) => {
      const c = document.createElement("canvas");
      c.width = SPRITE_W;
      c.height = SPRITE_H;
      const x = c.getContext("2d")!;
      x.drawImage(src, 0, 0);
      x.globalCompositeOperation = "source-in";
      x.fillStyle = col;
      x.fillRect(0, 0, SPRITE_W, SPRITE_H);
      return c;
    }),
  );
}

// Ogni 100 piani si sale di un livello di hype: cambia materiale e colore della serata.
type Zone = {
  name: string;
  plat: [TileRef, TileRef, TileRef];
  wall: TileRef;
  hue: number; // tinta dominante delle luci
  conveyor?: number;
};
const ZONES: Zone[] = [
  { name: "PROMPT", plat: [["tiles", 1], ["tiles", 2], ["tiles", 3]], wall: ["tiles", 121], hue: 300 },
  { name: "CHATBOT", plat: [["tiles", 41], ["tiles", 42], ["tiles", 43]], wall: ["tiles", 4], hue: 190 },
  { name: "COPILOT", plat: [["ind", 4], ["ind", 5], ["ind", 6]], wall: ["ind", 52], hue: 25 },
  { name: "AGENTI", plat: [["ind", 100], ["ind", 101], ["ind", 102]], wall: ["ind", 36], hue: 60, conveyor: 80 },
  { name: "AGI (FORSE)", plat: [["tiles", 81], ["tiles", 82], ["tiles", 83]], wall: ["tiles", 141], hue: 160 },
  { name: "OLTRE L'HYPE", plat: [["tiles", 12], ["tiles", 13], ["tiles", 15]], wall: ["ind", 75], hue: 0 },
];
const zoneOf = (n: number) => ZONES[Math.min(Math.floor(n / 100), ZONES.length - 1)];

const COMBO_NAMES: [number, string][] = [
  [70, "SINGOLARITA'"],
  [40, "AGI?!"],
  [25, "AGENTIC!!"],
  [15, "VIBE CODING!"],
  [10, "ASSURDO!"],
  [7, "ZERO SHOT!"],
  [4, "ONE SHOT!"],
];
const OVER_LINES = ["CONTEXT WINDOW ESAURITA", "HAI ALLUCINATO", "RATE LIMIT RAGGIUNTO", "BOLLA SCOPPIATA", "TOKEN FINITI"];
const TAGS = ["HYPE", "AI 4EVER", "GG", "TOKEN", "YOLO", "10X", "PROMPT", "BRO", "LLM", "VIBE", "DROP", "BOOM", "NO FUFFA", "SHIP IT"];

// ---------- canvas ----------
const canvas = document.getElementById("game") as HTMLCanvasElement;
const out = canvas.getContext("2d")!;
const buf = document.createElement("canvas");
const g = buf.getContext("2d")!;

let VW = 320;
let VH = 300;
let PX = 3;
let WALL = 18;
let LEFT = 18;
let RIGHT = 302;
let overlay: HTMLCanvasElement; // scanline + vignettatura, calcolate una volta

function layout() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  PX = Math.max(2, Math.min(Math.floor(h / 380), Math.floor(w / 190)));
  VH = Math.ceil(h / PX);
  VW = Math.ceil(w / PX);
  WALL = VW > 300 ? TS * 2 : TS;
  LEFT = WALL;
  RIGHT = VW - WALL;
  buf.width = VW;
  buf.height = VH;
  g.imageSmoothingEnabled = false;
  overlay = document.createElement("canvas");
  overlay.width = VW;
  overlay.height = VH;
  const o = overlay.getContext("2d")!;
  o.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < VH; y += 2) o.fillRect(0, y, VW, 1);
  const v = o.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.35, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.55)");
  o.fillStyle = v;
  o.fillRect(0, 0, VW, VH);
}

function fitCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
  canvas.style.width = `${VW * s}px`;
  canvas.style.height = `${VH * s}px`;
  nickForm.style.setProperty("--u", `${s}px`);
  formY = -1;
  canvas.width = Math.round(VW * s * dpr);
  canvas.height = Math.round(VH * s * dpr);
  out.imageSmoothingEnabled = false;
}
window.addEventListener("resize", () => {
  if (state === "title") {
    layout();
    reset();
  }
  fitCanvas();
});

// ---------- storage ----------
function loadBest(): number {
  try {
    return Number(localStorage.getItem("torre-hype-best") || 0);
  } catch {
    return 0;
  }
}
function saveBest(v: number) {
  try {
    localStorage.setItem("torre-hype-best", String(v));
  } catch {
    /* niente storage: pazienza */
  }
}

// ---------- nick + classifica ----------
const nickForm = document.getElementById("nick") as HTMLFormElement;
const nickInput = nickForm.querySelector("input")!;
nickInput.value = player().nick || "";
nickForm.addEventListener("submit", (e) => {
  e.preventDefault();
  setNick(nickInput.value);
  nickInput.blur();
  initAudio();
  startGame();
});
document.getElementById("skip")!.addEventListener("click", () => {
  nickInput.value = player().nick || "";
  initAudio();
  startGame();
});
let lb: Board | null = null;
let lbState: "idle" | "loading" | "ok" | "off" = "idle";
function showForm(on: boolean) {
  if (!on && nickForm.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  nickForm.hidden = !on;
  if (on && !isTouch && !matchMedia("(pointer: coarse)").matches) setTimeout(() => nickInput.focus(), 0);
}
// il form segue il titolo: parte subito sotto l'ultima riga disegnata
let formY = -1;
function placeForm(y: number) {
  if (y === formY) return;
  formY = y;
  const r = canvas.getBoundingClientRect();
  nickForm.style.top = `${r.top + (y * r.height) / VH}px`;
}
function toTitle() {
  state = "title";
  anyPress = false;
  nickInput.value = player().nick || "";
  showForm(true);
}

// ---------- input ----------
const keys = new Set<string>();
let jumpQueued = false;
let anyPress = false;
const touch = { left: false, right: false, jump: false };
let isTouch = false;
const JUMP_KEYS = [" ", "arrowup", "w", "z"];

window.addEventListener("keydown", (e) => {
  if (!nickForm.hidden && nickForm.contains(e.target as Node)) return; // si sta scrivendo il nick
  if (e.key === "Escape" && state === "over" && overDelay <= 0) {
    toTitle();
    return;
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (JUMP_KEYS.includes(k)) jumpQueued = true;
  if (k === "m") toggleMute();
  if (k === "p" && state === "play") paused = !paused;
  anyPress = true;
  initAudio();
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

function readTouches(list: TouchList) {
  const rect = canvas.getBoundingClientRect();
  const was = touch.jump;
  touch.left = touch.right = touch.jump = false;
  for (const t of Array.from(list)) {
    const x = (t.clientX - rect.left) / rect.width;
    if (x < 0.28) touch.left = true;
    else if (x < 0.56) touch.right = true;
    else touch.jump = true;
  }
  if (touch.jump && !was) jumpQueued = true;
}
for (const ev of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
  canvas.addEventListener(
    ev,
    (e) => {
      e.preventDefault();
      isTouch = true;
      if (ev === "touchstart") {
        anyPress = true;
        initAudio();
      }
      readTouches(e.touches);
    },
    { passive: false },
  );
}
canvas.addEventListener("mousedown", () => {
  anyPress = true;
  initAudio();
});

const leftDown = () => keys.has("arrowleft") || keys.has("a") || touch.left;
const rightDown = () => keys.has("arrowright") || keys.has("d") || touch.right;
const jumpHeld = () => JUMP_KEYS.some((k) => keys.has(k)) || touch.jump;

// ---------- mondo ----------
type Plat = { n: number; x: number; tiles: number; glitch: boolean; gone: number; gpu: boolean; coins: number[]; dir: number; flash: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; grav: number };
type Popup = { text: string; sub: string; t: number; hue: number; big: boolean };
type Ring = { x: number; y: number; t: number; color: string };
type Ghost = { x: number; y: number; frame: FrameName; face: number; spin: number; sx: number; sy: number; c: number; t: number };

let state: "title" | "play" | "over" = "title";
let paused = false;
let plats: Plat[] = [];
let particles: Particle[] = [];
let popups: Popup[] = [];
let rings: Ring[] = [];
let ghosts: Ghost[] = [];

const p = {
  x: 0, y: 0, vx: 0, vy: 0, ground: true, floor: 0, face: 1, run: 0, spin: 0, coyote: 0,
  sx: 1, sy: 1, // squash & stretch
};

let camY = 0;
let scrollSpeed = 0;
let level = 0;
let levelTimer = 0;
// campanella: ogni "giorno" (DAY_LEN s) suona e la torre accelera; al terzo giorno si rompe
const DAY_LEN = 30;
const DAY_SPEED = [0.7, 1.3, 1.9, 2.6].map((v) => v * FS);
let day = 0;
let bellSwing = 0;
let bellBroken = false;
let maxFloor = 0;
let score = 0;
let coins = 0;
let best = loadBest();
let combo = { jumps: 0, floors: 0, timer: 0 };
let bestCombo = 0;
let gpuTimer = 0;
let shake = 0;
let flash = 0;
let flashColor = "#ffffff";
let overLine = OVER_LINES[0];
let clock = 0;
let lastLandFloor = 0;
let hurryFlash = 0;
let overDelay = 0;
let ghostTick = 0;
let bounceTimer = 0;

const floorY = (n: number) => -n * FS;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const playTiles = () => Math.floor((RIGHT - LEFT) / TS);
// numero pseudo-casuale stabile per elementi di sfondo
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------- generatore delle piattaforme ----------
// Difficoltà d da 0 a 1 che cresce dolce con i piani (piano 100 ≈ 0.28, 300 ≈ 0.63, 500 ≈ 0.81).
// Larghezza: all'inizio piattaforme ampie, salendo sempre più strette.
// Ogni blocco da 10 piani usa uno schema; gli schemi difficili diventano più probabili salendo,
// e la distanza laterale media tra un piano e il successivo cresce con d.
type Pattern = "colonna" | "scala" | "zigzag" | "sparso" | "stretto";
const gen = { prevC: 0, pattern: "colonna" as Pattern, dir: 1, side: 1 };
const diff = (n: number) => 1 - Math.exp(-n / 300);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function choosePattern(n: number): Pattern {
  const d = diff(n);
  if (n % 100 < 10) return "colonna"; // dopo ogni traguardo, un attimo di respiro
  const w: [Pattern, number][] = [
    ["colonna", lerp(4, 0.4, d)],
    ["scala", lerp(2, 2.5, d)],
    ["sparso", lerp(2, 3, d)],
    ["zigzag", lerp(0.3, 3, d)],
    ["stretto", lerp(0, 2.5, d)],
  ];
  let r = Math.random() * w.reduce((t, [, v]) => t + v, 0);
  for (const [k, v] of w) if ((r -= v) <= 0) return k;
  return "sparso";
}

function makePlat(n: number): Plat {
  const base = { glitch: false, gone: 0, gpu: false, coins: [] as number[], dir: 0, flash: 0 };
  const PT = playTiles();
  const span = RIGHT - LEFT;
  if (n % 100 === 0) {
    gen.prevC = (LEFT + RIGHT) / 2;
    return { ...base, n, x: LEFT, tiles: PT };
  }
  if (n % 10 === 1) {
    gen.pattern = choosePattern(n);
    gen.dir = Math.random() < 0.5 ? -1 : 1;
  }
  const d = diff(n);
  const pat = gen.pattern;

  const widthMul = pat === "stretto" ? 0.65 : 1;
  const minT = d < 0.35 ? 3 : 2;
  // larghezza in tile assoluti (non in % della torre: sugli schermi larghi verrebbero enormi)
  // minimo: 7 tile fissi nei primi 50 piani, poi scende verso 2. Massimo: da 16 a 4.
  // Distribuzione sbilanciata verso il minimo, con ogni tanto qualcuna bella larga.
  const d50 = diff(50);
  const lo = n < 50 ? 7 : lerp(7, 2, (d - d50) / (1 - d50));
  const hi = Math.max(lo + 1, lerp(16, 4, d));
  const raw = (lo + (hi - lo) * Math.pow(Math.random(), 1.6)) * (n < 50 ? 1 : widthMul);
  const tiles = Math.max(minT, Math.min(Math.round(PT * 0.6), Math.round(raw)));
  const w = tiles * TS;

  // centro: dipende dallo schema e dalla distanza laterale media, che cresce con d
  const reach = span - w;
  let c = gen.prevC;
  switch (pat) {
    case "colonna":
      c += rand(-0.08, 0.08) * span;
      break;
    case "scala": {
      const step = lerp(0.1, 0.24, d) * span;
      if (c + gen.dir * step > RIGHT - w / 2 || c + gen.dir * step < LEFT + w / 2) gen.dir = -gen.dir;
      c += gen.dir * step;
      break;
    }
    case "zigzag":
      gen.side = -gen.side;
      c = gen.side > 0 ? RIGHT - w / 2 - rand(0, lerp(0.25, 0.05, d)) * reach : LEFT + w / 2 + rand(0, lerp(0.25, 0.05, d)) * reach;
      break;
    case "sparso":
    case "stretto": {
      const dx = rand(lerp(0.1, 0.3, d), lerp(0.35, 0.75, d)) * span;
      const sign = Math.random() < 0.5 ? -1 : 1;
      c += sign * dx;
      if (c > RIGHT - w / 2 || c < LEFT + w / 2) c -= 2 * sign * dx; // rimbalza dentro la torre
      break;
    }
  }
  c = Math.max(LEFT + w / 2, Math.min(RIGHT - w / 2, c));
  const x = LEFT + Math.round((c - w / 2 - LEFT) / TS) * TS;
  gen.prevC = x + w / 2;

  const glitch = n > 150 && pat !== "colonna" && Math.random() < Math.min(0.06 + (n - 150) * 0.0006, 0.25);
  const gpu = !glitch && n > 20 && Math.random() < 0.035;
  const cs: number[] = [];
  if (!glitch && !gpu && n > 2 && Math.random() < 0.2) {
    const k = 1 + Math.floor(Math.random() * Math.min(3, tiles));
    for (let i = 0; i < k; i++) cs.push(x + (i + 0.5) * TS + (tiles - k) * TS * 0.5);
  }
  return { ...base, n, x, tiles, glitch, gpu, coins: cs, dir: Math.random() < 0.5 ? -1 : 1 };
}

function reset() {
  plats = [];
  Object.assign(gen, { prevC: (LEFT + RIGHT) / 2, pattern: "colonna", dir: 1, side: 1 });
  for (let n = 0; n < Math.ceil(VH / FS) + 4; n++) plats.push(makePlat(n));
  particles = [];
  popups = [];
  rings = [];
  ghosts = [];
  Object.assign(p, { x: (LEFT + RIGHT) / 2, y: 0, vx: 0, vy: 0, ground: true, floor: 0, face: 1, run: 0, spin: 0, coyote: 0, sx: 1, sy: 1 });
  camY = -VH + TS * 2.5;
  scrollSpeed = 0;
  level = 0;
  levelTimer = 0;
  day = 0;
  bellSwing = 0;
  bellBroken = false;
  maxFloor = 0;
  score = 0;
  coins = 0;
  combo = { jumps: 0, floors: 0, timer: 0 };
  bestCombo = 0;
  gpuTimer = 0;
  lastLandFloor = 0;
  hurryFlash = 0;
  flash = 0;
  bounceTimer = 0;
  setIntensity(0);
}

function burst(x: number, y: number, colors: string[] | string, count: number, speed = 120, grav = 500, size = 2) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const s = rand(speed * 0.3, speed);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3, life: 0, max: rand(0.35, 0.9),
      color: Array.isArray(colors) ? pick(colors) : colors, size: Math.random() < 0.3 ? size + 1 : size, grav,
    });
  }
}
function dust(x: number, y: number, dir: number, n = 5) {
  for (let i = 0; i < n; i++)
    particles.push({ x: x + rand(-4, 4), y: y - rand(0, 3), vx: -dir * rand(20, 70), vy: -rand(10, 40), life: 0, max: rand(0.25, 0.45), color: "#d8d0ff", size: 2, grav: 60 });
}

function endCombo() {
  if (combo.jumps >= 2 && combo.floors >= 4) {
    const bonus = combo.floors * combo.floors;
    score += bonus;
    bestCombo = Math.max(bestCombo, combo.floors);
    const name = COMBO_NAMES.find(([min]) => combo.floors >= min)![1];
    popups.push({ text: name, sub: `${combo.floors} PIANI  +${bonus}`, t: 0, hue: zoneOf(p.floor).hue, big: combo.floors >= 10 });
    sfx.comboEnd(combo.floors);
    const power = Math.min(1, combo.floors / 30);
    shake = 0.25 + power * 0.5;
    flash = 0.15 + power * 0.25;
    flashColor = NEON[combo.floors % NEON.length];
    burst(p.x, p.y - PH / 2, NEON, 30 + combo.floors * 3, 200 + power * 200, 300, 3);
    rings.push({ x: p.x, y: p.y - PH / 2, t: 0, color: flashColor });
  }
  combo = { jumps: 0, floors: 0, timer: 0 };
}

function startGame() {
  showForm(false);
  anyPress = false;
  jumpQueued = false;
  sfx.select();
  reset();
  state = "play";
  startMusic();
}

function gameOver() {
  state = "over";
  endCombo();
  overLine = pick(OVER_LINES);
  if (score > best) {
    best = score;
    saveBest(best);
  }
  lb = null;
  lbState = "loading";
  const run = score > 0 ? submit(score, maxFloor, bestCombo) : Promise.resolve(null);
  run
    .then(() => board(5))
    .then((b) => {
      lb = b;
      lbState = b ? "ok" : "off";
    });
  sfx.over();
  stopMusic();
  anyPress = false;
  overDelay = 0.8;
  flash = 0.4;
  flashColor = "#ff2b4a";
}

// ---------- update ----------
function update(dt: number) {
  clock += dt;
  updateFx(dt);
  if (state === "title") {
    if (anyPress) startGame(); // tocco/tasto sulla canvas: si gioca col nick che c'è
    return;
  }
  if (state === "over") {
    overDelay -= dt;
    if (overDelay > 0) anyPress = false;
    else if (anyPress) startGame();
    return;
  }
  if (paused) return;
  anyPress = false;

  // movimento: "viscoso" da fermo, poi con la velocità si scioglie
  const dir = (rightDown() ? 1 : 0) - (leftDown() ? 1 : 0);
  const speed0 = Math.min(1, Math.abs(p.vx) / MAX_VX);
  if (dir !== 0) {
    const sameWay = Math.sign(p.vx) === dir || p.vx === 0;
    const grip = 0.7 + 0.3 * Math.pow(speed0, 0.6); // parte appena lento, poi accelera libero
    const acc = (p.ground ? ACC_GROUND : ACC_AIR) * (sameWay ? grip : TURN);
    p.vx += dir * acc * dt;
    if (p.face !== dir && p.ground && speed0 > 0.3) dust(p.x, p.y, -dir, 4);
    p.face = dir;
  } else if (p.ground) {
    // da veloce scivola di più
    const ice = zoneOf(p.floor).name.startsWith("AGI") ? 0.22 : 1;
    const f = FRICTION * ice * dt;
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
  }
  const maxV = MAX_VX * (gpuTimer > 0 ? 1.15 : 1);
  p.vx = Math.max(-maxV, Math.min(maxV, p.vx));
  const speed = Math.min(1, Math.abs(p.vx) / MAX_VX);

  // salto in rapporto alla velocità orizzontale. Tenendo premuto, risalta appena tocca terra.
  if (p.ground) p.coyote = 0.08;
  else p.coyote -= dt;
  if ((jumpQueued || (jumpHeld() && p.ground)) && p.coyote > 0) {
    const boost = gpuTimer > 0 ? 1.15 : 1;
    // da fermo ≈ 2 piani, piena corsa ≈ 4,5, subito dopo un rimbalzo sul muro ≈ 7
    const wallKick = bounceTimer > 0 ? 1.25 : 1;
    p.vy = -(795 + Math.pow(speed, 1.3) * 420) * boost * wallKick;
    if (wallKick > 1) {
      bounceTimer = 0;
      burst(p.x, p.y - PH / 2, NEON, 18, 180, 300);
      rings.push({ x: p.x, y: p.y - PH / 2, t: 0, color: "#ff2bd6" });
    }
    p.ground = false;
    p.coyote = 0;
    p.sx = 0.7;
    p.sy = 1.35;
    sfx.jump(speed);
    dust(p.x, p.y, Math.sign(p.vx) || 1, 6);
    if (speed > 0.7) burst(p.x, p.y, NEON, 10, 120, 300);
  }
  jumpQueued = false;

  // breve sospensione in cima all'arco, poi giù deciso
  p.vy += GRAV * (Math.abs(p.vy) < 110 && !p.ground ? 0.5 : 1) * dt;
  if (p.vy > 1400) p.vy = 1400;
  if (bounceTimer > 0) bounceTimer -= dt;

  let belt = 0;
  if (p.ground) {
    const under = plats.find((pl) => pl.n === p.floor);
    const z = zoneOf(p.floor);
    if (under && z.conveyor && under.n % 100 !== 0) belt = z.conveyor * under.dir;
  }

  const prevY = p.y;
  p.x += (p.vx + belt) * dt;
  p.y += p.vy * dt;

  // muri: rimbalzo se arrivi lanciato
  if (p.x - PW / 2 < LEFT || p.x + PW / 2 > RIGHT) {
    const side = p.x - PW / 2 < LEFT ? -1 : 1;
    p.x = side < 0 ? LEFT + PW / 2 : RIGHT - PW / 2;
    if (Math.abs(p.vx) > 110 && !p.ground) {
      p.vx = -Math.sign(p.vx) * Math.min(MAX_VX * 1.1, Math.abs(p.vx) * 1.05);
      p.vy -= 160; // il muro ti rilancia anche un po' in alto
      bounceTimer = 0.3; // e se salti subito dopo, super salto
      p.face = -side;
      p.sx = 0.6;
      p.sy = 1.2;
      sfx.bounce();
      burst(p.x + side * 8, p.y - PH / 2, ["#ffffff", "#22f3ff", "#ff2bd6"], 12, 150, 200);
      rings.push({ x: p.x + side * 8, y: p.y - PH / 2, t: 0, color: "#22f3ff" });
      shake = Math.max(shake, 0.12);
    } else p.vx = 0;
  }

  // atterraggi
  const wasGround = p.ground;
  const fallSpeed = p.vy;
  p.ground = false;
  if (p.vy >= 0) {
    for (const pl of plats) {
      if (pl.gone > 0.6) continue;
      const top = floorY(pl.n);
      const w = pl.tiles * TS;
      if (prevY <= top + 0.5 && p.y >= top && p.x + PW / 2 > pl.x + 2 && p.x - PW / 2 < pl.x + w - 2) {
        p.y = top;
        p.vy = 0;
        p.ground = true;
        if (!wasGround) land(pl, fallSpeed);
        if (pl.glitch && pl.gone === 0) {
          pl.gone = 0.0001;
          sfx.glitch();
        }
        if (pl.gpu) {
          pl.gpu = false;
          gpuTimer = 6;
          sfx.gpu();
          burst(p.x, p.y - PH / 2, ["#22f3ff", "#ffffff", "#9d4dff"], 40, 220, 200, 3);
          rings.push({ x: p.x, y: p.y - PH / 2, t: 0, color: "#22f3ff" });
          popups.push({ text: "GPU!", sub: "SALTI POTENZIATI", t: 0, hue: 190, big: false });
          flash = 0.2;
          flashColor = "#22f3ff";
        }
        break;
      }
    }
  }
  for (const pl of plats) if (pl.gone > 0) pl.gone += dt;

  // monete
  for (const pl of plats) {
    if (!pl.coins.length) continue;
    const cy = floorY(pl.n) - 12;
    pl.coins = pl.coins.filter((cx) => {
      if (Math.abs(cx - p.x) < 16 && Math.abs(cy - (p.y - PH / 2)) < PH / 2 + 6) {
        coins++;
        score += 5;
        sfx.land();
        burst(cx, cy, ["#ffe600", "#ffffff"], 8, 80, 300);
        return false;
      }
      return true;
    });
  }

  // animazione
  p.run += Math.abs(p.vx) * dt * 0.06;
  if (!p.ground && combo.jumps > 0 && Math.abs(p.vx) > 280) p.spin += dt * 14 * Math.sign(p.vx || 1);
  else p.spin = 0;
  p.sx += (1 - p.sx) * Math.min(1, dt * 12);
  p.sy += (1 - p.sy) * Math.min(1, dt * 12);

  // scia: sagome colorate quando corre forte o è in combo
  ghostTick += dt;
  if (ghostTick > 0.035) {
    ghostTick = 0;
    if (speed > 0.55 || combo.jumps > 0 || gpuTimer > 0)
      ghosts.push({ x: p.x, y: p.y, frame: playerFrame(), face: p.face, spin: p.spin, sx: p.sx, sy: p.sy, c: Math.floor(clock * 20) % TRAIL_COLORS.length, t: 0 });
  }
  // fiamme dai piedi in combo
  if (combo.jumps >= 2 && Math.random() < 0.7)
    particles.push({ x: p.x + rand(-6, 6), y: p.y - rand(0, 8), vx: rand(-20, 20), vy: rand(20, 60), life: 0, max: rand(0.2, 0.4), color: pick(["#ff7a00", "#ffe600", "#ff2b4a"]), size: 3, grav: -100 });

  if (combo.jumps > 0) {
    combo.timer -= dt;
    if (combo.timer <= 0) endCombo();
  }
  if (gpuTimer > 0) gpuTimer -= dt;

  // camera: autoscroll dopo il piano 5. La campanella scandisce i giorni: a ogni giorno suona e accelera,
  // al terzo si rompe e la velocità resta quella.
  if (maxFloor >= 5 && scrollSpeed === 0) scrollSpeed = DAY_SPEED[0];
  if (scrollSpeed > 0) {
    if (!bellBroken) {
      levelTimer += dt;
      if (levelTimer >= DAY_LEN) {
        levelTimer = 0;
        day++;
        level = day;
        scrollSpeed = DAY_SPEED[day];
        setIntensity(day * 2);
        bellSwing = 1;
        hurryFlash = 2.2;
        if (day < 3) {
          sfx.bell(day);
          popups.push({ text: `GIORNO ${day + 1}`, sub: "DLIN DLON! L'HYPE ACCELERA", t: 0, hue: 45, big: true });
        } else {
          bellBroken = true;
          sfx.bellBreak();
          const [bx, by] = bellPos();
          burst(bx, by + camY, ["#ffd23f", "#b8860b", "#ffffff", "#ff7a00"], 70, 260, 600, 3);
          rings.push({ x: bx, y: by + camY, t: 0, color: "#ffd23f" });
          popups.push({ text: "CAMPANELLA ROTTA!", sub: "VELOCITA' MASSIMA, PER SEMPRE", t: 0, hue: 0, big: true });
          shake = 0.6;
          flash = 0.35;
          flashColor = "#ffd23f";
        }
      }
    }
    camY -= scrollSpeed * dt;
  }
  // camera: segue il piano su cui sei atterrato (tenuto in basso nello schermo, così un salto mancato
  // ti riporta giù senza morire) e insegue il salto solo se sali oltre il 20% in alto
  if (p.ground) {
    const target = floorY(p.floor) - VH * 0.62;
    if (target < camY) camY += (target - camY) * Math.min(1, dt * 5);
  }
  // ...ma senza mai spingere fuori dal fondo il piano da cui sei partito: con lo schermo basso
  // (embed di itch, portatili) un salto pieno dal piano terra altrimenti ti faceva morire ricadendo
  if (p.y - PH < camY + VH * 0.2) camY = Math.max(p.y - PH - VH * 0.2, floorY(p.floor) + 24 - VH);

  const topFloor = Math.floor(-camY / FS) + 2;
  while (plats[plats.length - 1].n < topFloor) plats.push(makePlat(plats[plats.length - 1].n + 1));
  plats = plats.filter((pl) => floorY(pl.n) < camY + VH + 120);

  if (p.y - PH > camY + VH) gameOver();
  if (hurryFlash > 0) hurryFlash -= dt;
}

function updateFx(dt: number) {
  if (shake > 0) shake -= dt;
  if (flash > 0) flash -= dt;
  for (const q of particles) {
    q.life += dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vy += q.grav * dt;
  }
  particles = particles.filter((q) => q.life < q.max);
  if (particles.length > 900) particles.splice(0, particles.length - 900);
  for (const pp of popups) pp.t += dt;
  popups = popups.filter((pp) => pp.t < 1.8);
  for (const r of rings) r.t += dt;
  rings = rings.filter((r) => r.t < 0.5);
  for (const gh of ghosts) gh.t += dt;
  ghosts = ghosts.filter((gh) => gh.t < 0.28);
  for (const pl of plats) if (pl.flash > 0) pl.flash -= dt;
  bellSwing *= Math.exp(-dt * 0.9);
}

function land(pl: Plat, fallSpeed: number) {
  const diff = pl.n - lastLandFloor;
  lastLandFloor = pl.n;
  sfx.land();
  const hard = Math.min(1, fallSpeed / 1100);
  p.sx = 1 + 0.45 * hard;
  p.sy = 1 - 0.35 * hard;
  pl.flash = 0.15;
  dust(p.x - 6, p.y, -1, 3);
  dust(p.x + 6, p.y, 1, 3);
  if (pl.n > maxFloor) {
    score += (pl.n - maxFloor) * 10;
    maxFloor = pl.n;
    if (pl.n % 100 === 0 && pl.n > 0) {
      const z = zoneOf(pl.n);
      popups.push({ text: z.name, sub: `PIANO ${pl.n}`, t: 0, hue: z.hue, big: true });
      burst(p.x, p.y, NEON, 60, 300, 300, 3);
      flash = 0.35;
      flashColor = hue(z.hue);
    }
  }
  p.floor = pl.n;
  if (diff >= 2) {
    combo.jumps++;
    combo.floors += diff;
    combo.timer = 3;
    if (combo.jumps >= 2) {
      sfx.combo(combo.jumps);
      rings.push({ x: p.x, y: p.y, t: 0, color: NEON[combo.jumps % NEON.length] });
    }
  } else if (combo.jumps > 0) endCombo();
}

// ---------- draw helpers ----------
function tile([sheet, idx]: TileRef, x: number, y: number) {
  const s = SHEET[sheet];
  if (!s.img.complete) return;
  const sx = (idx % s.cols) * s.ts;
  const sy = Math.floor(idx / s.cols) * s.ts;
  g.drawImage(s.img, sx, sy, s.ts, s.ts, Math.round(x), Math.round(y), s.ts, s.ts);
}

function text(str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", outline = "#0a0014") {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = "top";
  g.fillStyle = outline;
  const o = size >= 16 ? 2 : 1;
  for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o], [o, o], [-o, o], [o, -o], [-o, -o], [o + 1, o + 1]])
    g.fillText(str, Math.round(x) + dx, Math.round(y) + dy);
  g.fillStyle = color;
  g.fillText(str, Math.round(x), Math.round(y));
}

// testo con aberrazione cromatica (rosso/ciano sfasati)
function chromaText(str: string, x: number, y: number, size: number, color: string, spread = 2) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "top";
  g.globalCompositeOperation = "lighter";
  g.fillStyle = "rgba(255,0,80,0.8)";
  g.fillText(str, Math.round(x - spread), Math.round(y));
  g.fillStyle = "rgba(0,240,255,0.8)";
  g.fillText(str, Math.round(x + spread), Math.round(y));
  g.globalCompositeOperation = "source-over";
  text(str, x, y, size, color, "center");
}

// testo arcobaleno lettera per lettera, che ondeggia
function rainbowText(str: string, x: number, y: number, size: number, h0: number, wave = 2) {
  g.font = `${size}px ${FONT}`;
  const w = g.measureText(str).width;
  let cx = x - w / 2;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const cw = g.measureText(ch).width;
    const dy = Math.sin(clock * 8 + i * 0.7) * wave;
    text(ch, cx, y + dy, size, hue(h0 + i * 24 + clock * 200), "left");
    cx += cw;
  }
}

// raggi da discoteca che ruotano dietro a qualcosa
function rays(x: number, y: number, r: number, count: number, h0: number, alpha: number) {
  g.save();
  g.translate(x, y);
  g.rotate(clock * 1.2);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    g.fillStyle = hue(h0 + i * (360 / count), 55).replace(")", ` / ${alpha})`);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r);
    g.lineTo(Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r);
    g.fill();
  }
  g.restore();
}

// ---------- draw: sfondo ----------
function drawBackground() {
  const z = zoneOf(Math.max(0, Math.floor(-(camY + VH / 2) / FS)));
  const b = beat();
  const pump = Math.pow(1 - b, 3); // picco sul beat
  // cielo notturno
  const grad = g.createLinearGradient(0, 0, 0, VH);
  grad.addColorStop(0, `hsl(${z.hue + 250} 70% 6%)`);
  grad.addColorStop(0.6, `hsl(${z.hue + 280} 75% 12%)`);
  grad.addColorStop(1, `hsl(${z.hue} 80% ${16 + pump * 6}%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, VW, VH);

  // stelle che brillano (parallasse lenta)
  for (let i = 0; i < 70; i++) {
    const sx = hash(i) * VW;
    const sy = ((((hash(i + 99) * (VH + 200) - camY * 0.15) % (VH + 200)) + VH + 200) % (VH + 200)) - 100;
    const tw = Math.sin(clock * (2 + hash(i + 7) * 4) + i) > 0.6;
    g.fillStyle = tw ? "#ffffff" : "rgba(255,255,255,0.35)";
    g.fillRect(Math.round(sx), Math.round(sy), tw && hash(i + 3) > 0.7 ? 2 : 1, 1);
  }

  // fasci di luce da discoteca dal basso
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const baseX = (i + 0.5) * (VW / 4);
    const ang = Math.sin(clock * (0.6 + i * 0.17) + i * 2) * 0.6 - Math.PI / 2;
    const len = VH * 1.3;
    const spread = 0.09;
    const col = hue(z.hue + i * 90 + clock * 30, 55);
    g.fillStyle = col.replace(")", ` / ${0.07 + pump * 0.06})`);
    g.beginPath();
    g.moveTo(baseX, VH + 10);
    g.lineTo(baseX + Math.cos(ang - spread) * len, VH + Math.sin(ang - spread) * len);
    g.lineTo(baseX + Math.cos(ang + spread) * len, VH + Math.sin(ang + spread) * len);
    g.fill();
  }
  g.restore();

  // griglia synth in prospettiva che scorre (vicino al piano terra), poi solo linee orizzontali
  const gy = Math.round(-camY * 0.6 + VH * 0.62);
  if (gy < VH) {
    g.strokeStyle = hue(z.hue + 300, 60).replace(")", " / 0.55)");
    g.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      const t = (i + ((clock * 2) % 1)) / 10;
      const y = gy + Math.pow(t, 2) * (VH - gy + 40);
      g.beginPath();
      g.moveTo(0, Math.round(y) + 0.5);
      g.lineTo(VW, Math.round(y) + 0.5);
      g.stroke();
    }
    for (let i = -12; i <= 12; i++) {
      g.beginPath();
      g.moveTo(VW / 2 + i * 8, gy);
      g.lineTo(VW / 2 + i * 70, VH + 40);
      g.stroke();
    }
    // sole al tramonto a strisce
    const sr = Math.min(VW, VH) * 0.22;
    const sg = g.createLinearGradient(0, gy - sr * 2, 0, gy);
    sg.addColorStop(0, "#ffe600");
    sg.addColorStop(1, "#ff2bd6");
    g.fillStyle = sg;
    g.save();
    g.beginPath();
    g.rect(0, gy - sr * 2, VW, sr * 2);
    g.clip();
    g.beginPath();
    g.arc(VW / 2, gy, sr * 1.4, Math.PI, 0);
    g.fill();
    g.fillStyle = `hsl(${z.hue + 280} 75% 12%)`;
    for (let k = 0; k < 6; k++) g.fillRect(0, gy - k * k * 2.2 - 3, VW, 1 + k * 0.6);
    g.restore();
  }

  // graffiti e insegne fluttuanti in parallasse
  const seg = 140;
  const par = 0.55;
  const first = Math.floor((camY * par) / seg) - 1;
  for (let s = first; s < first + Math.ceil(VH / seg) + 3; s++) {
    if (s > 2) continue; // solo sopra il piano terra
    const h1 = hash(s * 3.1);
    const word = TAGS[Math.floor(hash(s * 7.7) * TAGS.length)];
    const y = s * seg - camY * par + h1 * 40;
    const x = LEFT + 10 + hash(s * 5.3) * Math.max(10, RIGHT - LEFT - 120);
    const col = NEON[Math.floor(hash(s * 2.2) * NEON.length)];
    const flicker = Math.sin(clock * 20 + s) > -0.85;
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.rotate((hash(s * 9.1) - 0.5) * 0.3);
    g.globalAlpha = flicker ? 0.28 : 0.1;
    g.font = `${hash(s) > 0.5 ? 16 : 8}px ${FONT}`;
    g.textBaseline = "top";
    g.fillStyle = col;
    g.fillText(word, 0, 0);
    // colature di vernice
    const w = g.measureText(word).width;
    for (let d = 0; d < 4; d++) {
      const dx = hash(s * 11 + d) * w;
      g.fillRect(Math.round(dx), 10, 1, 3 + Math.floor(hash(s * 13 + d) * 10));
    }
    g.restore();
  }
}

function drawWalls() {
  const z = zoneOf(p.floor);
  const b = beat();
  const pump = Math.pow(1 - b, 3);
  const start = Math.floor(camY / TS) * TS;
  for (let y = start; y < camY + VH + TS; y += TS) {
    for (let c = 0; c < WALL / TS; c++) {
      tile(z.wall, c * TS, y - camY);
      tile(z.wall, RIGHT + c * TS, y - camY);
    }
  }
  // velo scuro colorato sopra i muri
  g.fillStyle = `hsl(${z.hue + 260} 60% 8% / 0.55)`;
  g.fillRect(0, 0, LEFT, VH);
  g.fillRect(RIGHT, 0, VW - RIGHT, VH);

  // casse che pompano sul beat, una ogni ~160 px
  const spk = 160;
  const s0 = Math.floor(camY / spk) - 1;
  for (let s = s0; s < s0 + Math.ceil(VH / spk) + 3; s++) {
    const y = s * spk - camY + 30;
    for (const side of [0, 1]) {
      const cx = side === 0 ? LEFT / 2 : RIGHT + (VW - RIGHT) / 2;
      const r = Math.min(WALL / 2 - 3, 12);
      g.fillStyle = "#111";
      g.fillRect(Math.round(cx - r - 2), Math.round(y - r * 2 - 4), r * 2 + 4, r * 4 + 8);
      g.fillStyle = "#333";
      g.beginPath();
      g.arc(cx, y - r, r * 0.45, 0, Math.PI * 2);
      g.fill();
      const rr = r * (0.75 + pump * 0.25);
      g.fillStyle = "#222";
      g.beginPath();
      g.arc(cx, y + r * 0.8, rr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = hue(z.hue + s * 40 + clock * 60, 55);
      g.beginPath();
      g.arc(cx, y + r * 0.8, rr * 0.35, 0, Math.PI * 2);
      g.fill();
    }
  }

  // tubi al neon sul bordo interno, con luci che corrono
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const x of [LEFT - 2, RIGHT + 1]) {
    g.fillStyle = hue(z.hue + clock * 40, 60).replace(")", ` / ${0.35 + pump * 0.4})`);
    g.fillRect(x - 1, 0, 3, VH);
    g.fillStyle = "#ffffff";
    g.fillRect(x, 0, 1, VH);
    for (let k = 0; k < 6; k++) {
      const yy = ((clock * 260 + k * (VH / 6) + (x > VW / 2 ? VH / 12 : 0) - camY) % VH + VH) % VH;
      g.fillStyle = NEON[k % NEON.length];
      g.fillRect(x - 1, Math.round(yy), 3, 8);
    }
  }
  g.restore();
}

function drawPlats() {
  const b = beat();
  const pump = Math.pow(1 - b, 3);
  for (const pl of plats) {
    const y = floorY(pl.n) - camY;
    if (y < -40 || y > VH + 20) continue;
    const z = zoneOf(pl.n);
    const w = pl.tiles * TS;
    if (pl.glitch) {
      if (pl.gone > 0.6) continue;
      const vis = pl.gone > 0 ? Math.floor(pl.gone * 20) % 2 === 0 : Math.floor(clock * 6 + pl.n) % 5 !== 0;
      if (!vis) continue;
      const j = Math.round(rand(-2, 2));
      for (let i = 0; i < pl.tiles; i++) tile(["ind", i === 0 ? 87 : i === pl.tiles - 1 ? 90 : 88], pl.x + i * TS + j, y);
      g.fillStyle = "rgba(255,0,80,0.3)";
      g.fillRect(pl.x - 2, y, w, TS);
      continue;
    }
    // alone al neon sotto la piattaforma
    g.save();
    g.globalCompositeOperation = "lighter";
    const glow = hue(z.hue + pl.n * 25 + clock * 50, 55);
    g.fillStyle = glow.replace(")", ` / ${0.18 + pump * 0.2})`);
    g.fillRect(pl.x - 3, y + TS - 2, w + 6, 6);
    g.fillStyle = glow.replace(")", " / 0.9)");
    g.fillRect(pl.x + 2, y + TS, w - 4, 1);
    g.restore();

    let set = z.plat;
    if (z.conveyor && pl.n % 100 !== 0 && Math.floor(clock * 8) % 2) set = [["ind", 84], ["ind", 85], ["ind", 86]];
    for (let i = 0; i < pl.tiles; i++) tile(set[i === 0 ? 0 : i === pl.tiles - 1 ? 2 : 1], pl.x + i * TS, y);
    if (pl.flash > 0) {
      g.fillStyle = `rgba(255,255,255,${pl.flash * 4})`;
      g.fillRect(pl.x, y, w, TS);
    }
    if (pl.n % 10 === 0) {
      if (pl.n % 100 === 0) {
        rainbowText(pl.n === 0 ? "PIANO TERRA" : `PIANO ${pl.n} ${z.name}`, VW / 2, y + 5, 8, z.hue, 1);
      } else {
        tile(["tiles", 86], pl.x + 2, y - TS);
        text(String(pl.n), pl.x + 11, y - TS + 4, 8, "#ffe600", "center");
      }
    }
    if (pl.gpu) {
      const bob = Math.round(Math.sin(clock * 4 + pl.n) * 2);
      const gx = pl.x + w / 2;
      g.save();
      g.globalCompositeOperation = "lighter";
      g.fillStyle = "rgba(34,243,255,0.25)";
      g.beginPath();
      g.arc(gx, y - TS + 5 + bob, 14 + pump * 3, 0, Math.PI * 2);
      g.fill();
      g.restore();
      tile(["tiles", 67], gx - 9, y - TS - 4 + bob);
      text("GPU", gx, y - TS - 15 + bob, 8, "#22f3ff", "center");
    }
    for (const cx of pl.coins) {
      const yy = y - TS - 2 + Math.round(Math.sin(clock * 5 + cx) * 2);
      tile(["tiles", Math.floor(clock * 6 + cx) % 2 ? 151 : 152], cx - 9, yy);
    }
  }
}

function playerFrame(): FrameName {
  if (!p.ground) return p.vy < 0 ? "jump" : "fall";
  if (Math.abs(p.vx) > 10) return Math.floor(p.run) % 2 ? "run1" : "run2";
  return "idle";
}

function drawSprite(spr: HTMLCanvasElement, x: number, y: number, spin: number, sx: number, sy: number, scale = ZOOM) {
  const w = SPRITE_W * scale;
  const h = SPRITE_H * scale;
  g.save();
  g.translate(Math.round(x), Math.round(y));
  g.scale(sx, sy);
  g.translate(0, -h / 2);
  if (spin) g.rotate(spin);
  g.drawImage(spr, -w / 2, -h / 2, w, h);
  g.restore();
}

function drawPlayer() {
  // scie
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const gh of ghosts) {
    g.globalAlpha = 0.55 * (1 - gh.t / 0.28);
    drawSprite(silhouettes[gh.frame][gh.c][gh.face < 0 ? 1 : 0], gh.x, gh.y - camY, gh.spin, gh.sx, gh.sy);
  }
  g.restore();
  g.globalAlpha = 1;
  // linee di velocità
  const speed = Math.abs(p.vx) / MAX_VX;
  if (speed > 0.7) {
    g.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 4; i++) {
      const ly = p.y - camY - rand(6, PH - 6);
      const len = rand(10, 26) * speed;
      g.fillRect(Math.round(p.x - Math.sign(p.vx) * rand(14, 30) - (p.vx > 0 ? len : 0)), Math.round(ly), Math.round(len), 1);
    }
  }
  // alone GPU
  if (gpuTimer > 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    g.fillStyle = `rgba(34,243,255,${0.18 + Math.sin(clock * 20) * 0.08})`;
    g.beginPath();
    g.arc(p.x, p.y - camY - PH / 2, PH * 0.75, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  drawSprite(sprites[playerFrame()][p.face < 0 ? 1 : 0], p.x, p.y - camY, p.spin, p.sx, p.sy);
}

function drawFx() {
  for (const q of particles) {
    if (q.life / q.max > 0.7 && Math.floor(q.life * 30) % 2) continue;
    g.fillStyle = q.color;
    g.fillRect(Math.round(q.x), Math.round(q.y - camY), q.size, q.size);
  }
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const r of rings) {
    const k = r.t / 0.5;
    g.strokeStyle = r.color;
    g.globalAlpha = 1 - k;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(r.x, r.y - camY, 6 + k * 60, 3 + k * 26, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1;
}

// ---------- HUD ----------
const bellPos = (): [number, number] => [LEFT + 18, 54];

// campanella nell'HUD: anello = tempo che manca al prossimo giorno, crepe a ogni giorno
function drawBell() {
  const [bx, by] = bellPos();
  const running = scrollSpeed > 0;
  const k = running && !bellBroken ? levelTimer / DAY_LEN : bellBroken ? 1 : 0;
  // anello del tempo
  g.lineWidth = 3;
  g.strokeStyle = "rgba(255,255,255,0.15)";
  g.beginPath();
  g.arc(bx, by, 15, 0, Math.PI * 2);
  g.stroke();
  if (!bellBroken) {
    g.strokeStyle = k > 0.85 && Math.floor(clock * 8) % 2 ? "#ff2b4a" : ["#b6ff00", "#ffe600", "#ff7a00"][day] ?? "#ff2b4a";
    g.beginPath();
    g.arc(bx, by, 15, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    g.stroke();
  }
  // la campanella che oscilla (più forte appena ha suonato, e trema quando sta per suonare)
  const tremble = running && !bellBroken && k > 0.85 ? Math.sin(clock * 40) * 0.08 : 0;
  const ang = Math.sin(clock * 12) * 0.55 * bellSwing + tremble;
  g.save();
  g.translate(Math.round(bx), Math.round(by - 9));
  g.rotate(ang);
  const gold = "#ffd23f";
  const dark = "#b8860b";
  g.fillStyle = dark;
  g.fillRect(-1, -2, 3, 3); // gancio
  if (!bellBroken) {
    // corpo
    g.fillStyle = gold;
    g.beginPath();
    g.moveTo(-3, 1);
    g.lineTo(3, 1);
    g.quadraticCurveTo(7, 3, 7, 12);
    g.lineTo(9, 15);
    g.lineTo(-9, 15);
    g.lineTo(-7, 12);
    g.quadraticCurveTo(-7, 3, -3, 1);
    g.fill();
    g.fillStyle = "#fff3a8";
    g.fillRect(-4, 4, 2, 6); // riflesso
    g.fillStyle = dark;
    g.fillRect(-9, 14, 18, 2); // bordo
    // batacchio
    g.fillStyle = "#8a5a00";
    g.beginPath();
    g.arc(Math.sin(clock * 12 + 1.2) * 3 * bellSwing, 17, 2, 0, Math.PI * 2);
    g.fill();
    // crepe
    g.strokeStyle = "#3a2000";
    g.lineWidth = 1;
    if (day >= 1) {
      g.beginPath();
      g.moveTo(2, 2);
      g.lineTo(0, 6);
      g.lineTo(3, 9);
      g.lineTo(1, 14);
      g.stroke();
    }
    if (day >= 2) {
      g.beginPath();
      g.moveTo(-5, 7);
      g.lineTo(-2, 10);
      g.lineTo(-4, 14);
      g.moveTo(5, 5);
      g.lineTo(7, 9);
      g.stroke();
    }
  } else {
    // resta solo un moncone storto
    g.fillStyle = gold;
    g.beginPath();
    g.moveTo(-3, 1);
    g.lineTo(3, 1);
    g.lineTo(6, 6);
    g.lineTo(2, 4);
    g.lineTo(0, 8);
    g.lineTo(-3, 5);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
  }
  g.restore();
  text(bellBroken ? "ROTTA" : `G${Math.min(day + 1, 3)}/3`, bx + 21, by - 4, 8, bellBroken ? "#ff2b4a" : "#ffffff", "left");
}

function drawHud() {
  const z = zoneOf(p.floor);
  const pump = Math.pow(1 - beat(), 3);
  g.fillStyle = "rgba(10,0,20,0.8)";
  g.fillRect(0, 0, VW, 26);
  g.fillStyle = hue(z.hue + clock * 60, 55);
  g.fillRect(0, 26, VW, 1);
  text(`PIANO ${maxFloor}`, 6, 5, 8, "#ffffff");
  text(`${score}`, VW - 6, 5, 8, "#ffe600", "right");
  rainbowText(z.name, VW / 2, 15, 8, z.hue, 0);
  if (VW > 260) text(`$${coins}`, VW - 6, 15, 8, "#b6ff00", "right");
  drawBell();

  if (combo.jumps > 0) {
    const bw = VW - 12;
    g.fillStyle = "#1a0026";
    g.fillRect(6, 30, bw, 5);
    const fill = Math.round(bw * Math.max(0, combo.timer / 3));
    const cg = g.createLinearGradient(6, 0, 6 + bw, 0);
    cg.addColorStop(0, "#ff2bd6");
    cg.addColorStop(0.5, "#ffe600");
    cg.addColorStop(1, "#22f3ff");
    g.fillStyle = cg;
    g.fillRect(6, 30, fill, 5);
    if (combo.jumps >= 2) {
      const s = 1 + pump * 0.25;
      g.save();
      g.translate(VW / 2, 50);
      g.scale(s, s);
      chromaText(`COMBO x${combo.floors}`, 0, -8, combo.floors >= 10 ? 16 : 8, "#ffffff", 1 + pump * 2);
      g.restore();
    }
  }
  if (gpuTimer > 0) text(`GPU ${gpuTimer.toFixed(1)}`, LEFT + 4, VH - 12, 8, "#22f3ff");

  for (const pp of popups) {
    const k = pp.t / 1.8;
    if (k > 0.8 && Math.floor(pp.t * 20) % 2) continue;
    const pop = pp.t < 0.12 ? 0.4 + (pp.t / 0.12) * 0.9 : pp.t < 0.25 ? 1.3 - ((pp.t - 0.12) / 0.13) * 0.3 : 1;
    const y = Math.round(VH * 0.34 - k * 16);
    const size = pp.big && VW >= 300 ? 24 : 16;
    const small = VW < 260 && pp.text.length > 10;
    if (pp.big) rays(VW / 2, y + 8, Math.max(VW, VH), 14, pp.hue, 0.12 * (1 - k));
    g.save();
    g.translate(VW / 2, y);
    g.rotate(Math.sin(pp.t * 12) * 0.05 - 0.04);
    g.scale(pop, pop);
    chromaText(pp.text, 0, -size / 2, small ? 8 : size, hue(pp.hue + pp.t * 400, 62), 2 + Math.sin(pp.t * 30) * 1.5);
    g.restore();
    text(pp.sub, VW / 2, y + size / 2 + 8, 8, "#ffffff", "center");
  }
  if (hurryFlash > 0 && Math.floor(hurryFlash * 6) % 2 === 0) {
    g.strokeStyle = "#ff2b4a";
    g.lineWidth = 4;
    g.strokeRect(2, 2, VW - 4, VH - 4);
    g.fillStyle = "rgba(255,0,60,0.12)";
    g.fillRect(0, 0, VW, VH);
  }
  if (isTouch) {
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.fillRect(4, VH - 34, VW * 0.28 - 8, 30);
    g.fillRect(VW * 0.28 + 4, VH - 34, VW * 0.28 - 8, 30);
    g.fillRect(VW * 0.56 + 4, VH - 34, VW * 0.44 - 8, 30);
    text("<", VW * 0.14, VH - 23, 8, "#ffffff", "center");
    text(">", VW * 0.42, VH - 23, 8, "#ffffff", "center");
    text("SALTA", VW * 0.78, VH - 23, 8, "#ffffff", "center");
  }
  if (isMuted()) text("M:OFF", VW - 6, VH - 12, 8, "#ffffff", "right");
}

function drawWorld() {
  drawBackground();
  drawPlats();
  drawPlayer();
  drawFx();
  drawWalls();
}

function drawTitle() {
  drawWorld();
  g.fillStyle = "rgba(10,0,20,0.6)";
  g.fillRect(0, 0, VW, VH);
  const cx = VW / 2;
  const big = VW >= 300 ? 24 : 16;
  rays(cx, VH * 0.36, Math.max(VW, VH), 16, clock * 80, 0.1);
  let y = Math.round(VH * (VH < 440 ? 0.04 : 0.1)); // sotto c'è il form del nick
  chromaText("GIORNO 1/31", cx, y, 8, "#ffe600", 1);
  y += 20;
  rainbowText("LA TORRE", cx, y, big, clock * 120, 3);
  y += big + 10;
  rainbowText("DELL'HYPE", cx, y, big, clock * 120 + 180, 3);
  y += big + 18;
  // il personaggio che balla sul beat
  const b = beat();
  const bob = state === "title" && b > 0 ? Math.pow(1 - b, 2) * 10 : Math.abs(Math.sin(clock * 5)) * 10;
  const frame: FrameName = Math.floor(clock * 4) % 2 ? "jump" : "run1";
  const face = Math.floor(clock * 2) % 2 ? 1 : -1;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = 0.5;
  drawSprite(silhouettes[frame][Math.floor(clock * 10) % NEON.length][face < 0 ? 1 : 0], cx - 4, y + 72 - bob, 0, 1, 1, 3);
  g.restore();
  g.globalAlpha = 1;
  drawSprite(sprites[frame][face < 0 ? 1 : 0], cx, y + 72 - bob, 0, 1, 1, 3);
  y += 84;
  const lines = isTouch
    ? ["< > CORRI", "SALTA = SALTA", "PIU' CORRI, PIU' VOLI", "2+ PIANI = COMBO"]
    : VH < 400 // schermi bassi (embed itch 960x720): due righe in meno, il form del nick ci sta
      ? ["FRECCE CORRI  SPAZIO SALTA", "PIU' CORRI, PIU' VOLI", "2+ PIANI = COMBO  M AUDIO"]
      : ["FRECCE: CORRI", "SPAZIO: SALTA", "PIU' CORRI, PIU' VOLI", "2+ PIANI = COMBO", "M AUDIO  P PAUSA"];
  lines.forEach((l, i) => text(l, cx, y + i * 13, 8, "#e6e0ff", "center"));
  y += lines.length * 13 + 10;
  if (best > 0) text(`RECORD ${best}`, cx, y, 8, "#b6ff00", "center");
  placeForm(y + (best > 0 ? 16 : 2));
}

function drawOver() {
  g.fillStyle = "rgba(10,0,20,0.8)";
  g.fillRect(0, 0, VW, VH);
  const cx = VW / 2;
  let y = Math.round(VH * 0.18);
  // testo glitchato
  const gl = Math.random() < 0.15 ? rand(-4, 4) : 0;
  chromaText(overLine, cx + gl, y, 8, "#ff2b4a", 2);
  y += 20;
  chromaText("GAME OVER", cx, y, VW >= 300 ? 24 : 16, "#ffffff", 3 + Math.sin(clock * 20) * 2);
  y += 44;
  const rows: [string, string][] = [
    ["PIANO", String(maxFloor)],
    ["PUNTI", String(score)],
    ["MONETE", String(coins)],
    ["COMBO MAX", bestCombo ? String(bestCombo) : "-"],
    ["RECORD", String(best)],
  ];
  for (const [k, v] of rows) {
    text(k, cx - 6, y, 8, "#a89cc8", "right");
    text(v, cx + 6, y, 8, "#ffffff", "left");
    y += 14;
  }
  if (score >= best && score > 0) rainbowText("NUOVO RECORD!", cx, y + 8, 8, clock * 200, 2);
  if (overDelay <= 0 && Math.floor(clock * 2) % 2 === 0)
    text(isTouch ? "TOCCA PER RIPROVARE" : "PREMI UN TASTO", cx, y + 30, 8, "#ffffff", "center");
  if (!isTouch && overDelay <= 0) text("ESC: CAMBIA NOME", cx, y + 44, 8, "#a89cc8", "center");
  drawBoard(cx, y + 66);
}

function drawBoard(cx: number, y: number) {
  chromaText("CLASSIFICA", cx, y, 8, "#ff2bd6", 1);
  y += 16;
  if (lbState === "loading") return text("...", cx, y, 8, "#a89cc8", "center");
  if (lbState === "off" || !lb) return text("OFFLINE", cx, y, 8, "#a89cc8", "center");
  if (!lb.rows.length) return text("SEI IL PRIMO!", cx, y, 8, "#b6ff00", "center");
  const w = Math.min(VW - 40, 200);
  const row = (rank: number, who: string, pts: number, me: boolean) => {
    const c = me ? "#b6ff00" : "#e6e0ff";
    text(`${rank}.`, cx - w / 2, y, 8, c, "left");
    text(who, cx - w / 2 + 34, y, 8, c, "left");
    text(String(pts), cx + w / 2, y, 8, c, "right");
    y += 13;
  };
  for (const r of lb.rows) row(r.rank, r.me ? "TU" : `#${r.tag}`, r.score, !!r.me);
  if (lb.me?.rank && lb.me.rank > lb.rows.length) {
    text("...", cx, y - 4, 8, "#a89cc8", "center");
    y += 9;
    row(lb.me.rank, "TU", lb.me.score, true);
  }
  text(`${lb.total} GIOCATORI`, cx, y + 4, 8, "#a89cc8", "center");
}

function draw() {
  g.save();
  if (state === "title") drawTitle();
  else {
    if (shake > 0) {
      const m = Math.min(6, shake * 14);
      g.translate(Math.round(rand(-m, m)), Math.round(rand(-m, m)));
    }
    drawWorld();
    g.restore();
    g.save();
    drawHud();
    if (paused) {
      g.fillStyle = "rgba(10,0,20,0.7)";
      g.fillRect(0, 0, VW, VH);
      chromaText("PAUSA", VW / 2, VH / 2 - 8, 16, "#ffffff", 2);
    }
    if (state === "over") drawOver();
  }
  g.restore();
  if (flash > 0) {
    g.globalAlpha = Math.min(0.6, flash * 1.5);
    g.fillStyle = flashColor;
    g.fillRect(0, 0, VW, VH);
    g.globalAlpha = 1;
  }
  g.drawImage(overlay, 0, 0);
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.imageSmoothingEnabled = false;
  out.drawImage(buf, 0, 0, canvas.width, canvas.height);
}

// ---------- loop ----------
let last = performance.now();
let acc = 0;
const STEP = 1 / 120;
function frame(t: number) {
  acc += Math.min(0.1, (t - last) / 1000);
  last = t;
  while (acc >= STEP) {
    update(STEP);
    acc -= STEP;
  }
  draw();
  requestAnimationFrame(frame);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "play") paused = true;
});
layout();
fitCanvas();
reset();
showForm(true);
if (location.hostname === "localhost") Object.assign(window, { __die: gameOver }); // solo per i test in locale
requestAnimationFrame(frame);
