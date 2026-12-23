// Title, world/level select, quick play, custom level list and help screens.

import { drawText } from '@games/engine';
import { Level, THEMES, type Mode, type Theme } from '../core/level';
import { generate } from '../core/generator';
import { Sim } from '../core/sim';
import { IsoView } from '../render/isoView';
import { drawBackground } from '../render/background';
import { getArt } from '../render/art';
import { PALETTES } from '../render/palette';
import { WORLDS, TRACKS, TRACK_NAMES, trackKey, levelSeed, worldUnlocked, campaignLevel, campaignSpec, levelSource, type Track } from '../game/campaign';
import { puzzleStats } from '../core/solver';
import { loadProgress, loadCustom, deleteCustom, upsertCustom, loadFixes, type CustomLevel } from '../game/store';
import { panel, titleText } from '../game/ui';
import { keysFor, settings } from '../game/settings';
import { ask, tell, giveText, takeText } from '../game/dialog';
import { SettingsScene, DevGuideScene } from './settings';
import { W, H, type Game, type Scene } from '../game/game';
import { PlayScene } from './play';
import { EditorScene } from './editor';
import { SheetScene } from './sheet';
import { AdventureMenuScene } from './adventure';
import { chapterOf } from '../levels';

/** Keyboard + mouse navigation for a vertical list of buttons. */
class Menu {
  sel = 0;
  constructor(private game: Game) {}
  run(items: { label: string; act: () => void; disabled?: boolean }[], x: number, y: number, w: number, h = 22, gap = 4) {
    const input = this.game.input;
    const ui = this.game.ui;
    ui.manual(); // its own arrows
    const n = items.length;
    if (input.wasPressed('ArrowDown', 'KeyS')) this.sel = (this.sel + 1) % n;
    if (input.wasPressed('ArrowUp', 'KeyW')) this.sel = (this.sel + n - 1) % n;
    let fire = -1;
    items.forEach((it, i) => {
      const by = y + i * (h + gap);
      if (ui.hover(x, by, w, h) && ui.mouseMoved()) this.sel = i;
      if (ui.button(x, by, w, h, it.label, { selected: i === this.sel, disabled: it.disabled })) fire = i;
    });
    if (input.wasPressed('Enter', 'Space') && !items[this.sel].disabled) fire = this.sel;
    if (fire >= 0) {
      this.game.synth.tone({ freq: 660, dur: 0.05, vol: 0.08 });
      items[fire].act();
    }
  }
}

// ---------------------------------------------------------------------------------------------

export class TitleScene implements Scene {
  private menu: Menu;
  private demos: { sim: Sim; view: IsoView; theme: Theme }[];

  constructor(private game: Game) {
    this.menu = new Menu(game);
    this.demos = THEMES.map((theme, i) => {
      const lv = generate({ theme, mode: 'iso', difficulty: 0.45, seed: `title-${i}` });
      const sim = new Sim(lv);
      const view = new IsoView(W, H);
      view.layout(sim, undefined, true);
      return { sim, view, theme };
    });
  }

  update() {
    this.menu.run(
      [
        { label: 'Campaign', act: () => this.game.go(new WorldSelectScene(this.game)) },
        { label: 'Adventure', act: () => this.game.go(new AdventureMenuScene(this.game)) },
        { label: 'Quick Play', act: () => this.game.go(new QuickPlayScene(this.game)) },
        { label: 'My Levels', act: () => this.game.go(new MyLevelsScene(this.game)) },
        { label: 'Level Editor', act: () => this.game.go(new EditorScene(this.game)) },
        { label: 'How to Play', act: () => this.game.go(new HelpScene(this.game)) },
        { label: 'Settings', act: () => this.game.go(new SettingsScene(this.game, this)) },
      ],
      W / 2 - 80,
      172,
      160,
      20,
      3,
    );
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = this.game.time;
    const d = this.demos[Math.floor(t / 8) % this.demos.length];
    drawBackground(ctx, d.theme, t, W, H);
    ctx.globalAlpha = 0.55;
    d.view.draw(ctx, d.sim, null, t, { noActors: true });
    ctx.globalAlpha = 1;
    titleText(ctx, 'MOTHERSEAM', W / 2, 44, 5);
    panel(ctx, W / 2 - 128, 93, 256, 20, 0.6);
    drawText(ctx, 'DIG DEEP. RUN FAST. BRING THE GOLD HOME.', W / 2, 100, { align: 'center', color: '#a8f0ff' });
    panel(ctx, W / 2 - 92, 164, 184, 175, 0.7);
    this.game.ui.draw(ctx);
    drawText(ctx, 'ARROWS + ENTER OR MOUSE    M MUTES SOUND', W / 2, H - 14, { align: 'center', color: '#8a8aa0' });
  }
}

