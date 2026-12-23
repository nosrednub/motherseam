// A level as a little map: the contact sheet's thumbnails, and the minimap in the corner of a big
// level. Terrain in flat colours, gold as yellow dots, wardens in their colours, the runner in white.

import { T, Level } from '../core/level';
import type { Sim } from '../core/sim';
import { minimapScale } from './camera';

const COLOR: Partial<Record<number, string>> = {
  [T.BRICK]: '#b4643c', [T.STONE]: '#7c7c90', [T.WOOD]: '#8a5a2a', [T.CRUMBLE]: '#c89060', [T.TRAP]: '#9c5434',
  [T.LAVA]: '#ff5020', [T.WATER]: '#3878e0', [T.FAN]: '#60e0f0', [T.JET]: '#ff9030', [T.PHASE_ON]: '#a070ff',
  [T.LEVER]: '#ffd040', [T.SWITCH]: '#ffd040', [T.PLATE]: '#ffd040', [T.TRIPWIRE]: '#ffd040', [T.SECRET]: '#c8a040',
};
const WARDEN: Record<string, string> = { chaser: '#ff4040', patrol: '#4080ff', wanderer: '#c060ff' };

/** The map's tiles and gold at `px` pixels a cell (px may be a fraction for very big levels). */
export function drawTerrain(ctx: CanvasRenderingContext2D, lv: Level, x0: number, y0: number, px: number, opts: { exitOpen?: boolean } = {}) {
  ctx.fillStyle = '#0a0a18';
  ctx.fillRect(x0, y0, lv.w * px, lv.h * px);
  const rail = Math.max(1, Math.floor(px / 4));
  const dot = (x: number, y: number, c: string, s = px) => {
    ctx.fillStyle = c;
    ctx.fillRect(x0 + x * px + (px - s) / 2, y0 + y * px + (px - s) / 2, s, s);
  };
  const gold = Math.max(1, Math.round(px / 2));
  for (let y = 0; y < lv.h; y++)
    for (let x = 0; x < lv.w; x++) {
      const t = lv.get(x, y, 0);
      const c = COLOR[t];
      const cx = x0 + x * px, cy = y0 + y * px;
      if (c) dot(x, y, c);
      else if (t === T.LADDER || t === T.HIDDEN_LADDER) {
        ctx.fillStyle = t === T.LADDER ? '#e8c860' : '#e8c86070';
        if (px < 3) ctx.fillRect(cx, cy, px, px);
        else {
          ctx.fillRect(cx, cy, rail, px);
          ctx.fillRect(cx + px - rail, cy, rail, px);
        }
      } else if (t === T.BAR) {
        ctx.fillStyle = lv.getMeta(x, y, 0) ? '#b0b0c0' : '#c8a070';
        ctx.fillRect(cx, cy, px, Math.max(rail, px < 3 ? px / 2 : 1));
      } else if (t === T.PHASE_OFF) {
        if (px >= 3) {
          ctx.strokeStyle = '#a070ff';
          ctx.strokeRect(cx + 0.5, cy + 0.5, px - 1, px - 1);
        }
      } else if (t === T.EXIT) dot(x, y, opts.exitOpen ? '#a0ffc0' : '#40ff80');
      else if (t === T.HIDE) dot(x, y, '#406040');
      if (lv.gold[lv.idx(x, y, 0)]) dot(x, y, '#ffe030', Math.min(px, Math.max(1, gold)));
    }
}

/** Wardens and the runner, from the level's starting places or from a running game. */
export function drawMarkers(ctx: CanvasRenderingContext2D, src: Level | Sim, x0: number, y0: number, px: number) {
  const s = Math.max(2, Math.min(px, Math.round(px * 0.75) || 2));
  // on a very small map a marker is bigger than its cell: keep it inside the map
  const maxX = x0 + Math.floor(src.w * px) - s, maxY = y0 + Math.floor(src.h * px) - s;
  const at = (x: number, y: number): [number, number] => [
    Math.max(x0, Math.min(maxX, Math.round(x0 + x * px + (px - s) / 2))),
    Math.max(y0, Math.min(maxY, Math.round(y0 + y * px + (px - s) / 2))),
  ];
  const dot = (x: number, y: number, c: string) => {
    ctx.fillStyle = c;
    const [dx, dy] = at(x, y);
    ctx.fillRect(dx, dy, s, s);
  };
  if (src instanceof Level) {
    for (const m of src.wardens) dot(m.x, m.y, WARDEN[m.kind ?? 'chaser'] ?? '#ff4040');
    dot(src.player.x, src.player.y, '#ffffff');
    return;
  }
  const sim = src as Sim;
  for (const m of sim.wardens) {
    if (!m.alive) continue;
    const p = sim.pos(m);
    dot(p.x, p.y, WARDEN[m.wardenKind ?? 'chaser'] ?? '#ff4040');
  }
  if (sim.player.alive) {
    const p = sim.pos(sim.player);
    // a dark ring so the runner reads against bright terrain
    ctx.fillStyle = '#000000';
    const [dx, dy] = at(p.x, p.y);
    ctx.fillRect(dx - 1, dy - 1, s + 2, s + 2);
    dot(p.x, p.y, '#ffffff');
  }
}

/** Where a level's thumbnail goes inside a box: the cell size and the top-left corner, centred. */
export function thumbLayout(w: number, h: number, boxW: number, boxH: number, max: number): { px: number; x: number; y: number } {
  const px = minimapScale(w, h, boxW, boxH, max);
  return { px, x: Math.max(0, Math.floor((boxW - w * px) / 2)), y: Math.max(0, Math.floor((boxH - h * px) / 2)) };
}

/** A level's thumbnail, scaled down to fit the box (a 28 x 16 level at `max` pixels a cell). */
export function thumbnail(ctx: CanvasRenderingContext2D, lv: Level, x0: number, y0: number, boxW: number, boxH: number, max: number) {
  const { px, x, y } = thumbLayout(lv.w, lv.h, boxW, boxH, max);
  drawTerrain(ctx, lv, x0 + x, y0 + y, px);
  drawMarkers(ctx, lv, x0 + x, y0 + y, px);
}

/**
 * An iso level seen from above (x across, z down): the top of each column in its tile's colour,
 * lighter the higher it stands. For the adventure's realm map.
 */
export function drawIsoTerrain(ctx: CanvasRenderingContext2D, lv: Level, x0: number, y0: number, px: number) {
  ctx.fillStyle = '#0a0a18';
  ctx.fillRect(x0, y0, lv.w * px, lv.d * px);
  for (let z = 0; z < lv.d; z++)
    for (let x = 0; x < lv.w; x++)
      for (let y = 0; y < lv.h; y++) {
        const t = lv.get(x, y, z);
        if (t === T.EMPTY) continue;
        ctx.fillStyle = t === T.LADDER ? '#9a7040' : t === T.WATER ? '#3878e0' : COLOR[t] ?? '#7c7c90';
        ctx.fillRect(x0 + x * px, y0 + z * px, px, px);
        // higher ground is lighter
        const lift = 1 - y / Math.max(1, lv.h - 1);
        ctx.fillStyle = lift > 0.5 ? `rgba(255,255,255,${((lift - 0.5) * 0.9).toFixed(2)})` : `rgba(0,0,0,${((0.5 - lift) * 0.9).toFixed(2)})`;
        ctx.fillRect(x0 + x * px, y0 + z * px, px, px);
        break;
      }
}
