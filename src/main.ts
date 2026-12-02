import { beat, initAudio, isMuted, setIntensity, sfx, startMusic, stopMusic, toggleMute } from "./audio";
import { board, displayName, player, setNick, submit, type Board } from "./scores";
import { A, put, setRes, wOf, type FrameName, type Img } from "./art";

// Il gioco ragiona in pixel di gioco (VW x VH, la larghezza segue lo schermo: la torre si allarga fino ai bordi)
// e disegna direttamente sul canvas a piena risoluzione (scala R) con lo smussamento acceso.
// Stile: art toy piatto e matto (riferimento art/raw/ref), tutto colorato e che pompa a tempo.

// ---------- costanti di gioco (in pixel di gioco) ----------
const TS = 18; // misura di un "tile" (larghezze delle piattaforme e dei muri)
const FS = 60; // distanza tra i piani (≈ 6,5–7 piani visibili)
const GRAV = 2700; // salto piccolo ≈ 0,5 s in aria
const ACC_GROUND = 1080; // da fermo a velocità massima ≈ 0,5 s
const ACC_AIR = 710;
const MAX_VX = 430;
const TURN = 2.4; // inversione ≈ 0,17 s
const FRICTION = 3300; // frenata corta ≈ 0,13 s (sul ghiaccio dell'AGI molto meno)
const PW = 18; // larghezza collisioni del giocatore
const PH = 48; // altezza del giocatore
const HERO_K = 54 / 208; // pixel di gioco per pixel dello sprite (tutte le pose alla stessa scala)
const FONT = "'Lilita One', sans-serif";
const MARKER = "'Permanent Marker', cursive";
const FK = 1.45; // le misure dei testi erano in Press Start 2P: Lilita One va ingrandito
const INK = "#1b1020"; // contorni

const NEON = ["#ff3d8b", "#1fb6ff", "#7ed321", "#ffd60a", "#ff7a1a", "#8a5cff"];
const hue = (h: number, l = 60) => `hsl(${((h % 360) + 360) % 360} 100% ${l}%)`;

// sagome colorate del personaggio per le scie (tinte in cache da put)
const TRAIL_COLORS = NEON;

// Ogni 100 piani si sale di un livello di hype: cambia materiale e colore della serata.
type Zone = {
  name: string;
  plat: string; // colore delle bolle-piattaforma
  wall: string; // colore dei muri
  sky: [string, string]; // cielo, alto e basso
  hue: number; // tinta dominante di luci e scritte
  conveyor?: number;
};
const ZONES: Zone[] = [
  { name: "PROMPT", plat: "#ff5fa2", wall: "#7b3fe4", sky: ["#ffd6ea", "#ff8fc6"], hue: 320 },
  { name: "CHATBOT", plat: "#f4f7ff", wall: "#1f6fff", sky: ["#c8eeff", "#5cbcff"], hue: 200 },
  { name: "COPILOT", plat: "#ff8a1f", wall: "#22a04a", sky: ["#fff3c2", "#ffbe5c"], hue: 30 },
  { name: "AGENTI", plat: "#ffd21f", wall: "#e2324a", sky: ["#e2ffc0", "#8fdc4e"], hue: 75, conveyor: 80 },
  { name: "AGI (FORSE)", plat: "#c9f6ff", wall: "#3a3fb8", sky: ["#e6deff", "#9d8cff"], hue: 250 },
  { name: "OLTRE L'HYPE", plat: "#ff3b3b", wall: "#1b1020", sky: ["#2d0b45", "#ff4f7b"], hue: 340 },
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
const g = canvas.getContext("2d")!;

let VW = 320;
let VH = 300;
let PX = 3;
let R = 2; // pixel del canvas per pixel di gioco
let WALL = 18;
let LEFT = 18;
let RIGHT = 302;
let overlay: HTMLCanvasElement; // vignettatura leggera, calcolata una volta
const padHeight = () => {
  const el = document.getElementById("pad");
  return el && !el.hidden ? el.getBoundingClientRect().height : 0;
};

function layout() {
  const w = window.innerWidth;
  const h = window.innerHeight - padHeight();
  // Desktop: pixel di gioco interi (≥2 px CSS). Telefoni: scala libera, almeno ~300 px di gioco in larghezza e
  // ~520 in altezza, altrimenti la torre sembra zoomata e non si vede dove saltare.
  PX = hasPad ? Math.max(1, Math.min(h / 520, w / 300)) : Math.max(2, Math.min(Math.floor(h / 380), Math.floor(w / 190)));
  VH = Math.ceil(h / PX);
  VW = Math.ceil(w / PX);
  WALL = VW > 400 ? TS * 2 : TS;
  LEFT = WALL;
  RIGHT = VW - WALL;
  overlay = document.createElement("canvas");
  overlay.width = Math.ceil(VW / 4);
  overlay.height = Math.ceil(VH / 4);
  const o = overlay.getContext("2d")!;
  const ow = overlay.width;
  const oh = overlay.height;
  const v = o.createRadialGradient(ow / 2, oh / 2, Math.min(ow, oh) * 0.4, ow / 2, oh / 2, Math.max(ow, oh) * 0.75);
  v.addColorStop(0, "rgba(27,16,32,0)");
  v.addColorStop(1, "rgba(27,16,32,0.35)");
  o.fillStyle = v;
  o.fillRect(0, 0, ow, oh);
}

function fitCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const s = Math.min(window.innerWidth / VW, (window.innerHeight - padHeight()) / VH);
  canvas.style.width = `${VW * s}px`;
  canvas.style.height = `${VH * s}px`;
  nickForm.style.setProperty("--u", `${s}px`);
  formY = -1;
  // tetto di ~2,2 milioni di pixel: sui Retina grandi il CSS ingrandisce il resto
  const cap = Math.min(1, Math.sqrt(2.2e6 / (VW * s * dpr * VH * s * dpr)));
  R = s * dpr * cap;
  canvas.width = Math.round(VW * R);
  canvas.height = Math.round(VH * R);
  setRes(R);
  // pulsante audio nell'angolo in alto a destra del campo di gioco
  const r = canvas.getBoundingClientRect();
  const m = document.getElementById("mute");
  if (m) {
    m.style.width = m.style.height = `${22 * s}px`;
    m.style.left = `${r.left + (VW - 25) * s}px`;
    m.style.top = `${r.top + 2 * s}px`;
  }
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
function setBoard(b: Board | null) {
  lb = b;
  lbState = b ? "ok" : "off";
}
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
  if (k === "m") {
    toggleMute();
    showMute();
  }
  if (k === "p" && state === "play") paused = !paused;
  anyPress = true;
  initAudio();
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

// Su telefoni e tablet (puntatore "grosso") i comandi sono pulsanti veri in una barra sotto il campo di gioco:
// sinistra/destra sotto il pollice sinistro, SALTA grande sotto il destro, audio e schermo intero in mezzo.
// Altrimenti (touch su un portatile) restano le tre zone invisibili sul canvas.
const pad = document.getElementById("pad") as HTMLElement;
const hasPad = matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch"); // ?touch per provarla da desktop
if (hasPad) {
  isTouch = true;
  pad.hidden = false;
  document.body.classList.add("has-pad");
  // slider: posizione assoluta del dito rispetto al centro, con una zona morta in mezzo (fermo)
  const stick = document.getElementById("stick")!;
  const knob = stick.querySelector<HTMLElement>(".stick__knob")!;
  let stickId = -1;
  const steer = (cx: number) => {
    const r = stick.getBoundingClientRect();
    const half = r.width / 2;
    const dx = Math.max(-1, Math.min(1, (cx - (r.left + half)) / half));
    const was = touch.left ? -1 : touch.right ? 1 : 0;
    touch.left = dx < -0.14;
    touch.right = dx > 0.14;
    const now = touch.left ? -1 : touch.right ? 1 : 0;
    if (now !== was && now !== 0) navigator.vibrate?.(6);
    knob.style.setProperty("--x", `${dx * (half - 72)}px`);
    stick.classList.toggle("is-left", touch.left);
    stick.classList.toggle("is-right", touch.right);
    stick.setAttribute("aria-valuenow", String(now));
  };
  const release = () => {
    stickId = -1;
    touch.left = touch.right = false;
    knob.style.setProperty("--x", "0px");
    stick.classList.remove("is-active", "is-left", "is-right");
    stick.setAttribute("aria-valuenow", "0");
  };
  stick.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    stickId = e.pointerId;
    try {
      stick.setPointerCapture(e.pointerId);
    } catch {
      /* puntatore non catturabile */
    }
    stick.classList.add("is-active");
    anyPress = true;
    initAudio();
    steer(e.clientX);
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId === stickId) steer(e.clientX);
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    stick.addEventListener(ev, (e) => {
      if (e.pointerId === stickId) release();
    });
  stick.addEventListener("contextmenu", (e) => e.preventDefault());

  for (const b of pad.querySelectorAll<HTMLButtonElement>("button[data-k]")) {
    const k = b.dataset.k as keyof typeof touch;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId); // il dito può scivolare fuori dal pulsante senza rilasciarlo
      } catch {
        /* puntatore non catturabile */
      }
      b.classList.add("is-down");
      if (k === "jump" && !touch.jump) jumpQueued = true;
      touch[k] = true;
      anyPress = true;
      initAudio();
      navigator.vibrate?.(8);
    };
    const up = () => {
      b.classList.remove("is-down");
      touch[k] = false;
    };
    b.addEventListener("pointerdown", down);
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const) b.addEventListener(ev, up);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}

