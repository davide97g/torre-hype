// Chiptune e effetti generati con Web Audio: nessun file audio esterno.

let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let sfxBus: GainNode;
let noiseBuf: AudioBuffer;
let muted = false;

export function initAudio() {
  if (ctx) {
    // iOS: "suspended" finché non c'è un gesto, "interrupted" dopo una chiamata o il blocco schermo
    if (ctx.state !== "running") void ctx.resume();
    return;
  }
  // iOS 17+: sessione "playback", così la musica si sente anche con l'interruttore silenzioso attivo
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  ctx = new AudioContext();
  // iOS sblocca l'audio solo se dentro il gesto parte davvero un suono: un buffer muto di un campione
  const unlock = ctx.createBufferSource();
  unlock.buffer = ctx.createBuffer(1, 1, 22050);
  unlock.connect(ctx.destination);
  unlock.start();
  void ctx.resume();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.32;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.6;
  sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function toggleMute() {
  muted = !muted;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.02);
  return muted;
}
export const isMuted = () => muted;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function tone(
  bus: GainNode,
  type: OscillatorType,
  f0: number,
  f1: number,
  t: number,
  dur: number,
  vol: number,
) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(bus: GainNode, t: number, dur: number, vol: number, hp = 6000) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus);
  s.start(t);
  s.stop(t + dur + 0.02);
}

// ---------- effetti ----------
const now = () => (ctx ? ctx.currentTime : 0);

export const sfx = {
  jump(power: number) {
    const t = now();
    tone(sfxBus, "square", 260 + power * 120, 620 + power * 500, t, 0.14, 0.18);
  },
  land() {
    noise(sfxBus, now(), 0.05, 0.12, 2500);
  },
  bounce() {
    const t = now();
    tone(sfxBus, "triangle", 900, 300, t, 0.1, 0.3);
    noise(sfxBus, t, 0.06, 0.15, 4000);
  },
  combo(step: number) {
    const t = now();
    const base = 72 + Math.min(step, 12);
    [0, 4, 7].forEach((s, i) => tone(sfxBus, "square", hz(base + s), hz(base + s), t + i * 0.04, 0.08, 0.12));
  },
  comboEnd(floors: number) {
    const t = now();
    const notes = floors >= 25 ? [0, 4, 7, 12, 16, 19, 24] : floors >= 7 ? [0, 4, 7, 12] : [0, 7];
    notes.forEach((s, i) => tone(sfxBus, "square", hz(67 + s), hz(67 + s), t + i * 0.06, 0.16, 0.14));
  },
  hurry() {
    const t = now();
    for (let i = 0; i < 4; i++) tone(sfxBus, "sawtooth", 880, 660, t + i * 0.13, 0.11, 0.12);
  },
  // campanella: parziali non armonici come una campana vera, un colpo in più a ogni giorno
  bell(dayN: number) {
    if (!ctx) return;
    const t0 = now();
    const base = 1046 * (1 - dayN * 0.04);
    for (let k = 0; k <= dayN; k++) {
      const t = t0 + k * 0.32;
      [1, 2.32, 3.86, 5.4].forEach((r, i) => tone(sfxBus, "sine", base * r, base * r * 0.995, t, 1.6 - i * 0.3, 0.22 / (i + 1)));
      noise(sfxBus, t, 0.02, 0.15, 5000);
    }
  },
  // l'ultimo colpo la spacca: clang stonato, frantumi, pezzi che cadono
  bellBreak() {
    if (!ctx) return;
    const t = now();
    [1, 1.47, 2.13, 3.3].forEach((r, i) => tone(sfxBus, "triangle", 780 * r, 520 * r, t, 0.9, 0.2 / (i + 1)));
    noise(sfxBus, t, 0.35, 0.5, 2500);
    for (let i = 0; i < 6; i++) tone(sfxBus, "square", 2400 - i * 260, 1800 - i * 200, t + 0.25 + i * 0.09, 0.06, 0.06);
    tone(sfxBus, "sawtooth", 300, 40, t + 0.1, 0.8, 0.15);
  },
  gpu() {
    const t = now();
    [0, 5, 10, 15, 20].forEach((s, i) => tone(sfxBus, "triangle", hz(70 + s), hz(70 + s), t + i * 0.035, 0.12, 0.2));
  },
  glitch() {
    const t = now();
    tone(sfxBus, "sawtooth", 200, 60, t, 0.25, 0.15);
    noise(sfxBus, t, 0.2, 0.1, 800);
  },
  over() {
    const t = now();
    [7, 3, 0, -5].forEach((s, i) => tone(sfxBus, "square", hz(64 + s), hz(63 + s), t + i * 0.18, 0.22, 0.16));
  },
  select() {
    const t = now();
    tone(sfxBus, "square", hz(84), hz(84), t, 0.06, 0.12);
    tone(sfxBus, "square", hz(91), hz(91), t + 0.06, 0.1, 0.12);
  },
};

