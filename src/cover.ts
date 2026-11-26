// Copertina per itch.io: disegnata a 315x250 pixel di gioco, catturata a 630x500.
import { buildSprites, FRAMES, SPRITE_H, SPRITE_W, type FrameName } from "./sprite";

const W = 315;
const H = 250;
const FONT = "'Press Start 2P', monospace";
const NEON = ["#ff2bd6", "#22f3ff", "#b6ff00", "#ffe600", "#ff7a00", "#9d4dff"];
const hue = (h: number, l = 60, a = 1) => `hsl(${((h % 360) + 360) % 360} 100% ${l}% / ${a})`;

const canvas = document.getElementById("cover") as HTMLCanvasElement;
canvas.width = W;
canvas.height = H;
const g = canvas.getContext("2d")!;
g.imageSmoothingEnabled = false;

const load = (src: string) =>
  new Promise<HTMLImageElement>((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.src = src;
  });

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function text(str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "center", o = 1) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = "top";
  g.fillStyle = "#0a0014";
  for (let dx = -o; dx <= o; dx++) for (let dy = -o; dy <= o + 1; dy++) g.fillText(str, x + dx, y + dy);
  g.fillStyle = color;
  g.fillText(str, x, y);
}

function chroma(str: string, x: number, y: number, size: number, color: string, spread = 2) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "top";
  g.globalCompositeOperation = "lighter";
  g.fillStyle = "rgba(255,0,80,0.85)";
  g.fillText(str, x - spread, y);
  g.fillStyle = "rgba(0,240,255,0.85)";
  g.fillText(str, x + spread, y);
  g.globalCompositeOperation = "source-over";
  text(str, x, y, size, color, "center", size >= 16 ? 2 : 1);
}

function rainbow(str: string, cx: number, y: number, size: number, h0: number) {
  g.font = `${size}px ${FONT}`;
  const w = g.measureText(str).width;
  let x = cx - w / 2;
  for (let i = 0; i < str.length; i++) {
    const cw = g.measureText(str[i]).width;
    text(str[i], x, y + Math.round(Math.sin(i * 0.9) * 2), size, hue(h0 + i * 26, 62), "left", 2);
    x += cw;
  }
}