// audio: pulsante in alto a destra, sopra l'HUD (su tutti i dispositivi; M da tastiera)
const muteBtn = document.getElementById("mute")!;
const showMute = () => muteBtn.classList.toggle("is-off", isMuted());
muteBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
muteBtn.addEventListener("click", () => {
  initAudio();
  toggleMute();
  showMute();
  muteBtn.blur();
});
showMute();
// iOS sblocca l'audio solo su certi gesti (touchend/click): ci si aggancia a tutti
for (const ev of ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const)
  window.addEventListener(ev, () => initAudio(), { capture: true, passive: true });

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
      if (!hasPad) readTouches(e.touches); // con la barra il canvas serve solo per partire/riprovare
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
    particles.push({ x: x + rand(-4, 4), y: y - rand(0, 3), vx: -dir * rand(20, 70), vy: -rand(10, 40), life: 0, max: rand(0.25, 0.45), color: "#ffffff", size: 2, grav: 60 });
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
    .then(() => board(10))
    .then(setBoard);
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
      rings.push({ x: p.x, y: p.y - PH / 2, t: 0, color: "#ff3d8b" });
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
      burst(p.x + side * 8, p.y - PH / 2, ["#ffffff", "#1fb6ff", "#ff3d8b"], 12, 150, 200);
      rings.push({ x: p.x + side * 8, y: p.y - PH / 2, t: 0, color: "#1fb6ff" });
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
          burst(p.x, p.y - PH / 2, ["#1fb6ff", "#ffffff", "#8a5cff"], 40, 220, 200, 3);
          rings.push({ x: p.x, y: p.y - PH / 2, t: 0, color: "#1fb6ff" });
          popups.push({ text: "GPU!", sub: "SALTI POTENZIATI", t: 0, hue: 190, big: false });
          flash = 0.2;
          flashColor = "#1fb6ff";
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
        burst(cx, cy, ["#ffd60a", "#ffffff"], 8, 80, 300);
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
    particles.push({ x: p.x + rand(-6, 6), y: p.y - rand(0, 8), vx: rand(-20, 20), vy: rand(20, 60), life: 0, max: rand(0.2, 0.4), color: pick(["#ff7a00", "#ffd60a", "#ff2b4a"]), size: 3, grav: -100 });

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
const fontFor = (size: number) => (size >= 16 ? `${size * 1.3}px ${MARKER}` : `${size * FK}px ${FONT}`);

// testo da cartoon: contorno scuro spesso, ombra piena sotto
function text(str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", outline = INK) {
  outlined(str, x, y, fontFor(size), Math.max(2.2, size * 0.42), color, align, outline);
}
// Lilita One a misura libera (numeri grandi della classifica)
function bigText(str: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = "left") {
  outlined(str, x, y, `${px}px ${FONT}`, Math.max(2.2, px * 0.2), color, align, INK);
}
function outlined(str: string, x: number, y: number, font: string, lw: number, color: string, align: CanvasTextAlign, outline: string) {
  g.font = font;
  g.textAlign = align;
  g.textBaseline = "top";
  g.lineJoin = "round";
  g.lineWidth = lw;
  g.strokeStyle = outline;
  g.strokeText(str, x, y + lw * 0.45);
  g.fillStyle = outline;
  g.fillText(str, x, y + lw * 0.45);
  g.strokeText(str, x, y);
  g.fillStyle = color;
  g.fillText(str, x, y);
}