// ---------------------------------------------------------------------------------------------

export class WorldSelectScene implements Scene {
  private sel = 0;
  constructor(private game: Game) {
    const prog = loadProgress();
    // start on the furthest unlocked world
    WORLDS.forEach((_, i) => {
      if (worldUnlocked(prog.unlocked, i) && ((prog.unlocked[trackKey(i, 'side')] ?? 0) > 0 || (prog.unlocked[trackKey(i, 'iso')] ?? 0) > 0)) this.sel = i;
    });
  }

  update() {
    const input = this.game.input;
    const ui = this.game.ui;
    const n = WORLDS.length;
    ui.manual(); // arrows pick a world card
    if (input.wasPressed('Escape')) return this.game.go(new TitleScene(this.game));
    if (input.wasPressed('ArrowRight', 'KeyD')) this.sel = (this.sel + 1) % n;
    if (input.wasPressed('ArrowLeft', 'KeyA')) this.sel = (this.sel + n - 1) % n;
    WORLDS.forEach((_, i) => {
      const x = CARD_X0 + i * CARD_STEP;
      if (ui.hover(x, 64, CARD_W, 232) && input.mouse.pressed) this.pick(i);
      if (ui.hover(x, 64, CARD_W, 232) && ui.mouseMoved()) this.sel = i;
    });
    if (input.wasPressed('Enter', 'Space')) this.pick(this.sel);
    if (ui.button(16, H - 34, 80, 22, 'Back')) this.game.go(new TitleScene(this.game));
  }

  private pick(i: number) {
    if (!worldUnlocked(loadProgress().unlocked, i)) {
      this.game.synth.tone({ freq: 110, dur: 0.1, vol: 0.08 });
      return;
    }
    this.game.go(new LevelSelectScene(this.game, i));
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = this.game.time;
    drawBackground(ctx, WORLDS[this.sel].theme, t, W, H);
    titleText(ctx, 'CHOOSE A WORLD', W / 2, 20, 3);
    const prog = loadProgress();
    WORLDS.forEach((w, i) => {
      const x = CARD_X0 + i * CARD_STEP, y = 64;
      const pal = PALETTES[w.theme];
      const art = getArt(w.theme);
      const open = worldUnlocked(prog.unlocked, i);
      panel(ctx, x, y, CARD_W, 232, i === this.sel ? 0.92 : 0.7);
      if (i === this.sel) {
        ctx.fillStyle = '#d8b040';
        ctx.fillRect(x, y, CARD_W, 2);
        ctx.fillRect(x, y + 230, CARD_W, 2);
      }
      const g = ctx.createLinearGradient(0, y + 6, 0, y + 90);
      g.addColorStop(0, pal.sky[0]);
      g.addColorStop(1, pal.sky[2]);
      ctx.fillStyle = g;
      ctx.fillRect(x + 6, y + 6, CARD_W - 12, 84);
      const cx = x + CARD_W / 2 - 16;
      const cubes: [number, number][] = [[0, 44], [-16, 52], [16, 52], [0, 60], [0, 28]];
      cubes.forEach(([dx, dy], k) => ctx.drawImage(art.cube[k === 4 ? 2 : 1][k % 4], cx + dx, y + dy - 12));
      ctx.drawImage(art.runner.stand.right[0], cx + 8, y + 10);
      ctx.drawImage(art.gold[Math.floor(t * 8) % 6], cx - 10, y + 38);
      if (!open) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(x + 6, y + 6, CARD_W - 12, 84);
      }
      wrap(ctx, w.name, x + CARD_W / 2, y + 98, 16, '#fff4c0');
      drawText(ctx, w.element.toUpperCase(), x + CARD_W / 2, y + 120, { align: 'center', color: '#a8d0ff' });
      wrap(ctx, w.blurb, x + CARD_W / 2, y + 138, 17, '#c0c0d0');
      if (open) {
        const side = prog.unlocked[trackKey(i, 'side')] ?? 0, iso = prog.unlocked[trackKey(i, 'iso')] ?? 0;
        drawText(ctx, `2D ${side}/${w.count.side}`, x + CARD_W / 2, y + 204, { align: 'center', color: '#ffe080' });
        // the iso campaign gave way to the Adventure: its old levels are for developers (and Training's iso lessons)
        if (isoTrack(i)) drawText(ctx, `ISO ${iso}/${w.count.iso}`, x + CARD_W / 2, y + 215, { align: 'center', color: '#a8f0ff' });
      }
      else wrap(ctx, `Clear ${w.unlockAfter} levels in ${WORLDS[i - 1].name}`, x + CARD_W / 2, y + 196, 18, '#ff9a80');
    });
    this.game.ui.draw(ctx);
  }
}

