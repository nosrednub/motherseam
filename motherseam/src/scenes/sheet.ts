// Developer mode: a contact sheet of ten 2D levels at a time (a designed chapter), drawn as small
// maps with each level's idea under it - for looking a chapter over as a whole: its shapes, its
// starts and exits, how it ramps.

import { drawText } from '@games/engine';
import type { Level } from '../core/level';
import { thumbnail } from '../render/minimap';
import { drawBackground } from '../render/background';
import { WORLDS, campaignLevel, levelSource, type Track } from '../game/campaign';
import { designedLevels, chapterOf } from '../levels';
import { panel } from '../game/ui';
import { W, H, type Game, type Scene } from '../game/game';
import { PlayScene } from './play';

const PX = 4;
/** Every thumbnail fits the box a 28 x 16 level fills at PX pixels a cell; bigger levels shrink to fit. */
const BOX_W = 28 * PX, BOX_H = 16 * PX;

export class SheetScene implements Scene {
  constructor(
    private game: Game,
    private world: number,
    private from: number,
    private back: Scene,
    private track: Track = 'side',
  ) {}

  private cache: { from: number; list: { level: Level; idea: string }[] } | null = null;

  /** The ten levels on show (built once per page). */
  private list(): { level: Level; idea: string }[] {
    if (this.cache?.from === this.from) return this.cache.list;
    const w = WORLDS[this.world];
    const designed = designedLevels(w.id);
    const out: { level: Level; idea: string }[] = [];
    for (let i = this.from; i < Math.min(this.from + 10, w.count[this.track]); i++)
      out.push({ level: campaignLevel(this.world, i, this.track).level, idea: designed[i]?.brief.archetype ?? levelSource(this.world, i, this.track) });
    this.cache = { from: this.from, list: out };
    return out;
  }

  update() {
    const input = this.game.input;
    const ui = this.game.ui;
    const count = WORLDS[this.world].count[this.track];
    if (input.wasPressed('Escape')) return this.game.go(this.back);
    if (input.wasPressed('ArrowRight', 'PageDown') && this.from + 10 < count) this.from += 10;
    if (input.wasPressed('ArrowLeft', 'PageUp') && this.from > 0) this.from -= 10;
    this.list().forEach((_, k) => {
      const [x, y] = this.slot(k);
      if (ui.button(x - 2, y - 2, BOX_W + 4, BOX_H + 4, ''))
        this.game.go(new PlayScene(this.game, { kind: 'campaign', world: this.world, index: this.from + k, track: this.track }));
    });
    if (ui.button(16, H - 30, 80, 22, 'Back')) this.game.go(this.back);
  }

  private slot(k: number): [number, number] {
    return [12 + (k % 5) * 126, 44 + Math.floor(k / 5) * 150];
  }

  draw(ctx: CanvasRenderingContext2D) {
    const w = WORLDS[this.world];
    drawBackground(ctx, w.theme, this.game.time, W, H);
    panel(ctx, 4, 4, W - 8, H - 8, 0.9);
    const ch = chapterOf(w.id, this.from);
    drawText(ctx, `${w.name.toUpperCase()}  ${this.from + 1}-${this.from + 10}${ch ? `  -  CHAPTER ${ch.number}: ${ch.chapter.title.toUpperCase()}` : ''}`, W / 2, 14, { align: 'center', color: '#ffe080' });
    if (ch) drawText(ctx, ch.chapter.role.toUpperCase().slice(0, 96), W / 2, 26, { align: 'center', color: '#c8d0ff' });
    this.game.ui.draw(ctx);
    this.list().forEach(({ level, idea }, k) => {
      const [x, y] = this.slot(k);
      thumbnail(ctx, level, x, y, BOX_W, BOX_H, PX);
      if (level.w !== 28 || level.h !== 16) drawText(ctx, `${level.w}X${level.h}`, x + BOX_W - 2, y + 2, { align: 'right', color: '#a0ffc0' });
      drawText(ctx, `${this.from + k + 1} ${level.name.toUpperCase()}`.slice(0, 19), x, y + BOX_H + 6, { color: '#ffffff' });
      drawText(ctx, idea.toUpperCase().slice(0, 22), x, y + BOX_H + 17, { color: '#80ffb0' });
      drawText(ctx, `${level.goldCount()} GOLD  ${level.wardens.length} WARDENS`, x, y + BOX_H + 28, { color: '#c8d0ff' });
    });
    drawText(ctx, 'LEFT/RIGHT: TEN LEVELS BACK OR ON  -  CLICK A MAP TO PLAY IT  -  ESC BACK', W / 2, H - 22, { align: 'center', color: '#8890b0' });
  }
}