// testo con una copia colorata sfalsata dietro (pop, al posto dell'aberrazione cromatica)
function chromaText(str: string, x: number, y: number, size: number, color: string, spread = 2) {
  const d = Math.max(1, spread) * 0.9;
  text(str, x + d, y + d, size, "#1fb6ff", "center");
  text(str, x - d * 0.6, y - d * 0.4, size, "#ff3d8b", "center");
  text(str, x, y, size, color, "center");
}

// testo arcobaleno lettera per lettera, che ondeggia
function rainbowText(str: string, x: number, y: number, size: number, h0: number, wave = 2) {
  g.font = fontFor(size);
  const w = g.measureText(str).width;
  let cx = x - w / 2;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    g.font = fontFor(size);
    const cw = g.measureText(ch).width;
    const dy = Math.sin(clock * 8 + i * 0.7) * wave;
    text(ch, cx, y + dy, size, NEON[(i + Math.floor(h0 / 60)) % NEON.length], "left");
    cx += cw;
  }
}

// raggi da festa che ruotano dietro a qualcosa
function rays(x: number, y: number, r: number, count: number, h0: number, alpha: number) {
  g.save();
  g.translate(x, y);
  g.rotate(clock * 1.2);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    g.fillStyle = i % 2 ? `rgba(255,255,255,${alpha * 1.6})` : hue(h0 + i * (360 / count), 65).replace(")", ` / ${alpha * 1.4})`);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r);
    g.lineTo(Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r);
    g.fill();
  }
  g.restore();
}

function xMark(x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x - s, y - s);
  g.lineTo(x + s, y + s);
  g.moveTo(x + s, y - s);
  g.lineTo(x - s, y + s);
  g.stroke();
}