// ---------- musica ----------
// Traccia originale synthwave / vaporwave: pad detunati lunghi, basso a ottave in ottavi,
// cassa dritta con pompa sui pad, rullante con riverbero enorme, lead a dente di sega con eco.
// La minore, giro Fmaj7 - Em7 - Am7 - G6. 4 sezioni da 4 battute.
const CHORDS = [
  [53, 57, 60, 64], // Fmaj7
  [52, 55, 59, 62], // Em7
  [57, 60, 64, 67], // Am7
  [55, 59, 62, 64], // G6
];
const ROOTS = [41, 40, 45, 43];
// lead: 4 battute x 16, -1 = pausa (le note si allungano fino alla successiva)
const LEAD = [
  76, -1, -1, -1, 79, -1, 77, -1, 76, -1, -1, 72, -1, -1, 74, -1,
  71, -1, -1, -1, 74, -1, 76, -1, 79, -1, -1, -1, 76, -1, -1, -1,
  72, -1, 76, -1, 81, -1, -1, -1, 79, -1, 76, -1, 77, -1, 76, -1,
  74, -1, -1, -1, 71, -1, 74, -1, 79, -1, -1, -1, -1, -1, -1, -1,
];
const LEAD_B = [
  81, -1, -1, 84, -1, -1, 81, -1, 79, -1, 77, -1, 76, -1, -1, -1,
  79, -1, -1, 83, -1, -1, 79, -1, 76, -1, 74, -1, 71, -1, -1, -1,
  76, -1, 79, -1, 84, -1, 83, -1, 81, -1, -1, -1, 79, -1, 76, -1,
  79, -1, -1, -1, 83, -1, 86, -1, 84, -1, -1, -1, 83, -1, -1, -1,
];

let reverb: ConvolverNode | null = null;
let delay: DelayNode;
let padBus: GainNode; // passa dalla "pompa" della cassa
let wetBus: GainNode;

function setupFx() {
  if (!ctx || reverb) return;
  // riverbero: risposta all'impulso generata, coda di 2.5 s
  reverb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  reverb.buffer = ir;
  wetBus = ctx.createGain();
  wetBus.gain.value = 0.55;
  wetBus.connect(reverb).connect(musicBus);
  // eco a ottavo puntato con feedback
  delay = ctx.createDelay(2);
  const fb = ctx.createGain();
  fb.gain.value = 0.38;
  const dl = ctx.createBiquadFilter();
  dl.type = "lowpass";
  dl.frequency.value = 2600;
  delay.connect(dl).connect(fb).connect(delay);
  dl.connect(musicBus);
  padBus = ctx.createGain();
  padBus.connect(musicBus);
  padBus.connect(wetBus);
}

