// Copertina per itch.io (630x500), nello stile art toy del gioco. Usa gli sprite di dist/art.
const W = 630;
const H = 500;
const INK = "#1b1020";
const POP = ["#ff3d8b", "#1fb6ff", "#7ed321", "#ffd60a", "#ff7a1a", "#8a5cff"];

const canvas = document.getElementById("cover") as HTMLCanvasElement;
// ?s=3 disegna a 3x (sfondo del banner della landing), ?notitle senza titolo e combo
const qs = new URLSearchParams(location.search);
const S = Number(qs.get("s") || 1);
const NOTITLE = qs.has("notitle");
canvas.width = W * S;
canvas.height = H * S;
canvas.style.width = `${W * S}px`;
canvas.style.height = `${H * S}px`;
const g = canvas.getContext("2d")!;
g.scale(S, S);

const load = (n: string) =>
  new Promise<HTMLImageElement>((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.src = `art/${n}.png`;
  });

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function put(i: HTMLImageElement, x: number, y: number, h: number, rot = 0, flip = false) {
  const w = (i.naturalWidth / i.naturalHeight) * h;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(flip ? -1 : 1, 1);
  g.drawImage(i, -w / 2, -h / 2, w, h);
  g.restore();
}

function text(str: string, x: number, y: number, font: string, color: string, lw: number, align: CanvasTextAlign = "center") {
  g.font = font;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.strokeText(str, x, y + lw * 0.5);
  g.fillText(str, x, y + lw * 0.5);
  g.strokeText(str, x, y);
  g.fillStyle = color;
  g.fillText(str, x, y);
}

function rainbow(str: string, cx: number, y: number, size: number, k0: number) {
  const font = `${size}px 'Permanent Marker'`;
  g.font = font;
  let x = cx - g.measureText(str).width / 2;
  for (let i = 0; i < str.length; i++) {
    g.font = font;
    const w = g.measureText(str[i]).width;
    text(str[i], x + w / 2, y + Math.sin(i * 0.9) * 5, font, POP[(i + k0) % POP.length], size * 0.2);
    x += w;
  }
}

function bubble(x: number, y: number, w: number, fill: string, dir: number) {
  const h = 26;
  const tx = dir > 0 ? x + w - 22 : x + 22;
  const path = () => {
    g.beginPath();
    g.roundRect(x, y, w, h, 12);
    g.moveTo(tx - 7, y + h);
    g.lineTo(tx + dir * 12, y + h + 11);
    g.lineTo(tx + 7, y + h);
  };
  g.save();
  g.translate(0, 5);
  path();
  g.fillStyle = "rgba(27,16,32,0.35)";
  g.fill();
  g.restore();
  path();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 3.5;
  g.strokeStyle = INK;
  g.lineJoin = "round";
  path();
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x + 12, y + 7);
  g.lineTo(x + Math.min(w * 0.35, 60), y + 7);
  g.stroke();
}

async function main() {
  await document.fonts.load("40px 'Permanent Marker'");
  await document.fonts.load("20px 'Lilita One'");
  const [jump, coin, gpu, ...critters] = await Promise.all(
    ["jump", "coin", "gpu", "critter-0", "critter-1", "critter-2", "critter-3", "critter-4", "critter-5"].map(load),
  );
  // cielo rosa con pois
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#ffd6ea");
  grad.addColorStop(1, "#ff8fc6");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // raggi
  g.save();
  g.translate(W / 2, 300);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    g.fillStyle = i % 2 ? "rgba(255,255,255,0.28)" : "rgba(255,214,10,0.22)";
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - 0.14) * 700, Math.sin(a - 0.14) * 700);
    g.lineTo(Math.cos(a + 0.14) * 700, Math.sin(a + 0.14) * 700);
    g.fill();
  }
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.25)";
  for (let r = 0; r < 12; r++)
    for (let c = 0; c < 15; c++) {
      g.beginPath();
      g.arc(c * 46 + (r % 2 ? 23 : 0), r * 46, 7, 0, Math.PI * 2);
      g.fill();
    }
  // muri
  for (const x of [0, W - 40]) {
    g.fillStyle = "#7b3fe4";
    g.fillRect(x, 0, 40, H);
  }
  g.fillStyle = INK;
  g.fillRect(37, 0, 4, H);
  g.fillRect(W - 41, 0, 4, H);
  // mostriciattoli di sfondo
  const spots: [number, number][] = [[90, 175], [545, 165], [80, 330], [560, 330], [150, 440], [490, 445]];
  spots.forEach(([x, y], k) => {
    g.globalAlpha = 0.85;
    put(critters[k], x, y, 52 + rnd() * 14, (rnd() - 0.5) * 0.4, rnd() < 0.5);
  });
  g.globalAlpha = 1;
  // coriandoli
  for (let i = 0; i < 60; i++) {
    g.fillStyle = POP[i % POP.length];
    g.beginPath();
    g.arc(50 + rnd() * (W - 100), rnd() * H, 2 + rnd() * 2.5, 0, Math.PI * 2);
    g.fill();
  }
  // piattaforme a bolla
  bubble(190, 455, 250, "#ff5fa2", -1);
  bubble(330, 380, 160, "#f4f7ff", 1);
  bubble(120, 300, 150, "#ffd21f", -1);
  // monete e GPU
  for (const x of [365, 395, 425]) put(coin, x, 362, 26);
  put(gpu, 195, 278, 38, -0.1);
  // eroe che salta
  put(jump, 300, 285, 150, -0.12);
  if (NOTITLE) return;
  // titolo
  text("GIORNO 1/31", W / 2, 36, "22px 'Lilita One'", "#ffd60a", 6);
  rainbow("LA TORRE", W / 2, 92, 64, 0);
  rainbow("DELL'HYPE", W / 2, 158, 64, 3);
  // combo
  g.save();
  g.translate(500, 250);
  g.rotate(0.12);
  text("ZERO SHOT!", 0, 0, "30px 'Permanent Marker'", "#ffd60a", 7);
  text("COMBO x9", 0, 30, "18px 'Lilita One'", "#ffffff", 5);
  g.restore();
}
main();