// ---------- draw: sfondo ----------
function drawBackground() {
  const z = zoneOf(Math.max(0, Math.floor(-(camY + VH / 2) / FS)));
  const pump = Math.pow(1 - beat(), 3); // picco sul beat
  const grad = g.createLinearGradient(0, 0, 0, VH);
  grad.addColorStop(0, z.sky[0]);
  grad.addColorStop(1, z.sky[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, VW, VH);

  // pois giganti in parallasse lenta, che pulsano sul beat
  const dot = 46;
  const offY = ((-camY * 0.2) % dot + dot) % dot;
  g.fillStyle = "rgba(255,255,255,0.22)";
  for (let row = -1; row < VH / dot + 1; row++) {
    for (let col = -1; col < VW / dot + 1; col++) {
      const x = col * dot + (row % 2 ? dot / 2 : 0);
      const y = row * dot + offY;
      g.beginPath();
      g.arc(x, y, 6 + pump * 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // coriandoli: cerchietti, X e trattini che girano
  g.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const sx = hash(i) * VW;
    const sy = ((((hash(i + 99) * (VH + 200) - camY * 0.15) % (VH + 200)) + VH + 200) % (VH + 200)) - 100;
    const col = NEON[i % NEON.length];
    const kind = i % 3;
    g.save();
    g.translate(sx, sy);
    g.rotate(clock * (hash(i + 5) - 0.5) * 4 + i);
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineWidth = 2;
    if (kind === 0) {
      g.beginPath();
      g.arc(0, 0, 2.2, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 1) xMark(0, 0, 2.5);
    else {
      g.beginPath();
      g.moveTo(-3.5, 0);
      g.lineTo(3.5, 0);
      g.stroke();
    }
    g.restore();
  }

  // collina e sole al piano terra
  const gy = Math.round(-camY * 0.6 + VH * 0.62);
  if (gy < VH + 60) {
    const sr = Math.min(VW, VH) * 0.085;
    const sx = RIGHT - sr * 2.2;
    const sy = gy - sr * 1.1;
    g.save();
    g.translate(sx, sy);
    g.rotate(clock * 0.4);
    g.fillStyle = "#ffd60a";
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a - 0.13) * sr * 1.05, Math.sin(a - 0.13) * sr * 1.05);
      g.lineTo(Math.cos(a) * sr * (1.45 + pump * 0.12), Math.sin(a) * sr * (1.45 + pump * 0.12));
      g.lineTo(Math.cos(a + 0.13) * sr * 1.05, Math.sin(a + 0.13) * sr * 1.05);
      g.fill();
      g.stroke();
    }
    g.restore();
    g.fillStyle = "#ffd60a";
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(sx, sy, sr, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // faccia matta del sole: occhioni e bocca a zigzag
    for (const [ex, er] of [[-0.38, 0.27], [0.36, 0.22]] as const) {
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(sx + ex * sr, sy - sr * 0.15, er * sr, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(sx + ex * sr + Math.sin(clock * 2) * er * sr * 0.4, sy - sr * 0.1, er * sr * 0.45, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#e8283c";
    g.beginPath();
    g.ellipse(sx, sy + sr * 0.42, sr * 0.3, sr * (0.2 + pump * 0.08), 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // collina verde a gobbe con i puntini
    g.fillStyle = "#7ed321";
    g.beginPath();
    g.moveTo(-10, VH + 80);
    g.lineTo(-10, gy + 10);
    const bumps = Math.max(3, Math.round(VW / 90));
    for (let k = 0; k < bumps; k++) {
      const x0 = -10 + (k / bumps) * (VW + 20);
      const x1 = -10 + ((k + 1) / bumps) * (VW + 20);
      g.quadraticCurveTo((x0 + x1) / 2, gy - 22 - (k % 2) * 12, x1, gy + 10);
    }
    g.lineTo(VW + 10, VH + 80);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(27,16,32,0.18)";
    for (let k = 0; k < 40; k++) {
      g.beginPath();
      g.arc(hash(k + 40) * VW, gy + 8 + hash(k + 80) * 80, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }

  // mostriciattoli e scritte che fluttuano in parallasse
  const seg = 120;
  const par = 0.45;
  const first = Math.floor((camY * par) / seg) - 1;
  for (let s = first; s < first + Math.ceil(VH / seg) + 3; s++) {
    if (s > 1) continue; // solo sopra il piano terra
    const y = s * seg - camY * par + hash(s * 3.1) * 40;
    const span = Math.max(10, RIGHT - LEFT - 70);
    const x = LEFT + 35 + hash(s * 5.3) * span;
    if (hash(s * 1.7) < 0.6) {
      const cr = A.critters[Math.floor(hash(s * 7.7) * A.critters.length)];
      const h = 26 + hash(s * 4.4) * 16;
      const bob = Math.sin(clock * 2 + s) * 4;
      put(g, cr, x, y + bob, h, { rot: Math.sin(clock * 1.5 + s * 2) * 0.15, flip: hash(s * 9.9) < 0.5, sy: 1 + pump * 0.06, alpha: 0.55 });
    } else {
      const word = TAGS[Math.floor(hash(s * 7.7) * TAGS.length)];
      g.save();
      g.translate(Math.round(x - 30), Math.round(y));
      g.rotate((hash(s * 9.1) - 0.5) * 0.35);
      g.globalAlpha = 0.4;
      g.font = `${hash(s) > 0.5 ? 22 : 14}px ${MARKER}`;
      g.textBaseline = "top";
      g.fillStyle = "#ffffff";
      g.fillText(word, 0, 0);
      g.restore();
    }
  }
}

function drawWalls() {
  const z = zoneOf(p.floor);
  const pump = Math.pow(1 - beat(), 3);
  g.fillStyle = z.wall;
  g.fillRect(0, 0, LEFT, VH);
  g.fillRect(RIGHT, 0, VW - RIGHT, VH);
  // decori che scorrono: X, trattini e puntini chiari
  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.fillStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = 2;
  g.lineCap = "round";
  const step = 26;
  const y0 = Math.floor(camY / step) * step;
  for (let yy = y0; yy < camY + VH + step; yy += step) {
    const k = Math.round(yy / step);
    for (const [a, b] of [[0, LEFT], [RIGHT, VW]]) {
      const cx = (a + b) / 2;
      const y = yy - camY;
      const m = ((k % 3) + 3) % 3;
      if (m === 0) xMark(cx, y, 3);
      else if (m === 1) {
        g.beginPath();
        g.moveTo(cx - 4, y);
        g.lineTo(cx + 4, y);
        g.moveTo(cx - 4, y + 4);
        g.lineTo(cx + 4, y + 4);
        g.stroke();
      } else {
        g.beginPath();
        g.arc(cx, y, 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // casse con gli occhi che pompano sul beat
  const spk = 170;
  const s0 = Math.floor(camY / spk) - 1;
  const sh = Math.min(WALL * 1.15, 34);
  for (let s = s0; s < s0 + Math.ceil(VH / spk) + 3; s++) {
    const y = s * spk - camY + 40;
    put(g, A.speaker, LEFT / 2, y, sh, { sy: 1 + pump * 0.12, ay: 0.9 });
    put(g, A.speaker, RIGHT + (VW - RIGHT) / 2, y + spk / 2, sh, { sy: 1 + pump * 0.12, ay: 0.9, flip: true });
  }
  // bordo interno: contorno scuro e lucido
  g.fillStyle = INK;
  g.fillRect(LEFT - 3, 0, 3, VH);
  g.fillRect(RIGHT, 0, 3, VH);
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillRect(LEFT - 7, 0, 2, VH);
  g.fillRect(RIGHT + 5, 0, 2, VH);
}

// una bolla di chat: piattaforma arrotondata con la codina, contorno spesso, ombra e riflesso
function bubble(x: number, y: number, w: number, fill: string, dir: number, ghost = false) {
  const h = TS - 3;
  const tx = dir > 0 ? x + w - 12 : x + 12;
  const path = () => {
    g.beginPath();
    g.roundRect(x + 1, y + 1, w - 2, h, 7);
    g.moveTo(tx - 4, y + h);
    g.lineTo(tx + dir * 7, y + h + 6);
    g.lineTo(tx + 4, y + h);
  };
  g.lineJoin = "round";
  if (!ghost) {
    g.save();
    g.translate(0, 3);
    path();
    g.fillStyle = "rgba(27,16,32,0.35)";
    g.fill();
    g.restore();
  }
  path();
  g.fillStyle = fill;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = "rgba(27,16,32,0.13)";
  g.fillRect(x, y + h * 0.62, w, h);
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  if (ghost) g.setLineDash([4, 3]);
  path();
  g.stroke();
  g.setLineDash([]);
  // riflesso
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineCap = "round";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 7, y + 4.5);
  g.lineTo(x + Math.min(w * 0.35, 34), y + 4.5);
  g.stroke();
}

function drawPlats() {
  const pump = Math.pow(1 - beat(), 3);
  for (const pl of plats) {
    const y = floorY(pl.n) - camY;
    if (y < -40 || y > VH + 20) continue;
    const z = zoneOf(pl.n);
    const w = pl.tiles * TS;
    const dir = pl.dir || 1;
    if (pl.glitch) {
      if (pl.gone > 0.6) continue;
      const vis = pl.gone > 0 ? Math.floor(pl.gone * 20) % 2 === 0 : Math.floor(clock * 6 + pl.n) % 5 !== 0;
      if (!vis) continue;
      const j = rand(-2, 2);
      g.globalAlpha = 0.45;
      bubble(pl.x + j - 2, y, w, "#ff3d8b", dir, true);
      bubble(pl.x + j + 2, y, w, "#1fb6ff", dir, true);
      g.globalAlpha = 0.85;
      bubble(pl.x + j, y, w, "rgba(255,255,255,0.7)", dir, true);
      g.globalAlpha = 1;
      text("?!", pl.x + w / 2 + j, y + 1, 7, "#ff3d8b", "center");
      continue;
    }
    bubble(pl.x, y, w, z.plat, dir);
    // dentro la bolla: "..." che scrive, o le frecce del nastro negli AGENTI
    if (z.conveyor && pl.n % 100 !== 0) {
      g.strokeStyle = "rgba(27,16,32,0.35)";
      g.lineWidth = 2;
      const off = (clock * 30 * dir) % 12;
      g.save();
      g.beginPath();
      g.rect(pl.x + 6, y, w - 12, TS);
      g.clip();
      for (let cx = pl.x - 12 + off; cx < pl.x + w + 12; cx += 12) {
        g.beginPath();
        g.moveTo(cx - 2 * dir, y + 5);
        g.lineTo(cx + 2 * dir, y + 8.5);
        g.lineTo(cx - 2 * dir, y + 12);
        g.stroke();
      }
      g.restore();
    } else if (pl.n % 100 !== 0 && w >= 54) {
      g.fillStyle = "rgba(27,16,32,0.35)";
      for (let k = -1; k <= 1; k++) {
        const up = Math.max(0, Math.sin(clock * 6 - k * 0.9)) * 1.5;
        g.beginPath();
        g.arc(pl.x + w / 2 + k * 6, y + 9 - up, 1.7, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (pl.flash > 0) {
      g.fillStyle = `rgba(255,255,255,${Math.min(1, pl.flash * 4)})`;
      g.beginPath();
      g.roundRect(pl.x + 1, y + 1, w - 2, TS - 3, 7);
      g.fill();
    }
    if (pl.n % 10 === 0) {
      if (pl.n % 100 === 0) {
        rainbowText(pl.n === 0 ? "PIANO TERRA" : `PIANO ${pl.n} ${z.name}`, VW / 2, y + 1, 8, z.hue, 1);
      } else {
        const sh = 26;
        put(g, A.sign, pl.x + 11, y + 2, sh, { ay: 1, rot: Math.sin(clock * 3 + pl.n) * 0.06 });
        text(String(pl.n), pl.x + 11, y + 2 - sh * 0.78, pl.n >= 100 ? 5 : 6, "#ff7a1a", "center", "#fff");
      }
    }
    if (pl.gpu) {
      const bob = Math.sin(clock * 4 + pl.n) * 2;
      const gx = pl.x + w / 2;
      g.fillStyle = `rgba(31,182,255,${0.25 + pump * 0.2})`;
      g.beginPath();
      g.arc(gx, y - 12 + bob, 15 + pump * 3, 0, Math.PI * 2);
      g.fill();
      put(g, A.gpu, gx, y - 12 + bob, 20, { sy: 1 + pump * 0.1 });
      text("GPU", gx, y - 34 + bob, 7, "#1fb6ff", "center");
    }
    for (const cx of pl.coins) {
      const yy = y - 11 + Math.sin(clock * 5 + cx) * 2;
      put(g, A.coin, cx, yy, 15, { sx: 0.75 + Math.abs(Math.cos(clock * 3 + cx)) * 0.25 });
    }
  }
}

function playerFrame(): FrameName {
  if (!p.ground) return p.vy < 0 ? "jump" : "fall";
  if (Math.abs(p.vx) > 10) return Math.floor(p.run) % 2 ? "run1" : "run2";
  return "idle";
}

// l'eroe con i piedi in (x, y): squash & stretch dal basso, rotazione attorno al centro
function drawHero(frame: FrameName, x: number, y: number, spin: number, sx: number, sy: number, face: number, scale = 1, tint?: string) {
  const im: Img = A.hero[frame];
  const h = (im.naturalHeight || 208) * HERO_K * scale;
  g.save();
  g.translate(x, y);
  g.scale(sx, sy);
  g.translate(0, -h / 2);
  if (spin) g.rotate(spin);
  put(g, im, 0, 0, h, { flip: face < 0, tint });
  g.restore();
}

function drawPlayer() {
  // scie colorate
  for (const gh of ghosts) {
    g.globalAlpha = 0.45 * (1 - gh.t / 0.28);
    drawHero(gh.frame, gh.x, gh.y - camY, gh.spin, gh.sx, gh.sy, gh.face, 1, TRAIL_COLORS[gh.c]);
  }
  g.globalAlpha = 1;
  // linee di velocità
  const speed = Math.abs(p.vx) / MAX_VX;
  if (speed > 0.7) {
    g.strokeStyle = "rgba(27,16,32,0.55)";
    g.lineWidth = 1.6;
    g.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const ly = p.y - camY - rand(6, PH - 6);
      const len = rand(10, 26) * speed;
      const lx = p.x - Math.sign(p.vx) * rand(16, 32) - (p.vx > 0 ? len : 0);
      g.beginPath();
      g.moveTo(lx, ly);
      g.lineTo(lx + len, ly);
      g.stroke();
    }
  }
  // alone GPU
  if (gpuTimer > 0) {
    g.fillStyle = `rgba(31,182,255,${0.3 + Math.sin(clock * 20) * 0.1})`;
    g.beginPath();
    g.arc(p.x, p.y - camY - PH / 2, PH * 0.75, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#1fb6ff";
    g.lineWidth = 2;
    g.stroke();
  }
  drawHero(playerFrame(), p.x, p.y - camY, p.spin, p.sx, p.sy, p.face);
}

function drawFx() {
  for (const q of particles) {
    if (q.life / q.max > 0.7 && Math.floor(q.life * 30) % 2) continue;
    g.fillStyle = q.color;
    g.beginPath();
    g.arc(q.x, q.y - camY, q.size * 0.75, 0, Math.PI * 2);
    g.fill();
  }
  for (const r of rings) {
    const k = r.t / 0.5;
    g.globalAlpha = 1 - k;
    g.lineWidth = 3;
    g.strokeStyle = r.color;
    g.beginPath();
    g.ellipse(r.x, r.y - camY, 6 + k * 60, 3 + k * 26, 0, 0, Math.PI * 2);
    g.stroke();
  }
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
    g.strokeStyle = k > 0.85 && Math.floor(clock * 8) % 2 ? "#ff2b4a" : ["#7ed321", "#ffd60a", "#ff7a00"][day] ?? "#ff2b4a";
    g.beginPath();
    g.arc(bx, by, 15, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    g.stroke();
  }
  // la campanella che oscilla (più forte appena ha suonato, e trema quando sta per suonare)
  const tremble = running && !bellBroken && k > 0.85 ? Math.sin(clock * 40) * 0.08 : 0;
  const ang = Math.sin(clock * 12) * 0.55 * bellSwing + tremble;
  if (!bellBroken) {
    put(g, A.bell, bx, by - 13, 26, { ay: 0.05, rot: ang });
    // crepe
    g.save();
    g.translate(bx, by - 13);
    g.rotate(ang);
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    if (day >= 1) {
      g.beginPath();
      g.moveTo(3, 6);
      g.lineTo(0, 11);
      g.lineTo(4, 15);
      g.lineTo(1, 21);
      g.stroke();
    }
    if (day >= 2) {
      g.beginPath();
      g.moveTo(-7, 12);
      g.lineTo(-3, 16);
      g.lineTo(-6, 21);
      g.moveTo(7, 9);
      g.lineTo(9, 14);
      g.stroke();
    }
    g.restore();
  } else put(g, A.bell, bx + 2, by + 2, 20, { rot: 2.5, tint: "rgba(60,50,70,0.55)" });
  text(bellBroken ? "ROTTA" : `G${Math.min(day + 1, 3)}/3`, bx + 21, by - 4, 8, bellBroken ? "#ff2b4a" : "#ffffff", "left");
}

let padZone: Zone | null = null;
function drawHud() {
  const z = zoneOf(p.floor);
  if (hasPad && z !== padZone) {
    padZone = z; // la barra dei comandi prende il colore dei muri del livello
    pad.style.setProperty("--zone", z.wall);
  }
  const pump = Math.pow(1 - beat(), 3);
  g.fillStyle = INK;
  g.fillRect(0, 0, VW, 26);
  // bordo a zigzag nel colore del livello
  g.fillStyle = z.plat;
  g.beginPath();
  g.moveTo(0, 25);
  for (let x = 0; x <= VW + 8; x += 8) {
    g.lineTo(x + 4, 30);
    g.lineTo(x + 8, 25);
  }
  g.lineTo(VW, 25);
  g.closePath();
  g.fill();
  text(`PIANO ${maxFloor}`, 6, 5, 8, "#ffffff");
  text(`${score}`, VW - 30, 5, 8, "#ffd60a", "right");
  rainbowText(z.name, VW / 2, 15, 8, z.hue, 0);
  if (VW > 260) text(`$${coins}`, VW - 30, 15, 8, "#7ed321", "right");
  drawBell();

  if (combo.jumps > 0) {
    const bw = VW - 12;
    g.fillStyle = "#1a0026";
    g.fillRect(6, 30, bw, 5);
    const fill = Math.round(bw * Math.max(0, combo.timer / 3));
    const cg = g.createLinearGradient(6, 0, 6 + bw, 0);
    cg.addColorStop(0, "#ff3d8b");
    cg.addColorStop(0.5, "#ffd60a");
    cg.addColorStop(1, "#1fb6ff");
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
  if (gpuTimer > 0) text(`GPU ${gpuTimer.toFixed(1)}`, LEFT + 4, VH - 12, 8, "#1fb6ff");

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
  if (isTouch && !hasPad) {
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.fillRect(4, VH - 34, VW * 0.28 - 8, 30);
    g.fillRect(VW * 0.28 + 4, VH - 34, VW * 0.28 - 8, 30);
    g.fillRect(VW * 0.56 + 4, VH - 34, VW * 0.44 - 8, 30);
    text("<", VW * 0.14, VH - 23, 8, "#ffffff", "center");
    text(">", VW * 0.42, VH - 23, 8, "#ffffff", "center");
    text("SALTA", VW * 0.78, VH - 23, 8, "#ffffff", "center");
  }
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
  g.fillStyle = "rgba(27,16,32,0.38)";
  g.fillRect(0, 0, VW, VH);
  const cx = VW / 2;
  const big = VW >= 300 ? 24 : 16;
  rays(cx, VH * 0.36, Math.max(VW, VH), 16, clock * 80, 0.1);
  let y = Math.round(VH * (VH < 440 ? 0.04 : 0.1)); // sotto c'è il form del nick
  chromaText("GIORNO 1/31", cx, y, 8, "#ffd60a", 1);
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
  g.globalAlpha = 0.5;
  drawHero(frame, cx - 5, y + 82 - bob, 0, 1, 1, face, 1.5, NEON[Math.floor(clock * 10) % NEON.length]);
  g.globalAlpha = 1;
  drawHero(frame, cx, y + 82 - bob, 0, 1, 1, face, 1.5);
  y += 92;
  const lines = isTouch
    ? ["PIU' CORRI, PIU' VOLI", "2+ PIANI DI FILA = COMBO", "TIENI PREMUTO SALTA"]
    : VH < 400 // schermi bassi (embed itch 960x720): due righe in meno, il form del nick ci sta
      ? ["FRECCE CORRI  SPAZIO SALTA", "PIU' CORRI, PIU' VOLI", "2+ PIANI = COMBO  M AUDIO"]
      : ["FRECCE: CORRI", "SPAZIO: SALTA", "PIU' CORRI, PIU' VOLI", "2+ PIANI = COMBO", "M AUDIO  P PAUSA"];
  lines.forEach((l, i) => text(l, cx, y + i * 13, 8, "#e6e0ff", "center"));
  y += lines.length * 13 + 10;
  if (best > 0) text(`RECORD ${best}`, cx, y, 8, "#7ed321", "center");
  placeForm(y + (best > 0 ? 16 : 2));
  drawTitleBoard(cx);
}

// ---------- classifica: variante "Podio" ----------
// Pannello cartoon (contorno scuro, ombra rosa piena come le scritte), podio oro/argento/bronzo, lista sotto.
const MEDAL = ["#ffd60a", "#dfe4f5", "#ff9a4d"]; // oro, argento, bronzo
const PANEL = "#2a1440";
const MUTED = "#a89cc8";
const NUM = "#ffd60a";
type Line = { rank: number; tag: string; name: string | null; score: number; me: boolean } | "gap";
// altezza di una riga: i puntini sono bassi, la tua riga ha un po' d'aria per il riquadro
const lineH = (l: Line, lh: number) => (l === "gap" ? lh * 0.7 : l.me ? lh + 4 : lh);
const linesH = (ls: Line[], lh: number) => ls.reduce((h, l) => h + lineH(l, lh), 0);

const fmt = (n: number) => n.toLocaleString("it-IT");

function clip(str: string, maxW: number, font: string): string {
  g.font = font;
  if (g.measureText(str).width <= maxW) return str;
  let s = str;
  while (s.length > 1 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
const textW = (str: string, size: number) => {
  g.font = fontFor(size);
  return g.measureText(str).width;
};

function rr(x: number, y: number, w: number, h: number, r: number | number[]) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function panelBox(x: number, y: number, w: number, h: number) {
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.fillStyle = "#ff3d8b";
  rr(x + 3, y + 4, w, h, 10);
  g.fill();
  g.stroke();
  g.fillStyle = PANEL;
  rr(x, y, w, h, 10);
  g.fill();
  g.stroke();
}

// pillola "TU": x = bordo sinistro, y = centro; restituisce la larghezza
function pill(x: number, y: number): number {
  g.font = `10px ${FONT}`;
  const w = g.measureText("TU").width + 9;
  g.fillStyle = "#ffd60a";
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  rr(x, y - 6.5, w, 13, 6.5);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("TU", x + w / 2, y + 0.5);
  return w;
}
const PILL_W = 24;

function crown(cx: number, bottom: number, s: number) {
  g.beginPath();
  g.moveTo(cx - s, bottom);
  g.lineTo(cx - s, bottom - s * 0.9);
  g.lineTo(cx - s * 0.5, bottom - s * 0.4);
  g.lineTo(cx, bottom - s * 1.1);
  g.lineTo(cx + s * 0.5, bottom - s * 0.4);
  g.lineTo(cx + s, bottom - s * 0.9);
  g.lineTo(cx + s, bottom);
  g.closePath();
  g.fillStyle = MEDAL[0];
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.lineJoin = "round";
  g.fill();
  g.stroke();
}

// tre misure di podio: grande (fine partita), media (fine partita su schermi bassi), mini (schermata iniziale)
type PodSize = "big" | "mid" | "mini";
const POD_H: Record<PodSize, number[]> = { big: [42, 30, 21], mid: [34, 24, 17], mini: [26, 18, 12] };
const podiumH = (size: PodSize) => (size === "mini" ? 8 : 11) + 13 + 12 + POD_H[size][0] + 3;

// podio dei primi 3: 2° a sinistra, 1° al centro più alto con la corona, 3° a destra
function drawPodium(x: number, y: number, w: number, size: PodSize) {
  if (!lb) return;
  const mini = size === "mini";
  const top = lb.rows.slice(0, 3);
  const hs = POD_H[size];
  const base = y + podiumH(size) - 3;
  const gap = 5;
  const unit = (w - gap * 2) / 3.1;
  let bx = x;
  for (const s of [1, 0, 2]) {
    const cw = s === 0 ? unit * 1.1 : unit;
    const r = top[s];
    if (r) {
      const bh = hs[s];
      const by = base - bh;
      g.fillStyle = MEDAL[s];
      g.strokeStyle = INK;
      g.lineWidth = 2;
      rr(bx, by, cw, bh + 1, [6, 6, 0, 0]);
      g.fill();
      g.stroke();
      const np = mini ? 12 : s === 0 ? (size === "big" ? 22 : 19) : size === "big" ? 18 : 15;
      bigText(String(s + 1), bx + cw / 2, by + Math.max(1, (bh - np) / 2), np, "#ffffff", "center");
      const mx = bx + cw / 2;
      const ptsY = by - 14;
      const pts = fmt(r.score);
      if (r.me) {
        const tw = textW(pts, 8);
        const total = tw + 3 + PILL_W;
        text(pts, mx - total / 2, ptsY, 8, NUM, "left");
        pill(mx - total / 2 + tw + 3, ptsY + 6);
      } else text(pts, mx, ptsY, 8, NUM, "center");
      const name = clip(displayName(r), cw + 2, fontFor(8));
      text(name, mx, ptsY - 13, 8, r.me ? "#7ed321" : r.name ? "#ffffff" : MUTED, "center");
      if (s === 0) crown(mx, ptsY - 15, mini ? 5 : 7);
    }
    bx += cw + gap;
  }
  g.fillStyle = INK;
  g.fillRect(x - 4, base, w + 8, 2.5);
}

// righe dal rank `start` in giù (max righe), con "···" e la tua riga se sei più in basso
function listLines(start: number, max: number): Line[] {
  if (!lb || max <= 0) return [];
  const rows = lb.rows.slice(start);
  const me = lb.me;
  const line = (r: Board["rows"][number]): Line => ({ rank: r.rank, tag: r.tag, name: r.name, score: r.score, me: !!r.me });
  let shown = rows.slice(0, max).map(line);
  const above = lb.rows.slice(0, start); // già mostrati (podio)
  const floorRank = above.length ? above[above.length - 1].rank : 0;
  const lastRank = shown.length ? (shown[shown.length - 1] as { rank: number }).rank : floorRank;
  if (me?.rank && me.rank > lastRank && max === 1) return [{ rank: me.rank, tag: me.tag, name: me.name, score: me.score, me: true }];
  if (me?.rank && me.rank > lastRank && max >= 2) {
    const mine: Line = { rank: me.rank, tag: me.tag, name: me.name, score: me.score, me: true };
    shown = rows.slice(0, max - 1).map(line);
    const last = shown.length ? (shown[shown.length - 1] as { rank: number }).rank : floorRank;
    if (me.rank === last + 1) return [...shown, mine];
    return [...rows.slice(0, max - 2).map(line), "gap", mine];
  }
  return shown;
}

// lista; medals = cerchietti oro/argento/bronzo per i primi 3 (versione senza podio)
function drawList(x: number, y: number, w: number, lines: Line[], lh: number, medals: boolean): number {
  const rankW = Math.max(20, ...lines.map((l) => (l === "gap" ? 0 : textW(String(l.rank), 8) + 6)));
  for (const l of lines) {
    if (l === "gap") {
      text("···", x + w / 2, y - 3, 8, MUTED, "center");
      y += lh * 0.7;
      continue;
    }
    const y0 = y;
    if (l.me) {
      g.fillStyle = "#4d1f6e";
      g.strokeStyle = "#ffd60a";
      g.lineWidth = 1.5;
      rr(x - 4, y - 1, w + 8, lh + 2, 6);
      g.fill();
      g.stroke();
      y += 1.5;
    }
    const mid = y + 6;
    if (medals && l.rank <= 3) {
      g.fillStyle = MEDAL[l.rank - 1];
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x + 7, mid, 6.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = `10px ${FONT}`;
      g.fillStyle = INK;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(l.rank), x + 7, mid + 0.5);
    } else text(String(l.rank), x, y, 8, MUTED, "left");
    const pts = fmt(l.score);
    text(pts, x + w, y, 8, NUM, "right");
    const room = w - rankW - textW(pts, 8) - 8 - (l.me ? PILL_W + 4 : 0);
    const name = clip(displayName(l), room, fontFor(8));
    text(name, x + rankW, y, 8, l.me ? "#7ed321" : l.name ? "#ffffff" : MUTED, "left");
    if (l.me) pill(x + rankW + textW(name, 8) + 4, mid);
    y = y0 + lineH(l, lh);
  }
  return y;
}

function nextLine(): string | null {
  if (!lb?.me?.rank) return null;
  if (lb.me.rank === 1) return "SEI IN TESTA!";
  const n = lb.next;
  if (!n) return null;
  return `+${fmt(n.score - lb.me.score + 1)} PUNTI E SUPERI "${displayName(n)}" (${n.rank}°)`;
}
function drawNext(cx: number, y: number, w: number) {
  const s = nextLine();
  if (!s) return;
  if (s.startsWith("SEI")) return rainbowText(s, cx, y, 8, clock * 200, 1);
  const n = lb!.next!;
  // tronca il nome, non il resto della frase
  const head = `+${fmt(n.score - lb!.me!.score + 1)} PUNTI E SUPERI "`;
  const tail = `" (${n.rank}°)`;
  const name = clip(displayName(n), w - textW(head + tail, 8), fontFor(8));
  text(`${head}${name}${tail}`, cx, y, 8, "#7ed321", "center");
}

function drawOver() {
  g.fillStyle = "rgba(27,16,32,0.8)";
  g.fillRect(0, 0, VW, VH);
  const cx = VW / 2;
  const pw = Math.min(VW - 18, 300);
  const px = Math.round(cx - pw / 2);
  const tight = VH < 430;
  const titleH = 18 + (tight ? 26 : 36);
  const footH = isTouch ? 22 : 36;
  const headH = tight ? 56 : 64; // punti + record + riga piano/monete/combo
  const podSize: PodSize = tight ? "mid" : "big";
  const hasRows = lbState === "ok" && !!lb && lb.rows.length > 0;
  const lh = 15;
  const pod = hasRows ? podiumH(podSize) : 0;
  const fixed = 8 + headH + 16 + (hasRows ? pod + 8 + 18 : 26) + 6;
  const fit = Math.max(0, Math.floor((VH - 16 - titleH - footH - fixed) / lh));
  const lines = hasRows ? listLines(3, Math.min(fit, 7 + 2)) : [];
  const listH = linesH(lines, lh);
  const panelH = fixed + listH;
  let y = Math.max(8, Math.round((VH - (titleH + panelH + footH)) / 2));

  // titolo glitchato
  const gl = Math.random() < 0.15 ? rand(-4, 4) : 0;
  chromaText(overLine, cx + gl, y, 8, "#ff2b4a", 2);
  y += 18;
  chromaText("GAME OVER", cx, y, tight ? 16 : 24, "#ffffff", 3 + Math.sin(clock * 20) * 2);
  y += tight ? 26 : 36;

  panelBox(px, y, pw, panelH);
  const ix = px + 12;
  const iw = pw - 24;
  let iy = y + 8;
  // punteggio della partita e record
  text("PUNTI", ix, iy, 8, MUTED, "left");
  bigText(fmt(score), ix, iy + 13, tight ? 25 : 30, "#ffffff", "left");
  const newRec = score >= best && score > 0;
  if (newRec) rainbowText("NUOVO RECORD!", ix + iw - textW("NUOVO RECORD!", 8) / 2, iy, 8, clock * 200, 1);
  else text("RECORD", ix + iw, iy, 8, MUTED, "right");
  bigText(fmt(best), ix + iw, iy + 15, tight ? 18 : 20, "#ff3d8b", "right");
  iy += tight ? 42 : 50;
  const stats = `PIANO ${maxFloor}   MONETE ${coins}   COMBO ${bestCombo || "-"}`;
  text(stats, cx, iy, 8, "#e6e0ff", "center");
  iy += 14;
  g.fillStyle = INK;
  g.fillRect(px + 2, iy, pw - 4, 2.5);
  iy += 8;
  const players = lb && lbState === "ok" ? `CLASSIFICA · ${lb.total} GIOCATOR${lb.total === 1 ? "E" : "I"}` : "CLASSIFICA";
  text(players, cx, iy, 8, "#ff3d8b", "center");
  iy += 16;
  if (!hasRows) {
    const msg = lbState === "loading" || lbState === "idle" ? "..." : lbState === "off" || !lb ? "OFFLINE" : "SEI IL PRIMO!";
    text(msg, cx, iy + 4, 8, msg === "SEI IL PRIMO!" ? "#7ed321" : MUTED, "center");
  } else {
    drawPodium(ix, iy, iw, podSize);
    iy += pod + 8;
    iy = drawList(ix, iy, iw, lines, lh, false);
    drawNext(cx, iy + 3, iw);
  }
  y += panelH + 14;

  if (overDelay <= 0 && Math.floor(clock * 2) % 2 === 0)
    text(isTouch ? "TOCCA PER RIPROVARE" : "PREMI UN TASTO", cx, y, 8, "#ffffff", "center");
  if (!isTouch && overDelay <= 0) text("ESC: CAMBIA NOME", cx, y + 14, 8, MUTED, "center");
}

// schermata iniziale: la classifica in piccolo, di fianco al titolo se c'è posto, altrimenti sotto il form del nick
function drawTitleBoard(cx: number) {
  if (lbState !== "ok" || !lb || !lb.rows.length || nickForm.hidden) return;
  const cr = canvas.getBoundingClientRect();
  const fr = nickForm.getBoundingClientRect();
  if (!cr.height) return;
  const k = VH / cr.height;
  const formBottom = (fr.bottom - cr.top) * k;
  const formHalf = (fr.width / 2) * k;
  const lh = 14;
  const head = 20;
  // di fianco: lista con le medaglie
  const sideL = cx + Math.max(formHalf, 112) + 6;
  const free = VW - 6 - sideL; // può coprire un po' il muro, non il titolo
  if (free >= 150) {
    const w = Math.min(free, 220);
    const x = Math.round(sideL + (free - w) / 2);
    const lines = listLines(0, Math.min(6, Math.floor((VH - 60 - head) / lh)));
    const h = 8 + head + linesH(lines, lh) + 4;
    const y = Math.round((VH - h) / 2);
    panelBox(x, y, w, h);
    chromaText("CLASSIFICA", x + w / 2, y + 7, 8, "#ff3d8b", 1);
    drawList(x + 10, y + 8 + head, w - 20, lines, lh, true);
    return;
  }
  // sotto il form: podio piccolo + qualche riga, solo se ci sta (sul telefono non copre i comandi)
  const avail = VH - formBottom - 14;
  const w = Math.min(VW - 24, 270);
  const x = Math.round(cx - w / 2);
  const pod = podiumH("mini");
  const base = 8 + head + pod + 6;
  if (avail < base) return;
  const lines = listLines(3, Math.min(3, Math.floor((avail - base) / lh)));
  const h = base + linesH(lines, lh);
  const y = Math.round(formBottom + 10 + Math.min(12, (avail - h) / 2));
  panelBox(x, y, w, h);
  chromaText("CLASSIFICA", cx, y + 7, 8, "#ff3d8b", 1);
  drawPodium(x + 10, y + 8 + head, w - 20, "mini");
  drawList(x + 10, y + 8 + head + pod + 6, w - 20, lines, lh, false);
}

function draw() {
  g.setTransform(R, 0, 0, R, 0, 0);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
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
      g.fillStyle = "rgba(27,16,32,0.7)";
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
  g.drawImage(overlay, 0, 0, VW, VH);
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
lbState = "loading";
board(10).then((b) => {
  if (lbState === "loading") setBoard(b);
});
// solo per i test in locale: __die() chiude la partita, __die(1500) con quel punteggio
if (location.hostname === "localhost")
  Object.assign(window, {
    __die: (pts?: number) => {
      if (pts) score = pts;
      gameOver();
    },
  });
requestAnimationFrame(frame);
