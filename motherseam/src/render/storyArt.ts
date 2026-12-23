// Story-card backdrops, built from the game's own iso cubes and sprites: the broken Motherseam, the
// Jungle Ruins, and the mountain giving up the Earth core.

import { T } from '../core/level';
import { getArt } from './art';
import { adventureArt } from './adventureArt';
import { Pix, hex, mix, type RGBA } from './pix';

export type Backdrop = 'lode' | 'jungle' | 'core';

/** Lay out iso cubes: (x, z) on the ground plan, `h` cubes high, from an origin; drawn back to front. */
function pile(ctx: CanvasRenderingContext2D, ox: number, oy: number, cells: [number, number, number, number?][]) {
  const art = getArt('jungle');
  const list: { k: number; draw: () => void }[] = [];
  for (const [x, z, h, tile = T.STONE] of cells)
    for (let y = 0; y < h; y++) {
      const top = y === h - 1;
      const t = top ? tile : T.STONE;
      const img = (top ? art.cube : art.cubeBare)[t][(x * 3 + z + y) % 4];
      list.push({ k: x + z + y * 0.01, draw: () => ctx.drawImage(img, ox + (x - z) * 16, oy + (x + z) * 8 - y * 16) });
    }
  list.sort((a, b) => a.k - b.k).forEach((i) => i.draw());
}

let shards: HTMLCanvasElement[] | null = null;

/** The four pieces of the Lode, each in its element's colour. */
function lodeShards(): HTMLCanvasElement[] {
  if (shards) return shards;
  const tints: RGBA[] = [hex('#c08a40'), hex('#40a0ff'), hex('#ff6a20'), hex('#d8f4ff')];
  shards = tints.map((tint, q) => {
    const p = new Pix(24, 24);
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 24; x++) {
        // one quarter of a gem: a diamond cut along its two diagonals
        const dx = x - 11.5, dy = y - 11.5;
        if (Math.abs(dx) + Math.abs(dy) > 11) continue;
        const quarter = dy < 0 ? (dx < 0 ? 0 : 1) : dx < 0 ? 2 : 3;
        if (quarter !== q) continue;
        const shine = Math.max(0, 1 - Math.hypot(dx + 4, dy + 4) / 10);
        p.set(x, y, mix(mix(hex('#ffd040'), tint, 0.45), hex('#ffffff'), shine * 0.7));
      }
    p.outline(hex('#3a2408'));
    return p.canvas();
  });
  return shards;
}

export function drawBackdrop(ctx: CanvasRenderingContext2D, kind: Backdrop, time: number, w: number) {
  const art = getArt('jungle');
  const bob = (k: number) => Math.round(Math.sin(time * 1.3 + k) * 2);
  if (kind === 'lode') {
    // the Motherseam, broken: four shards drifting apart, with a warden on either side
    const cx = w / 2, cy = 80;
    const spread = 5 + Math.sin(time * 0.8) * 2;
    lodeShards().forEach((img, q) => {
      const sx = q % 2 ? 1 : -1, sy = q < 2 ? -1 : 1;
      // each shard sits where it belongs in the whole gem; the spread pushes them apart
      ctx.drawImage(img, Math.round(cx - 24 + sx * spread), Math.round(cy - 24 + sy * spread + bob(q)), 48, 48);
    });
    // a faint golden glow where the Lode was whole
    glow(ctx, cx, cy, 46, 0.07);
    ctx.drawImage(art.wardens[0].stand.right[0], cx - 120, cy + 10 + bob(5));
    ctx.drawImage(art.wardens[0].stand.left[0], cx + 104, cy + 10 + bob(6));
    return;
  }
  if (kind === 'jungle') {
    // terraces climbing to a mountain, a river in its gorge, a ruined pillar, and the runner
    const ox = w / 2 - 16, oy = 80;
    const cells: [number, number, number, number?][] = [];
    for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) cells.push([x, z, 1 + Math.max(0, 3 - Math.max(x, z)), T.BRICK]);
    for (let z = 0; z < 6; z++) cells.push([7, z, 1, T.STONE]);
    for (const [x, z] of [[8, 1], [8, 2], [9, 1]]) cells.push([x, z, 1, T.BRICK]);
    pile(ctx, ox - 40, oy, cells);
    // the river down the gorge
    ctx.fillStyle = 'rgba(56,140,230,0.7)';
    for (let z = 0; z < 6; z++) ctx.fillRect(ox - 40 + (6 - z) * 16 + 4, oy + (6 + z) * 8 + 26, 24, 4);
    ctx.drawImage(art.runner.stand.right[0], ox - 40 + (5 - 5) * 16 + 8, oy + 10 * 8 - 16 - 2 + bob(1));
    ctx.drawImage(adventureArt().door.shut, ox - 40 + (0 - 0) * 16 + 7, oy - 3 * 16 - 10);
    return;
  }
  // the core: the mountain with the Earth core shining at its summit, and the Pickaxe
  const ox = w / 2 - 16, oy = 110;
  const cells: [number, number, number, number?][] = [];
  for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) cells.push([x, z, 1 + Math.max(0, 3 - Math.max(Math.abs(x - 2), Math.abs(z - 2)) * 1.5) | 0, T.BRICK]);
  pile(ctx, ox, oy, cells);
  // just above the summit cube (x = z = 2, four cubes high)
  const gx = ox, gy = oy + 4 * 8 - 4 * 16 - 20 + bob(2);
  glow(ctx, gx + 16, gy + 16, 26, 0.12 + 0.06 * Math.sin(time * 3));
  // the core: a piece of the Lode, whole again in the mountain's heart
  for (const img of lodeShards()) ctx.drawImage(img, gx + 4, gy + 4, 24, 24);
  ctx.drawImage(adventureArt().relic.pickaxe, gx + 40, gy + 30, 24, 24);
}

/** A soft round glow: rings of faint gold, brighter toward the middle. */
function glow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha: number) {
  for (let k = r; k > 4; k -= 6) {
    ctx.fillStyle = `rgba(255,208,64,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, k, 0, Math.PI * 2);
    ctx.fill();
  }
}
