// Grafica "art toy" piatta: sprite generati con Codex image_gen (art/raw/gen.sh), scontornati da tools/art.sh in
// public/art. Il gioco ragiona in pixel di gioco e disegna sul canvas a piena risoluzione (scala RES) con lo
// smussamento acceso; ogni immagine si riduce una volta sola alla misura giusta e resta in cache.

const load = (n: string) => {
  const i = new Image();
  i.decoding = "async";
  i.src = `art/${n}.png`;
  return i;
};
export type Img = HTMLImageElement;

export const FRAMES = ["idle", "run1", "run2", "jump", "fall"] as const;
export type FrameName = (typeof FRAMES)[number];

export const A = {
  hero: Object.fromEntries(FRAMES.map((f) => [f, load(f)])) as Record<FrameName, Img>,
  coin: load("coin"),
  gpu: load("gpu"),
  sign: load("sign"),
  bell: load("bell"),
  sparkle: load("sparkle"),
  speaker: load("speaker"),
  critters: [0, 1, 2, 3, 4, 5].map((k) => load(`critter-${k}`)),
};

export const ready = (i: Img) => i.complete && i.naturalWidth > 0;

let RES = 2;
const cache = new Map<string, HTMLCanvasElement>();
export function setRes(r: number) {
  if (Math.abs(r - RES) > 1e-3) cache.clear();
  RES = r;
}

function scaled(i: Img, h: number, tint?: string): HTMLCanvasElement {
  const ph = Math.max(1, Math.round(h * RES));
  const key = `${i.src}|${ph}|${tint ?? ""}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 500) cache.clear();
    c = document.createElement("canvas");
    c.height = ph;
    c.width = Math.max(1, Math.round((i.naturalWidth / i.naturalHeight) * ph));
    const x = c.getContext("2d")!;
    x.imageSmoothingQuality = "high";
    let src: CanvasImageSource = i;
    let sw = i.naturalWidth;
    let sh = i.naturalHeight;
    while (sh / 2 > ph * 1.01) {
      const t = document.createElement("canvas");
      t.width = Math.ceil(sw / 2);
      t.height = Math.ceil(sh / 2);
      const tx = t.getContext("2d")!;
      tx.imageSmoothingQuality = "high";
      tx.drawImage(src, 0, 0, t.width, t.height);
      src = t;
      sw = t.width;
      sh = t.height;
    }
    x.drawImage(src, 0, 0, c.width, c.height);
    if (tint) {
      x.globalCompositeOperation = "source-atop";
      x.fillStyle = tint;
      x.fillRect(0, 0, c.width, c.height);
    }
    cache.set(key, c);
  }
  return c;
}

/** Larghezza in pixel di gioco di un'immagine disegnata alta h. */
export const wOf = (i: Img, h: number) => (ready(i) ? (i.naturalWidth / i.naturalHeight) * h : h);

/** Disegna un'immagine alta h con il punto d'ancoraggio (ax, ay) in (x, y). */
export function put(
  g: CanvasRenderingContext2D,
  i: Img,
  x: number,
  y: number,
  h: number,
  o: { ax?: number; ay?: number; flip?: boolean; rot?: number; sx?: number; sy?: number; alpha?: number; tint?: string } = {},
) {
  if (!ready(i)) return;
  const w = wOf(i, h);
  const ax = o.ax ?? 0.5;
  const ay = o.ay ?? 0.5;
  const c = scaled(i, h * Math.max(1, o.sy ?? 1), o.tint);
  g.save();
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  g.translate(x, y);
  if (o.rot) g.rotate(o.rot);
  g.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
  g.drawImage(c, -w * ax, -h * ay, w, h);
  g.restore();
}
