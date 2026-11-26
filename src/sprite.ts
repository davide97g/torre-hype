// Davide in pixel art, 16x24, disegnato a mano carattere per carattere.
// Legenda: . vuoto, H capelli, h riflesso capelli, S pelle, s pelle in ombra, G montatura occhiali,
// L lente, E occhio, M baffi, W bianco (denti/scarpe), w scarpe in ombra, T maglietta nera,
// t riflesso maglietta, N collana, P pantaloni, p pantaloni in ombra.

const PAL: Record<string, string> = {
  H: "#2a201d",
  h: "#4b3a33",
  S: "#e9b995",
  s: "#c88e6c",
  G: "#141414",
  L: "#a9c7d6",
  E: "#141414",
  M: "#5b4031",
  W: "#f2f2ee",
  w: "#b9b9b4",
  T: "#1c1c22",
  t: "#3a3a46",
  N: "#d4d4dc",
  P: "#8f8b84",
  p: "#6c6964",
};

const HEAD = [
  "......HHHH......",
  "....HHhHHhHH....",
  "...HHhHHHHhHH...",
  "..HHHHHHHHHHHH..",
  "..HHHSSSSSSHHH..",
  "..HHSSSSSSSSSH..",
  "..HSGGGGSGGGGS..",
  "..HSGLEGGGLEGS..",
  "..HSGGGGSGGGGS..",
  "..HSSSSSsSSSSS..",
  "...SSSMMMMSSSs..",
  "...SSSSWWSSSs...",
  "....sSSSSSSs....",
];

const BODY_IDLE = [
  ".....sSSSs......",
  "...TTTTNTNTTTT..",
  "..TTtTTTNTTTtTT.",
  "..TTtTTTTTTTtTT.",
  "..STtTTTTTTTtTS.",
  "...TTTTTTTTTT...",
];
const BODY_ARMS_UP = [
  ".S...sSSSs....S.",
  ".T.TTTTNTNTTTT.T",
  "..TTtTTTNTTTtTT.",
  "..TTtTTTTTTTtTT.",
  "..TTtTTTTTTTtTT.",
  "...TTTTTTTTTT...",
];

const LEGS_STAND = [
  "....PPPPPPPP....",
  "....PPPp.PPPp...",
  "....PPPp.PPPp...",
  "....WWWW.WWWW...",
  "....wwww.wwww...",
];
const LEGS_STRIDE = [
  "....PPPPPPPP....",
  "...PPPp..PPPp...",
  "..PPPp....PPp...",
  ".WWWW.....WWWW..",
  ".wwww.....wwww..",
];
const LEGS_TUCK = [
  "....PPPPPPPP....",
  "...PPPPPPPPPP...",
  "...WWWW..WWWW...",
  "...wwww..wwww...",
  "................",
];

export const FRAMES = {
  idle: [...HEAD, ...BODY_IDLE, ...LEGS_STAND],
  run1: [...HEAD, ...BODY_IDLE, ...LEGS_STRIDE],
  run2: [...HEAD, ...BODY_IDLE, ...LEGS_STAND],
  jump: [...HEAD, ...BODY_ARMS_UP, ...LEGS_TUCK],
  fall: [...HEAD, ...BODY_ARMS_UP, ...LEGS_STAND],
};
export type FrameName = keyof typeof FRAMES;

export const SPRITE_W = 16;
export const SPRITE_H = 24;

function render(rows: string[], flip: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const g = c.getContext("2d")!;
  rows.forEach((row, y) => {
    for (let x = 0; x < SPRITE_W; x++) {
      const ch = row[x];
      if (!ch || ch === ".") continue;
      g.fillStyle = PAL[ch];
      g.fillRect(flip ? SPRITE_W - 1 - x : x, y, 1, 1);
    }
  });
  return c;
}

export function buildSprites() {
  const out = {} as Record<FrameName, [HTMLCanvasElement, HTMLCanvasElement]>;
  for (const k of Object.keys(FRAMES) as FrameName[]) out[k] = [render(FRAMES[k], false), render(FRAMES[k], true)];
  return out;
}
