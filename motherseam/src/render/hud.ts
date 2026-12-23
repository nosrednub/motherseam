// Bottom status bar in the classic style: timer, level, gold, lives, score.

import { drawText } from '@games/engine';
import type { Theme } from '../core/level';
import { BREATH_MAX, POWER_TIME } from '../core/sim';
import { getArt } from './art';
import { bevel } from '../game/ui';
import { firstKey } from '../game/settings';
import { BOMB_NAMES, POWER } from '../core/level';
import { bombSprite, BOMB_COLORS, powerSprite } from './devices';

export interface HudInfo {
  theme: Theme;
  time: number;
  level: string;
  gold: number;
  goldTotal: number;
  /** Lives left; left out where there are none (the adventure's vaults). */
  lives?: number;
  score: number;
  breath: number;
  /** Seconds of air when full (more with a Diving helm). */
  breathMax?: number;
  title: string;
  mode: 'side' | 'iso';
  /** The power-up being held, and seconds left if it's running. */
  power?: { code: number; left: number; mines: number };
  /** Bombs carried: the selected type and how many of it, plus powder kegs. */
  bombs?: { type: number; count: number; total: number; gas: number };
}

export const HUD_H = 24;

/** Power-up names short enough for the HUD slot. */
const SHORT: Record<number, string> = {
  [POWER.LIFE]: 'LIFE', [POWER.GHOSTLIGHT]: 'GHOST', [POWER.BRICKSKIN]: 'BRICK', [POWER.BOULDER]: 'BOULDER',
  [POWER.TREAD_MINE]: 'TREAD', [POWER.PLUNGER]: 'PLUNGER', [POWER.MASK]: 'MASK', [POWER.FOOLS_GOLD]: 'FOOLS',
};

export function drawHud(ctx: CanvasRenderingContext2D, y: number, w: number, info: HudInfo) {
  const art = getArt(info.theme);
  const g = ctx.createLinearGradient(0, y, 0, y + HUD_H);
  g.addColorStop(0, '#3a3a42');
  g.addColorStop(1, '#141418');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, w, HUD_H);
  ctx.fillStyle = '#6a6a76';
  ctx.fillRect(0, y, w, 1);

  const box = (x: number, bw: number) => bevel(ctx, x, y + 4, bw, 16, '#0c0c10', '#08080c', '#5a5a66');
  const txt = (s: string, x: number, color = '#e8e8f0') => drawText(ctx, s, x, y + 9, { color, shadow: null });

  // timer
  box(6, 50);
  const t = Math.floor(info.time);
  txt(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 12);
  // level
  box(60, 41);
  txt(info.level, 65, '#ffe080');
  // gold
  box(104, 64);
  ctx.drawImage(art.gold[0], 108, y + 6);
  txt(`${info.goldTotal - info.gold}/${info.goldTotal}`, 124, info.gold === 0 ? '#80ff90' : '#ffffff');
  // lives
  if (info.lives !== undefined) {
    box(174, 40);
    ctx.drawImage(art.runner.stand.right[0], 175, y + 4, 14, 14);
    txt(`${info.lives}`, 194);
  }
  // score
  box(220, 64);
  txt(String(info.score).padStart(7, '0'), 226);
  // breath meter (only while holding breath)
  const airMax = info.breathMax ?? BREATH_MAX;
  if (info.breath < airMax - 0.01) {
    box(290, 70);
    txt('AIR', 295, '#a8ecff');
    const frac = Math.max(0, Math.min(1, info.breath / airMax));
    ctx.fillStyle = '#1a2a3a';
    ctx.fillRect(316, y + 9, 40, 6);
    ctx.fillStyle = frac > 0.35 ? '#5ad0ff' : '#ff5040';
    ctx.fillRect(316, y + 9, Math.round(40 * frac), 6);
  }
  if (info.bombs) {
    const b = info.bombs;
    box(364, 46);
    ctx.drawImage(bombSprite(b.type, false), 367, y + 6);
    txt(`${BOMB_NAMES[b.type][0]}${b.count}`, 382, BOMB_COLORS[b.type]);
    if (b.gas) txt(`+${b.gas}`, 396, '#ff8060');
  }
  if (info.power) {
    const pw = info.power;
    const x0 = 488;
    // glows while running, with a bar for the time left
    bevel(ctx, x0 - 74, y + 4, 70, 16, pw.left > 0 ? '#2a3a20' : '#0c0c10', '#08080c', pw.left > 0 ? '#a0ff80' : '#5a5a66');
    ctx.drawImage(powerSprite(pw.code), x0 - 72, y + 6);
    drawText(ctx, SHORT[pw.code] ?? '', x0 - 58, y + 6, { color: '#e8e8f0', shadow: null });
    if (pw.code === POWER.TREAD_MINE) drawText(ctx, `x${pw.mines}`, x0 - 24, y + 6, { color: '#ffd080', shadow: null });
    if (pw.left > 0) {
      ctx.fillStyle = '#a0ff80';
      ctx.fillRect(x0 - 58, y + 15, Math.round(52 * Math.min(1, pw.left / POWER_TIME)), 2);
    }
  }
  // world name (and the dig keys while there's room)
  box(492, w - 498);
  drawText(ctx, info.title, 498, y + 9, { color: '#d8c890', shadow: null });
  if (!info.power) drawText(ctx, `${firstKey('digLeft')}/${firstKey('digRight')} DIG`, w - 12, y + 9, { color: '#7a7a88', shadow: null, align: 'right' });
}