/** Training keeps its iso lessons; the elemental worlds' old iso levels are open in developer mode only. */
function isoTrack(world: number): boolean {
  return WORLDS[world].id === 'training' || settings().devMode;
}

const CARD_W = 116;
const CARD_STEP = 124;
const CARD_X0 = (W - (CARD_STEP * 5 - (CARD_STEP - CARD_W))) / 2;

function wrap(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxChars: number, color: string) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) {
      drawText(ctx, line, cx, y, { align: 'center', color });
      y += 10;
      line = w;
    } else line = (line + ' ' + w).trim();
  }
  if (line) drawText(ctx, line, cx, y, { align: 'center', color });
}

// ---------------------------------------------------------------------------------------------

const COLS = 10;
/** Levels on one page of the grid: five rows of ten, a chapter to a row. */
const PAGE = 50;

export class LevelSelectScene implements Scene {
  private sel: number;
  constructor(
    private game: Game,
    private world: number,
    private track: Track = 'side',
  ) {
    if (!isoTrack(world)) this.track = 'side';
    this.sel = this.firstOpen();
  }

  private count() {
    return WORLDS[this.world].count[this.track];
  }

  /** Levels cleared on this track. */
  private cleared() {
    return loadProgress().unlocked[trackKey(this.world, this.track)] ?? 0;
  }

  /** Highest level you can start (developer mode opens them all). */
  private unlocked() {
    return settings().devMode ? this.count() - 1 : this.cleared();
  }

  private firstOpen() {
    return Math.min(this.count() - 1, this.cleared());
  }

  /** Developer mode: what the selected level is made of (built on demand, so moving around stays quick). */
  private infoCache = new Map<string, string[]>();
  private devInfo(i: number): string[] {
    const key = `${this.track}:${i}`;
    let lines = this.infoCache.get(key);
    if (!lines) {
      const { level, difficulty, fixed } = campaignLevel(this.world, i, this.track);
      const kinds = ['chaser', 'patrol', 'wanderer'].map((k) => level.wardens.filter((m) => (m.kind ?? 'chaser') === k).length);
      const st = puzzleStats(level);
      lines = [
        `${level.name.toUpperCase().slice(0, 30)}  -  ${fixed ? 'FIXED' : levelSource(this.world, i, this.track).toUpperCase()}  -  ${levelSeed(this.world, i, this.track)}`,
        `DIFFICULTY ${difficulty.toFixed(2)}   GOLD ${level.goldCount()} (${st.digGold.length} NEED DIGGING)   WARDENS ${level.wardens.length}: ${kinds[0]} DARK ${kinds[1]} BLUE ${kinds[2]} PURPLE   ${level.mode.toUpperCase()} ${level.w}X${level.h}${level.mode === 'iso' ? 'X' + level.d : ''}`,
      ];
      this.infoCache.set(key, lines);
    }
    return lines;
  }

  private exportFixes() {
    const fixes = loadFixes();
    const n = Object.keys(fixes).length;
    if (!n) return void tell('No fixes yet', 'Play a level in developer mode, press L to edit it, and use Save fix.');
    void giveText(
      'Export fixes',
      `${n} fixed level${n === 1 ? '' : 's'}: ${Object.keys(fixes).join(', ')}. Pasted into src/game/fixes.ts they ship with the game.`,
      'motherseam-fixes.json',
      JSON.stringify(fixes),
    );
  }

  private cell(i: number): [number, number] {
    const cols = Math.min(COLS, this.count());
    const x0 = W / 2 - (cols * 54) / 2;
    const k = i % PAGE;
    return [x0 + (k % cols) * 54, 84 + Math.floor(k / cols) * 38];
  }

  /** The levels on the page the selection is on. */
  private page(): number[] {
    const from = Math.floor(this.sel / PAGE) * PAGE;
    return Array.from({ length: Math.min(PAGE, this.count() - from) }, (_, k) => from + k);
  }