function voice(
  type: OscillatorType,
  freq: number,
  t: number,
  dur: number,
  vol: number,
  opts: { detune?: number[]; cutoff?: number; attack?: number; release?: number; dest?: AudioNode; send?: number; echo?: number; vib?: number } = {},
) {
  if (!ctx) return;
  const { detune = [0], cutoff = 20000, attack = 0.005, release = 0.05, dest = musicBus, send = 0, echo = 0, vib = 0 } = opts;
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cutoff;
  f.Q.value = 1;
  const per = vol / detune.length;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(per, t + attack);
  g.gain.setValueAtTime(per, t + Math.max(attack, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
  for (const dt of detune) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = dt;
    if (vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 5.5;
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(vib, t + dur * 0.5 + 0.05);
      lfo.connect(lg).connect(o.detune);
      lfo.start(t);
      lfo.stop(t + dur + release + 0.05);
    }
    o.connect(f);
    o.start(t);
    o.stop(t + dur + release + 0.05);
  }
  f.connect(g).connect(dest);
  if (send && wetBus) {
    const sg = ctx.createGain();
    sg.gain.value = send;
    g.connect(sg).connect(wetBus);
  }
  if (echo && delay) {
    const eg = ctx.createGain();
    eg.gain.value = echo;
    g.connect(eg).connect(delay);
  }
}

let musicOn = false;
let step = 0;
let nextTime = 0;
let tempo = 120;
let musicStart = 0;

// fase del beat (0..1 per quarto) per far pompare la grafica a tempo
export function beat(): number {
  if (!ctx || !musicOn) return 0;
  const b = ((ctx.currentTime - musicStart) * tempo) / 60;
  return b - Math.floor(b);
}
let timer: number | undefined;

export function setIntensity(level: number) {
  tempo = Math.min(120 + level * 6, 168);
}

export function startMusic() {
  if (!ctx) return;
  musicOn = true;
  step = 0;
  nextTime = ctx.currentTime + 0.05;
  musicStart = nextTime;
  musicBus.gain.setTargetAtTime(0.32, ctx.currentTime, 0.05);
  if (timer === undefined) timer = window.setInterval(schedule, 25);
}

export function stopMusic() {
  musicOn = false;
  if (ctx) musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
}

function schedule() {
  if (!ctx || !musicOn) return;
  const sixteenth = 60 / tempo / 4;
  while (nextTime < ctx.currentTime + 0.12) {
    playStep(step, nextTime, sixteenth);
    step = (step + 1) % 256;
    nextTime += sixteenth;
  }
}

function playStep(s: number, t: number, len: number) {
  if (!ctx) return;
  setupFx();
  delay.delayTime.setValueAtTime(len * 3, t); // ottavo puntato
  const section = Math.floor(s / 64);
  const bar = Math.floor(s / 16) % 4;
  const inBar = s % 16;
  const chord = CHORDS[bar];
  const root = ROOTS[bar];
  const lastBar = s % 64 >= 48;
  const drop = section === 3 && lastBar && inBar >= 8; // mezza battuta di vuoto prima di ripartire

  // pad: accordo lungo a inizio battuta, 3 voci detunate per nota, filtro morbido
  if (inBar === 0) {
    for (const n of chord) voice("sawtooth", hz(n), t, len * 15, 0.05, { detune: [-14, 0, 13], cutoff: section === 0 ? 900 : 1800, attack: 0.25, release: 0.6, dest: padBus });
    // vaporwave: campanella cristallina sopra
    if (section >= 1) voice("sine", hz(chord[3] + 24), t, len * 2, 0.04, { send: 0.6, echo: 0.5 });
  }

  // cassa dritta + pompa sui pad (sidechain finto)
  if (inBar % 4 === 0 && !drop) {
    tone(musicBus, "sine", 160, 40, t, 0.22, 1);
    noise(musicBus, t, 0.012, 0.15, 3500);
    padBus.gain.cancelScheduledValues(t);
    padBus.gain.setValueAtTime(0.15, t);
    padBus.gain.linearRampToValueAtTime(1, t + len * 3.2);
  }
  // rullante con riverbero gigante sul 2 e sul 4
  if (inBar % 8 === 4 && !drop) {
    noise(musicBus, t, 0.18, 0.45, 900);
    tone(musicBus, "triangle", 220, 140, t, 0.08, 0.25);
    if (wetBus) {
      const sn = ctx.createBufferSource();
      sn.buffer = noiseBuf;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.5, t);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      sn.connect(sg).connect(wetBus);
      sn.start(t);
      sn.stop(t + 0.25);
    }
  }
  // hi-hat in sedicesimi
  if (!drop && section > 0) noise(musicBus, t, inBar % 4 === 2 ? 0.07 : 0.02, inBar % 2 ? 0.06 : 0.035, 8500);
  // rullata prima della ripartenza
  if (section === 3 && lastBar && inBar >= 8) noise(musicBus, t, 0.06, 0.1 + ((inBar - 8) / 8) * 0.3, 1500);

  // basso a ottave in ottavi (il marchio synthwave)
  if (inBar % 2 === 0 && !drop) {
    const oct = inBar % 4 === 2 ? 12 : 0;
    voice("sawtooth", hz(root - 12 + oct), t, len * 1.4, 0.2, { detune: [-6, 6], cutoff: 700 + (section >= 2 ? 500 : 0), release: 0.03 });
  }

  // arpeggio a impulso con eco
  if (section >= 1 && !drop) {
    const order = [0, 1, 2, 3, 2, 1, 2, 3];
    const n = chord[order[inBar % 8]] + 12;
    voice("square", hz(n), t, len * 0.6, 0.035, { cutoff: 3000, echo: 0.45, send: 0.2 });
  }

  // lead tamarro: dente di sega detunato + vibrato + eco + riverbero
  if (section >= 2 && !drop) {
    const mel = section === 2 ? LEAD : LEAD_B;
    const m = mel[s % 64];
    if (m > 0) {
      let dur = 1;
      while (dur < 8 && (s % 64) + dur < 64 && mel[(s % 64) + dur] === -1) dur++;
      voice("sawtooth", hz(m), t, len * dur * 0.92, 0.09, { detune: [-9, 9], cutoff: 3200, attack: 0.01, release: 0.15, vib: 18, echo: 0.4, send: 0.35 });
      voice("square", hz(m - 12), t, len * dur * 0.92, 0.03, { cutoff: 1800, release: 0.1 });
    }
  }
}
