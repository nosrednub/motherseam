// Starry, nebula-washed skies with drifting clouds and far-off silhouettes, per world.

import { makeCanvas, hash3, Rng } from '@games/engine';
import type { Theme } from '../core/level';
import { PALETTES } from './palette';
import { Pix, css, shade } from './pix';

const skyCache = new Map<string, HTMLCanvasElement>();
const cloudCache = new Map<Theme, HTMLCanvasElement[]>();

function sky(theme: Theme, w: number, h: number): HTMLCanvasElement {
  const key = `${theme}:${w}x${h}`;
  let c = skyCache.get(key);
  if (c) return c;
  const pal = PALETTES[theme];
  c = makeCanvas(w, h);
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, pal.sky[0]);
  grad.addColorStop(0.55, pal.sky[1]);
  grad.addColorStop(1, pal.sky[2]);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // nebula: soft blobs, then dithered so it stays pixel-y
  const rng = new Rng(`sky-${theme}`);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(0, w), y = rng.range(0, h * 0.8), r = rng.range(60, 180);
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, pal.nebula + '55');
    rg.addColorStop(1, pal.nebula + '00');
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const img = g.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const q = 6;
      const dither = ((x + y * 2) % 4) * 1.5 - 2;
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round((img.data[i + k] + dither) / q) * q;
    }
  g.putImageData(img, 0, 0);

  // stars
  g.fillStyle = pal.starColor;
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = Math.floor(rng.range(0, w)), y = Math.floor(rng.range(0, h * 0.85));
    g.globalAlpha = rng.range(0.3, 1);
    g.fillRect(x, y, 1, 1);
    if (rng.chance(0.08)) {
      g.globalAlpha *= 0.5;
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 1, 1, 3);
    }
  }
  g.globalAlpha = 1;

  // far silhouettes along the bottom
  g.fillStyle = pal.silhouette;
  const base = h * 0.82;
  for (let x = 0; x < w; x++) {
    let top = base + Math.sin(x * 0.02) * 10 + Math.sin(x * 0.07) * 4;
    if (theme === 'temple' && x % 70 < 10) top -= 40 + (x % 140 < 70 ? 20 : 0);
    if (theme === 'foundry' && x % 90 < 8) top -= 60;
    if (theme === 'frost') top -= Math.max(0, 50 - Math.abs((x % 120) - 60) * 1.6);
    if (theme === 'jungle' && hash3(Math.floor(x / 12), 0, 1) > 0.5) top -= 14 + Math.abs(Math.sin(x * 0.5)) * 6;
    g.fillRect(x, Math.floor(top), 1, h - Math.floor(top));
  }
  skyCache.set(key, c);
  return c;
}

function clouds(theme: Theme): HTMLCanvasElement[] {
  let list = cloudCache.get(theme);
  if (list) return list;
  const pal = PALETTES[theme];
  list = [];
  for (let v = 0; v < 5; v++) {
    const w = 60 + v * 14, h = 22 + (v % 3) * 6;
    const p = new Pix(w, h);
    const rng = new Rng(`cloud-${theme}-${v}`);
    const puffs = Array.from({ length: 6 }, () => [rng.range(10, w - 10), rng.range(h * 0.45, h - 6), rng.range(6, 12)]);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let inside = 0;
        for (const [cx, cy, r] of puffs) inside = Math.max(inside, 1 - Math.hypot(x - cx, (y - cy) * 1.4) / r);
        if (inside <= 0) continue;
        const shadeAmt = y > h * 0.65 ? -0.15 : inside > 0.6 ? 0.05 : 0;
        const c = shade(pal.cloud, shadeAmt);
        p.set(x, y, [c[0], c[1], c[2], Math.round(pal.cloud[3] * Math.min(1, inside * 2.5))]);
      }
    list.push(p.canvas());
  }
  cloudCache.set(theme, list);
  return list;
}

export function drawBackground(ctx: CanvasRenderingContext2D, theme: Theme, time: number, w: number, h: number, camX = 0) {
  ctx.drawImage(sky(theme, w, h), 0, 0);
  const cl = clouds(theme);
  for (let i = 0; i < 7; i++) {
    const img = cl[i % cl.length];
    const speed = 4 + (i % 3) * 3;
    const span = w + img.width + 40;
    const x = ((i * 137 + time * speed - camX * 0.1) % span + span) % span - img.width;
    const y = 20 + ((i * 53) % Math.max(1, h - 120));
    ctx.drawImage(img, Math.floor(x), Math.floor(y));
  }
}

export function themeCss(theme: Theme) {
  return css(PALETTES[theme].cloud);
}