  update() {
    const input = this.game.input;
    const ui = this.game.ui;
    const count = this.count();
    const unlocked = this.unlocked();
    ui.manual(); // arrows move round the level grid
    if (input.wasPressed('Escape')) return this.game.go(new WorldSelectScene(this.game));
    // 2D / Iso tabs (Tab switches too)
    if (isoTrack(this.world)) {
      TRACKS.forEach((t, k) => {
        if (ui.button(W / 2 - 104 + k * 108, 52, 100, 20, `${TRACK_NAMES[t]} levels`, { selected: t === this.track })) this.setTrack(t);
      });
      if (input.wasPressed('Tab')) this.setTrack(this.track === 'side' ? 'iso' : 'side');
    }
    const cols = Math.min(COLS, count);
    const mv = (d: number) => (this.sel = Math.max(0, Math.min(count - 1, this.sel + d)));
    if (input.wasPressed('ArrowRight', 'KeyD')) mv(1);
    if (input.wasPressed('ArrowLeft', 'KeyA')) mv(-1);
    if (input.wasPressed('ArrowDown', 'KeyS')) mv(cols);
    if (input.wasPressed('ArrowUp', 'KeyW')) mv(-cols);
    if (input.wasPressed('PageDown')) mv(PAGE);
    if (input.wasPressed('PageUp')) mv(-PAGE);
    // a world bigger than a page is split into pages of 50
    for (let from = 0; count > PAGE && from < count; from += PAGE) {
      const k = from / PAGE;
      if (ui.button(30 + k * 74, 52, 70, 20, `${from + 1}-${Math.min(count, from + PAGE)}`, { selected: Math.floor(this.sel / PAGE) === k })) this.sel = from;
    }
    for (const i of this.page()) {
      const [x, y] = this.cell(i);
      if (ui.button(x, y, 50, 34, `${i + 1}`, { selected: i === this.sel, disabled: i > unlocked })) this.play(i);
    }
    if (input.wasPressed('Enter', 'Space') && this.sel <= unlocked) this.play(this.sel);
    if (ui.button(16, H - 34, 80, 22, 'Back')) this.game.go(new WorldSelectScene(this.game));
    if (settings().devMode) {
      for (const i of this.page()) {
        const [x, y] = this.cell(i);
        if (ui.hover(x, y, 50, 34) && ui.mouseMoved()) this.sel = i;
      }
      if (this.track === 'side' && (ui.button(W - 362, H - 60, 110, 22, 'Sheet (V)') || input.wasPressed('KeyV')))
        this.game.go(new SheetScene(this.game, this.world, Math.floor(this.sel / 10) * 10, this));
      if (ui.button(W - 126, H - 34, 110, 22, 'Export fixes (X)') || input.wasPressed('KeyX')) this.exportFixes();
      if (ui.button(W - 244, H - 34, 110, 22, 'Edit level (E)') || input.wasPressed('KeyE')) this.editLevel(this.sel);
      if (ui.button(W - 362, H - 34, 110, 22, 'Dev help (H)') || input.wasPressed('KeyH')) this.game.go(new DevGuideScene(this.game, this));
    }
  }

  private setTrack(t: Track) {
    this.track = t;
    this.sel = this.firstOpen();
  }

  private editLevel(i: number) {
    const level = campaignLevel(this.world, i, this.track).level;
    this.game.go(new EditorScene(this.game, level, undefined, { world: this.world, index: i, track: this.track }));
  }

  private play(i: number) {
    this.game.go(new PlayScene(this.game, { kind: 'campaign', world: this.world, index: i, track: this.track }));
  }