async function main() {
  await document.fonts.load(`16px ${FONT}`);
  const tiles = await load("./kenney/tiles.png");
  const tile = (idx: number, x: number, y: number) =>
    g.drawImage(tiles, (idx % 20) * 18, Math.floor(idx / 20) * 18, 18, 18, Math.round(x), Math.round(y), 18, 18);
  const sprites = buildSprites();

  // cielo notturno
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0a0322");
  sky.addColorStop(0.55, "#2a0a4a");
  sky.addColorStop(1, "#7a1060");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = rnd() > 0.8 ? "#ffffff" : "rgba(255,255,255,0.4)";
    g.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * H * 0.75), 1, 1);
  }

  // raggi da discoteca dal personaggio
  const cx = 214;
  const cy = 160;
  g.save();
  g.translate(cx, cy);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    g.fillStyle = hue(i * 22 + 280, 55, 0.1);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - 0.11) * 400, Math.sin(a - 0.11) * 400);
    g.lineTo(Math.cos(a + 0.11) * 400, Math.sin(a + 0.11) * 400);
    g.fill();
  }
  g.restore();

  // sole synthwave a strisce + griglia
  const gy = 212;
  const sg = g.createLinearGradient(0, gy - 70, 0, gy);
  sg.addColorStop(0, "#ffe600");
  sg.addColorStop(1, "#ff2bd6");
  g.save();
  g.beginPath();
  g.rect(0, 0, W, gy);
  g.clip();
  g.fillStyle = sg;
  g.beginPath();
  g.arc(W / 2 + 40, gy, 62, Math.PI, 0);
  g.fill();
  g.fillStyle = "#4a0c58";
  for (let k = 0; k < 7; k++) g.fillRect(0, gy - k * k * 1.5 - 3, W, 1 + k * 0.5);
  g.restore();
  g.fillStyle = "#14002a";
  g.fillRect(0, gy, W, H - gy);
  g.strokeStyle = "rgba(255,43,214,0.7)";
  g.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    const y = gy + Math.pow(i / 8, 2) * (H - gy) + 0.5;
    g.beginPath();
    g.moveTo(0, Math.round(y) + 0.5);
    g.lineTo(W, Math.round(y) + 0.5);
    g.stroke();
  }
  for (let i = -14; i <= 14; i++) {
    g.beginPath();
    g.moveTo(W / 2 + 40 + i * 7, gy);
    g.lineTo(W / 2 + 40 + i * 50, H);
    g.stroke();
  }

  // muri con casse
  for (const x0 of [0, W - 18]) {
    for (let y = 0; y < H; y += 18) tile(121, x0, y);
    g.fillStyle = "rgba(20,0,40,0.55)";
    g.fillRect(x0, 0, 18, H);
    for (let y = 30; y < H; y += 80) {
      g.fillStyle = "#111";
      g.fillRect(x0 + 2, y, 14, 26);
      g.fillStyle = "#2b2b2b";
      g.beginPath();
      g.arc(x0 + 9, y + 18, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = NEON[(y / 80) % NEON.length | 0];
      g.beginPath();
      g.arc(x0 + 9, y + 18, 2, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = "lighter";
    g.fillStyle = "rgba(255,43,214,0.6)";
    g.fillRect(x0 === 0 ? 17 : W - 19, 0, 2, H);
    g.globalCompositeOperation = "source-over";
  }

  // piattaforme a scala con alone neon
  const plats: [number, number, number][] = [
    [26, 224, 5],
    [112, 206, 4],
    [196, 216, 5],
    [28, 132, 4],
    [240, 116, 3],
  ];
  plats.forEach(([x, y, n], k) => {
    g.globalCompositeOperation = "lighter";
    g.fillStyle = hue(300 + k * 50, 55, 0.35);
    g.fillRect(x - 3, y + 16, n * 18 + 6, 5);
    g.globalCompositeOperation = "source-over";
    for (let i = 0; i < n; i++) tile(i === 0 ? 1 : i === n - 1 ? 3 : 2, x + i * 18, y);
  });
  // monete
  for (const [x, y] of [[36, 112], [54, 112], [72, 112], [249, 96], [267, 96]]) tile(151, x, y);
  // cartello piano
  tile(86, 114, 188);
  text("10", 123, 192, 8, "#ffe600");

  // scia arcobaleno + personaggio in salto con giravolta
  const frame: FrameName = "jump";
  const Z = 3;
  const trail: [number, number][] = [
    [136, 196], [152, 188], [167, 180], [181, 173], [194, 167],
  ];
  g.save();
  g.globalCompositeOperation = "lighter";
  trail.forEach(([x, y], i) => {
    const c = document.createElement("canvas");
    c.width = SPRITE_W;
    c.height = SPRITE_H;
    const cg = c.getContext("2d")!;
    cg.drawImage(sprites[frame][0], 0, 0);
    cg.globalCompositeOperation = "source-in";
    cg.fillStyle = NEON[i % NEON.length];
    cg.fillRect(0, 0, SPRITE_W, SPRITE_H);
    g.globalAlpha = 0.18 + (i / trail.length) * 0.3;
    g.save();
    g.translate(x, y);
    g.rotate(((i + 1) / trail.length) * (Math.PI - 0.3)); // la giravolta si vede nella scia
    g.drawImage(c, (-SPRITE_W * Z) / 2, (-SPRITE_H * Z) / 2, SPRITE_W * Z, SPRITE_H * Z);
    g.restore();
  });
  g.restore();
  g.globalAlpha = 1;
  // particelle
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 30 + rnd() * 50;
    g.fillStyle = NEON[Math.floor(rnd() * NEON.length)];
    const s = rnd() > 0.7 ? 3 : 2;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.8), s, s);
  }
  // onda d'urto
  g.strokeStyle = "rgba(34,243,255,0.8)";
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(cx, cy + 4, 44, 18, 0, 0, Math.PI * 2);
  g.stroke();
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI - 0.22); // gambe all'aria
  g.drawImage(sprites[frame][0], (-SPRITE_W * Z) / 2, (-SPRITE_H * Z) / 2, SPRITE_W * Z, SPRITE_H * Z);
  g.restore();
  // linee di velocità
  g.fillStyle = "rgba(255,255,255,0.8)";
  for (const [x, y, l] of [[176, 140, 18], [170, 152, 26], [180, 164, 14], [168, 176, 20]]) g.fillRect(x - l, y, l, 1);

  // popup combo
  g.save();
  g.translate(212, 86);
  g.rotate(-0.08);
  chroma("ZERO SHOT!", 0, 0, 16, "#ffe600", 2);
  g.restore();
  text("COMBO x9", 212, 106, 8, "#ffffff");

  // titolo
  rainbow("LA TORRE", 92, 12, 16, 300);
  rainbow("DELL'HYPE", 98, 34, 16, 120);
  text("SALI PIU' IN ALTO", 98, 58, 8, "#e6e0ff");
  text("DELL'HYPE DELL'AI", 98, 70, 8, "#e6e0ff");

  // bollino
  g.save();
  g.translate(64, 182);
  g.rotate(-0.12);
  g.fillStyle = "#ffe600";
  g.fillRect(-36, -11, 72, 22);
  g.fillStyle = "#0a0014";
  g.fillRect(-34, -9, 68, 18);
  g.fillStyle = "#ffe600";
  g.fillRect(-33, -8, 66, 16);
  text("GIOCA", 0, -4, 8, "#0a0014", "center", 0);
  g.restore();

  // scanline + vignetta
  g.fillStyle = "rgba(0,0,0,0.14)";
  for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
  const v = g.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 220);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.5)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  void FRAMES;
  document.body.dataset.ready = "1";
}
void main();