  draw(ctx: CanvasRenderingContext2D) {
    const w = WORLDS[this.world];
    const count = this.count();
    drawBackground(ctx, w.theme, this.game.time, W, H);
    titleText(ctx, w.name.toUpperCase(), W / 2, 12, 3);
    const dev = settings().devMode;
    drawText(ctx, `${w.element} - ${this.cleared()}/${count} cleared on this track${dev ? '  -  DEVELOPER MODE' : ''}`, W / 2, 40, { align: 'center', color: dev ? '#80ffb0' : '#c8d0ff' });
    const rows = Math.ceil(this.page().length / COLS);
    panel(ctx, 30, 78, W - 60, rows * 38 + 12, 0.6);
    this.game.ui.draw(ctx);
    const prog = loadProgress();
    const fixes = dev ? loadFixes() : {};
    for (const i of this.page()) {
      const [x, y] = this.cell(i);
      // designed chapters run a row each
      const ch = dev && this.track === 'side' && i % COLS === 0 ? chapterOf(w.id, i) : null;
      if (ch) drawText(ctx, `CH${ch.number}`, x - 4, y + 12, { align: 'right', color: '#80ffb0' });
      if (prog.done[levelSeed(this.world, i, this.track)] !== undefined) ctx.drawImage(getArt(w.theme).gold[0], x + 38, y + 2, 10, 10);
      if (dev) {
        // difficulty on every tile; F = fixed by hand, H = hand-built
        const d = w.id === 'training' ? 0 : campaignSpec(this.world, i, this.track).difficulty;
        drawText(ctx, d.toFixed(2).slice(1), x + 4, y + 25, { color: '#80ffb0' });
        const src = fixes[levelSeed(this.world, i, this.track)] ? 'F' : levelSource(this.world, i, this.track) === 'hand-built' ? 'H' : '';
        if (src) drawText(ctx, src, x + 42, y + 25, { color: src === 'F' ? '#ff9a60' : '#ffe080' });
      }
    }
    if (dev) {
      // the selected level's make-up, floating just above it (below it on the top row)
      const lines = this.devInfo(this.sel);
      const [, cy] = this.cell(this.sel);
      const y0 = cy > 90 ? cy - 26 : cy + 40;
      panel(ctx, 30, y0 - 4, W - 60, 28, 0.92);
      lines.forEach((l, k) => drawText(ctx, l, W / 2, y0 + k * 11, { align: 'center', color: k ? '#c8d0ff' : '#80ffb0' }));
    }
  }
}

// ---------------------------------------------------------------------------------------------

export class QuickPlayScene implements Scene {
  private theme: Theme | 'random' = 'random';
  private mode: Mode | 'mixed' = 'mixed';
  constructor(private game: Game) {}

  update() {
    const ui = this.game.ui;
    const input = this.game.input;
    if (input.wasPressed('Escape')) return this.game.go(new TitleScene(this.game));
    const themes: (Theme | 'random')[] = ['random', ...THEMES];
    themes.forEach((t, i) => {
      const label = t === 'random' ? 'Any' : PALETTES[t].element;
      if (ui.button(120 + i * 82, 110, 76, 22, label, { selected: this.theme === t })) this.theme = t;
    });
    (['mixed', 'side', 'iso'] as const).forEach((m, i) => {
      if (ui.button(202 + i * 82, 170, 76, 22, m === 'mixed' ? 'Mixed' : m === 'side' ? 'Side' : 'Iso', { selected: this.mode === m })) this.mode = m;
    });
    const start = () => this.game.go(new PlayScene(this.game, { kind: 'quick', theme: this.theme, mode: this.mode, count: 0 }));
    if (ui.button(W / 2 - 70, 230, 140, 26, 'Start', { selected: true })) start();
    // Enter starts straight away, unless the keyboard is on one of the buttons
    if (input.wasPressed('Enter', 'Space') && !ui.hasFocus()) start();
    if (ui.button(16, H - 34, 80, 22, 'Back')) this.game.go(new TitleScene(this.game));
  }

  draw(ctx: CanvasRenderingContext2D) {
    drawBackground(ctx, this.theme === 'random' ? THEMES[Math.floor(this.game.time / 6) % 4] : this.theme, this.game.time, W, H);
    titleText(ctx, 'QUICK PLAY', W / 2, 24, 3);
    drawText(ctx, 'Endless generated levels that get harder as you go.', W / 2, 56, { align: 'center', color: '#c8d0ff' });
    drawText(ctx, 'ARROWS PICK - ENTER CHOOSES - ESC BACK', W / 2, 290, { align: 'center', color: '#8a8aa0' });
    panel(ctx, 100, 84, 440, 190, 0.7);
    drawText(ctx, 'ELEMENT', W / 2, 96, { align: 'center', color: '#ffe080' });
    drawText(ctx, 'VIEW', W / 2, 156, { align: 'center', color: '#ffe080' });
    this.game.ui.draw(ctx);
  }
}

// ---------------------------------------------------------------------------------------------

export class MyLevelsScene implements Scene {
  private list: CustomLevel[] = loadCustom();
  private scroll = 0;
  constructor(private game: Game) {}

  update() {
    const ui = this.game.ui;
    const input = this.game.input;
    if (input.wasPressed('Escape')) return this.game.go(new TitleScene(this.game));
    if (ui.button(100, 52, 120, 22, 'New level')) this.game.go(new EditorScene(this.game));
    if (ui.button(228, 52, 120, 22, 'Import level')) this.importFile();
    this.scroll = Math.max(0, Math.min(Math.max(0, this.list.length - 9), this.scroll + input.mouse.wheel));
    this.list.slice(this.scroll, this.scroll + 9).forEach((c, k) => {
      const y = 84 + k * 26;
      if (ui.button(400, y, 50, 22, 'Play')) this.game.go(new PlayScene(this.game, { kind: 'custom', level: c.level }));
      if (ui.button(454, y, 44, 22, 'Edit')) this.game.go(new EditorScene(this.game, Level.fromJSON(c.level), c.id));
      if (ui.button(502, y, 36, 22, 'Del')) {
        void ask('Delete level?', `Delete "${c.name}"? This can't be undone.`, 'Delete').then((yes) => {
          if (!yes) return;
          deleteCustom(c.id);
          this.list = loadCustom();
        });
      }
    });
    if (ui.button(16, H - 34, 80, 22, 'Back')) this.game.go(new TitleScene(this.game));
  }

  private async importFile() {
    const text = await takeText('Import a level', 'Paste a level exported from the editor, or choose its file.');
    if (!text) return;
    try {
      const lv = Level.fromJSON(JSON.parse(text));
      upsertCustom(lv.toJSON());
      this.list = loadCustom();
    } catch {
      void tell('Not a level', "That isn't a level exported from the editor.");
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    drawBackground(ctx, 'temple', this.game.time, W, H);
    titleText(ctx, 'MY LEVELS', W / 2, 18, 3);
    panel(ctx, 92, 80, 456, 242, 0.7);
    if (!this.list.length) drawText(ctx, 'No saved levels yet. Make one in the editor!', W / 2, 180, { align: 'center', color: '#c8d0ff' });
    this.list.slice(this.scroll, this.scroll + 9).forEach((c, k) => {
      const y = 84 + k * 26;
      drawText(ctx, c.name.slice(0, 26), 104, y + 4, { color: '#fff4c0' });
      drawText(ctx, `${c.level.mode.toUpperCase()}  ${PALETTES[c.level.theme].element.toUpperCase()}`, 104, y + 13, { color: '#8a8aa0' });
    });
    this.game.ui.draw(ctx);
  }
}

// ---------------------------------------------------------------------------------------------

export class HelpScene implements Scene {
  constructor(private game: Game) {}
  update() {
    const input = this.game.input;
    if (input.wasPressed('Escape', 'Enter') || this.game.ui.button(16, H - 34, 80, 22, 'Back')) this.game.go(new TitleScene(this.game));
  }
  draw(ctx: CanvasRenderingContext2D) {
    drawBackground(ctx, 'frost', this.game.time, W, H);
    titleText(ctx, 'HOW TO PLAY', W / 2, 14, 3);
    panel(ctx, 40, 44, 560, 276, 0.8);
    const k = keysFor;
    const lines: [string, string][] = [
      ['GOAL', 'Grab every piece of gold, then reach the glowing exit.'],
      ['MOVE', `${k('left')} ${k('right')} ${k('up')} ${k('down')}. Climb ladders, swing on ropes.`],
      ['DIG', `${k('digLeft')} blasts down-left, ${k('digRight')} down-right, ${k('digAhead')} facing.`],
      ['', 'Holes refill after a few seconds. Trap wardens in them!'],
      ['WARDENS', 'Deadly from the side or above. Their heads are safe.'],
      ['', 'BLUE patrol a set path, PURPLE wander, DARK ones chase.'],
      ['ISO', 'Arrows walk 4 ways. On a ladder push toward its wall.'],
      ['', 'Hold a dig key + press an arrow to dig that way.'],
      ['', `${k('rise')} / ${k('drop')} rise and dive (water) or let go.`],
      ['ELEMENTS', 'Crumbling floors, deep water, lava and jets, wind fans.'],
      ['', 'Hold a direction to brace against wind.'],
      ['KEYS', `${k('pause')} pause  ${k('restart')} restart  ${k('mute')} mute  - change in SETTINGS`],
    ];
    lines.forEach(([k, v], i) => {
      drawText(ctx, k, 56, 56 + i * 19, { color: '#ffe080' });
      drawText(ctx, v, 120, 56 + i * 19, { color: '#e0e0f0' });
    });
    this.game.ui.draw(ctx);
  }
}
