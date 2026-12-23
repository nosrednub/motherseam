// The in-game scene: runs a level, handles lives, pausing, winning and moving on.

import { drawText, makeCanvas, Rng } from '@games/engine';
import { Level, T, THEMES, type LevelJSON, type Mode, type Theme } from '../core/level';
import { generate } from '../core/generator';
import { Sim } from '../core/sim';
import { SideView } from '../render/sideView';
import { FollowCam, fitZoom, minimapScale } from '../render/camera';
import { drawTerrain, drawMarkers } from '../render/minimap';
import { CELL } from '../render/art';
import { IsoView, unrotateDir, rotateDir } from '../render/isoView';
import { Fx } from '../render/fx';
import { ambient } from '../render/ambient';
import { drawBackground } from '../render/background';
import { drawHud, HUD_H } from '../render/hud';
import { PALETTES } from '../render/palette';
import { campaignLevel, simOptsFor, trackKey, WORLDS, type Track } from '../game/campaign';
import { chapterOf } from '../levels';
import { loadProgress, saveProgress } from '../game/store';
import { playEvent } from '../game/sfx';
import { panel, titleText } from '../game/ui';
import { W, H, type Game, type Scene } from '../game/game';
import { ctl, heldDirs, keysFor, settings, saveSettings, ACTIONS, type Action } from '../game/settings';
import type { Key, Perks } from '../core/sim';
import { getVault, buildVault } from '../adventure/vaults';
import { loadAdventure, saveAdventure, clearVault, perksFor } from '../adventure/save';
import { RELIC_NAMES, type Relic, type Vec3 } from '../adventure/overworld';

export type PlayCtx =
  | { kind: 'campaign'; world: number; index: number; track: Track }
  | { kind: 'quick'; theme: Theme | 'random'; mode: Mode | 'mixed'; count: number }
  | { kind: 'custom'; level: LevelJSON }
  | { kind: 'test'; level: Level; back: Scene }
  /** The iso adventure: a vault entered from its door on the overworld; win or leave, you're back at the door. */
  | { kind: 'vault'; vault: string; door: Vec3 };

type State = 'intro' | 'play' | 'paused' | 'won' | 'gameover';

export class PlayScene implements Scene {
  level: Level;
  sim!: Sim;
  fx = new Fx();
  view!: SideView | IsoView;
  state: State = 'intro';
  stateT = 0;
  lives: number;
  score: number;
  private digBuf: { left: boolean; t: number; aim?: Key } | null = null;
  private pauseSel = 0;
  private difficulty = 0.3;
  private label: string;
  /** Iso levels are drawn at 2x so the islands fill the screen; V toggles. */
  private zoom = 1;
  private tickT = 0;
  private levelHasLevers = false;
  /** Developer mode: jump between levels, edit this one, and never run out of lives. */
  private dev = settings().devMode;
  private fixed = false;
  /** In a vault: the relics' perks, and what clearing it gave you. */
  private perks: Perks = {};
  private reward: { key?: string; relic?: Relic; treasure?: string } | null = null;
  /** 2D levels bigger than the screen: the follow camera, the whole-level zoom and the minimap. */
  private cam: FollowCam | null = null;
  private zoomOut = false;
  private looking = false;
  private whole: { view: SideView; canvas: HTMLCanvasElement } | null = null;
  private mini: { canvas: HTMLCanvasElement; px: number; t: number } | null = null;

  constructor(
    private game: Game,
    private ctx: PlayCtx,
    carry: { lives: number; score: number } = { lives: 5, score: 0 },
  ) {
    this.lives = carry.lives;
    this.score = carry.score;
    const { level, label } = this.buildLevel();
    this.level = level;
    this.label = label;
    this.zoom = level.mode === 'iso' ? 2 : 1;
    this.levelHasLevers = level.tiles.includes(T.LEVER);
    this.startSim();
  }

  private buildLevel(): { level: Level; label: string } {
    const c = this.ctx;
    switch (c.kind) {
      case 'campaign': {
        const { level, difficulty, fixed } = campaignLevel(c.world, c.index, c.track);
        this.difficulty = difficulty;
        this.fixed = !!fixed;
        const n = `${c.track === 'iso' ? 'I' : ''}${c.index + 1}`;
        return { level, label: c.world === 0 ? `T${n}` : `${c.world}-${n}` };
      }
      case 'quick': {
        const rng = new Rng(Date.now() ^ (c.count * 7919));
        const theme = c.theme === 'random' ? rng.pick(THEMES) : c.theme;
        const mode = c.mode === 'mixed' ? (rng.chance(0.4) ? 'iso' : 'side') : c.mode;
        this.difficulty = Math.min(1, 0.12 + c.count * 0.06);
        const seed = `q${Math.floor(rng.next() * 1e9).toString(36)}`;
        return { level: generate({ theme, mode, difficulty: this.difficulty, seed }), label: `Q${c.count + 1}` };
      }
      case 'custom':
        return { level: Level.fromJSON(c.level), label: 'C' };
      case 'test':
        return { level: c.level.clone(), label: 'T' };
      case 'vault': {
        const v = getVault(c.vault);
        if (!v) throw new Error(`no vault ${c.vault}`);
        this.difficulty = v.difficulty;
        this.perks = perksFor(loadAdventure()?.relics ?? []);
        return { level: buildVault(v), label: 'V' };
      }
    }
  }

  private startSim() {
    this.sim = new Sim(this.level, { ...simOptsFor(this.difficulty), perks: this.perks });
    this.fx = new Fx();
    this.view = this.level.mode === 'iso' ? new IsoView(W / this.zoom, (H - HUD_H) / this.zoom) : new SideView(W, H - HUD_H);
    this.cam = this.view instanceof SideView ? new FollowCam(W, H - HUD_H, this.level.w * CELL, this.level.h * CELL) : null;
    this.mini = null;
    this.looking = false;
    this.layout(true);
    this.digBuf = null;
  }

  private layout(snap = false, dt = 0) {
    const p = this.sim.pos(this.sim.player);
    if (this.view instanceof IsoView) this.view.layout(this.sim, p, snap);
    else if (this.cam) {
      // the camera glides after the runner (or goes where the look-around key sends it)
      const tx = (p.x + 0.5) * CELL, ty = (p.y + 0.5) * CELL;
      if (snap) this.cam.snap(tx, ty);
      else this.cam.update(dt, tx, ty, this.looking ? this.panInput() : null);
      const { ox, oy } = this.cam.offset();
      this.view.place(this.sim, ox, oy);
    }
  }

  /** A 2D level too big to see all at once. */
  get big(): boolean {
    return this.view instanceof SideView && !this.view.fits(this.sim);
  }

  /** Arrows (or whatever moves the runner) as a look-around push. */
  private panInput(): { x: number; y: number } {
    const input = this.game.input;
    return {
      x: (ctl.down(input, 'right') ? 1 : 0) - (ctl.down(input, 'left') ? 1 : 0),
      y: (ctl.down(input, 'down') ? 1 : 0) - (ctl.down(input, 'up') ? 1 : 0),
    };
  }

  private setState(s: State) {
    this.state = s;
    this.stateT = 0;
  }

  update(dt: number) {
    const input = this.game.input;
    this.stateT += dt;
    if (this.dev && this.state !== 'paused') {
      // developer shortcuts, on keys nothing else is bound to
      const free = (code: string) => input.wasPressed(code) && !Object.values(settings().bindings).some((codes) => codes.includes(code));
      if (free('KeyN')) return this.jump(1);
      if (free('KeyH')) return this.jump(-1);
      if (free('KeyL')) return this.edit();
    }
    if (ctl.pressed(input, 'mute')) {
      this.game.synth.muted = !this.game.synth.muted;
      settings().muted = this.game.synth.muted;
      saveSettings();
    }
    if (ctl.pressed(input, 'zoom') && this.big) {
      // the whole level shrunk to fit the screen, and back
      this.zoomOut = !this.zoomOut;
      if (!this.zoomOut) this.layout(true);
    }
    if (ctl.pressed(input, 'minimap') && this.big) {
      settings().minimap = !settings().minimap;
      saveSettings();
    }
    // hold Look and the arrows scout the level instead of moving the runner; the world waits meanwhile
    this.looking = this.big && !this.zoomOut && (this.state === 'intro' || this.state === 'play' || this.state === 'won') && ctl.down(input, 'look');
    if (ctl.pressed(input, 'zoom') && this.level.mode === 'iso') {
      this.zoom = this.zoom === 2 ? 1 : 2;
      const rot = this.view instanceof IsoView ? this.view.rot : 0;
      this.view = new IsoView(W / this.zoom, (H - HUD_H) / this.zoom);
      this.view.snapTo(rot);
      this.layout(true);
    }
    // turn the iso camera a quarter at a time to see what's hiding behind walls; it swings round smoothly
    if (this.view instanceof IsoView) {
      if (ctl.pressed(input, 'rotLeft')) this.view.turn(-1);
      if (ctl.pressed(input, 'rotRight')) this.view.turn(1);
      this.view.tick(dt);
    }

    switch (this.state) {
      case 'intro':
        this.fx.update(dt);
        // like the original, nothing moves until the player does
        if (this.stateT > 0.3 && ((heldDirs(input).length && !this.looking) || input.wasPressed('Enter') || ctl.pressed(input, 'digLeft') || ctl.pressed(input, 'digRight') || ctl.pressed(input, 'digAhead'))) this.setState('play');
        if (ctl.pressed(input, 'pause')) {
          this.pauseSel = 0;
          this.setState('paused');
        }
        break;
      case 'play':
        if (ctl.pressed(input, 'pause')) {
          this.pauseSel = 0;
          this.setState('paused');
          return;
        }
        if (ctl.pressed(input, 'restart')) {
          this.loseLife();
          return;
        }
        // looking around stops the world: nothing in the level moves until you let go
        if (!this.looking) this.tick(dt);
        break;
      case 'paused':
        this.updatePause();
        break;
      case 'won':
        if (!this.looking) this.tick(dt);
        if (this.stateT > 1.0 && (input.wasPressed('Enter', 'Space') || input.mouse.pressed)) this.next();
        break;
      case 'gameover':
        this.fx.update(dt);
        if (this.stateT > 1.0 && (input.wasPressed('Enter', 'Space', 'Escape') || input.mouse.pressed)) this.quit();
        break;
    }
    this.layout(false, dt);
  }

  private tick(dt: number) {
    const input = this.game.input;
    const sim = this.sim;
    // buffer dig presses briefly so a press mid-step isn't lost
    const iso = sim.mode === 'iso';
    const ahead = ctl.pressed(input, 'digAhead');
    const digL = ctl.pressed(input, 'digLeft') || (ahead && sim.player.fdx < 0);
    const digR = ctl.pressed(input, 'digRight') || (ahead && sim.player.fdx >= 0);
    // iso: like the classic per-direction dig buttons, hold a dig key and press an arrow to dig that way
    const digHeld = iso && (ctl.down(input, 'digLeft') || ctl.down(input, 'digRight') || ctl.down(input, 'digAhead'));
    let aim: Key | undefined;
    if (digHeld) for (const k of ['left', 'right', 'up', 'down'] as const) if (ctl.pressed(input, k)) aim = k;
    if (iso) {
      const adv = { left: 'digIsoLeft', right: 'digIsoRight', up: 'digIsoUp', down: 'digIsoDown' } as const;
      for (const k of ['left', 'right', 'up', 'down'] as const) if (ctl.pressed(input, adv[k])) aim = k;
    }
    const rot = this.view instanceof IsoView ? this.view.rot : 0;
    // iso: Q/E dig toward the left / right of the screen along the line you're walking (in front of
    // you or behind you), just like 2D; hold one and press an arrow to aim another way
    let worldAim: Key | undefined;
    if (aim) worldAim = screenKey(aim, rot);
    else if (iso && (digL || digR)) worldAim = isoDigKey(sim.player.fdx, sim.player.fdz, digL, rot);
    if (worldAim) this.digBuf = { left: true, t: 0.35, aim: worldAim };
    else if (digL || digR) this.digBuf = { left: digL, t: 0.35 };
    if (this.digBuf) this.digBuf.t -= dt;
    if (this.digBuf && this.digBuf.t <= 0) this.digBuf = null;
    const dig = this.state === 'play' ? this.digBuf : null;

    // holding Turn faces a direction without walking; in iso, arrows aim while a dig key is held
    const turning = ctl.down(input, 'turn');
    // arrows always go the way they point on screen, however the iso camera is turned
    const dirs = (this.state === 'play' && !this.looking ? heldDirs(input) : []).map((k) => screenKey(k, rot));
    sim.update(dt, {
      dirs: turning || digHeld ? [] : dirs,
      turn: dig?.aim ?? (turning ? dirs[0] : undefined),
      digLeft: !!dig && dig.left,
      digRight: !!dig && !dig.left,
      snapStop: true,
      use: this.state === 'play' && ctl.pressed(input, 'use'),
      bomb: this.state === 'play' && ctl.pressed(input, 'bomb'),
      bombNext: ctl.pressed(input, 'bombNext'),
      pickup: this.state === 'play' && ctl.pressed(input, 'pickup'),
      bombSelect: [1, 2, 3, 4, 5, 6].find((n) => input.wasPressed(`Digit${n}`)),
    });
    // levers tick while they're running, like the original
    if (sim.bombs.length || this.levelHasLevers) {
      this.tickT += dt;
      if (this.tickT > 0.5) {
        this.tickT = 0;
        if (sim.anyLeverActive()) this.game.synth.tone({ freq: 1400, dur: 0.02, type: 'square', vol: 0.05 });
      }
    }
    const pal = PALETTES[this.level.theme];
    for (const e of sim.events) {
      this.fx.onEvent(e, pal, sim.mode === 'iso');
      playEvent(this.game.synth, e);
      if (e.type === 'dig') this.digBuf = null;
      if (e.type === 'extraLife') this.lives = Math.min(9, this.lives + 1);
    }
    sim.events.length = 0;
    ambient(sim, this.fx, dt);
    this.fx.update(dt);

    if (sim.status === 'dead' && this.state === 'play') this.loseLife();
    if (sim.status === 'won' && this.state === 'play') this.win();
  }

  /** The adventure's vaults have no lives: a fall just starts the vault again. */
  private get livesCount(): boolean {
    return this.ctx.kind !== 'vault';
  }

  private loseLife() {
    if (!this.dev && this.livesCount) this.lives--;
    if (this.lives <= 0) {
      this.setState('gameover');
      return;
    }
    this.startSim();
    this.setState('intro');
  }

  private win() {
    this.setState('won');
    this.score += this.sim.score;
    this.lives = Math.min(9, this.lives + 1);
    if (this.ctx.kind === 'campaign') {
      const prog = loadProgress();
      const { world, track, index } = this.ctx;
      const key = trackKey(world, track);
      prog.unlocked[key] = Math.max(prog.unlocked[key] ?? 0, Math.min(WORLDS[world].count[track], index + 1));
      const seed = this.level.seed ?? '';
      prog.done[seed] = Math.max(prog.done[seed] ?? 0, this.sim.score);
      saveProgress(prog);
    }
    if (this.ctx.kind === 'vault') {
      // saved the moment it's won: the door shows cleared, and its key or relic is yours (the first time)
      const save = loadAdventure();
      const v = getVault(this.ctx.vault);
      if (save && v) {
        this.reward = clearVault(save, v);
        saveAdventure(save);
      }
    }
  }

  private next() {
    const c = this.ctx;
    const carry = { lives: this.lives, score: this.score };
    if (c.kind === 'campaign') {
      if (c.index + 1 < WORLDS[c.world].count[c.track]) this.game.go(new PlayScene(this.game, { ...c, index: c.index + 1 }, carry));
      else this.quit();
    } else if (c.kind === 'quick') this.game.go(new PlayScene(this.game, { ...c, count: c.count + 1 }, carry));
    else if (c.kind === 'vault') this.toOverworld(true);
    else this.quit();
  }

  /** Back out of a vault to its door on the overworld (with the core's story card, the first time it's won). */
  private toOverworld(won = false) {
    const relic = won ? this.reward?.relic : undefined;
    const key = won && this.reward?.key;
    const treasure = won && this.reward?.treasure;
    const message = relic ? `${RELIC_NAMES[relic].toUpperCase()}!` : key ? 'A KEY!' : treasure ? `${treasure.toUpperCase()}!` : won ? 'VAULT CLEARED' : undefined;
    void import('./adventure').then((m) => this.game.go(new m.OverworldScene(this.game, { message, card: relic ? `core-${loadAdventure()?.realm}` : undefined })));
  }

  /** Developer mode: go straight to the next (or previous) level, cleared or not. */
  private jump(d: number) {
    const c = this.ctx;
    const carry = { lives: this.lives, score: this.score };
    if (c.kind === 'campaign') {
      const index = c.index + d;
      if (index >= 0 && index < WORLDS[c.world].count[c.track]) this.game.go(new PlayScene(this.game, { ...c, index }, carry));
    } else if (c.kind === 'quick') this.game.go(new PlayScene(this.game, { ...c, count: Math.max(0, c.count + d) }, carry));
  }

  /** Developer mode: open this level in the editor (campaign levels save back as fixes). */
  private edit() {
    const c = this.ctx;
    if (c.kind === 'test') return this.game.go(c.back);
    const level = c.kind === 'campaign' ? campaignLevel(c.world, c.index, c.track).level : this.level.clone();
    void import('./editor').then((m) =>
      this.game.go(new m.EditorScene(this.game, level, undefined, c.kind === 'campaign' ? { world: c.world, index: c.index, track: c.track } : undefined)),
    );
  }

  private quit() {
    const c = this.ctx;
    if (c.kind === 'test') return this.game.go(c.back);
    if (c.kind === 'vault') return this.toOverworld(this.state === 'won');
    void import('./menus').then((m) => {
      if (c.kind === 'campaign') this.game.go(new m.LevelSelectScene(this.game, c.world, c.track));
      else if (c.kind === 'custom') this.game.go(new m.MyLevelsScene(this.game));
      else this.game.go(new m.TitleScene(this.game));
    });
  }

  private pauseItems(): [string, () => void][] {
    const items: [string, () => void][] = [
      ['Resume', () => this.setState(this.sim.time > 0 ? 'play' : 'intro')],
      [this.ctx.kind === 'vault' ? 'Restart the vault' : this.dev ? 'Restart level' : 'Restart level (-1 life)', () => this.loseLife()],
      ['Settings & controls', () => void import('./settings').then((m) => this.game.go(new m.SettingsScene(this.game, this)))],
      [this.ctx.kind === 'test' ? 'Back to editor' : this.ctx.kind === 'vault' ? 'Leave the vault' : 'Quit to menu', () => this.quit()],
    ];
    if (this.dev && this.ctx.kind !== 'test') {
      items.splice(3, 0, ['DEV: Edit this level (L)', () => this.edit()]);
      if (this.ctx.kind !== 'custom') items.splice(4, 0, ['DEV: Next level (N)', () => this.jump(1)], ['DEV: Previous level (H)', () => this.jump(-1)]);
    }
    return items;
  }

  private updatePause() {
    const input = this.game.input;
    const items = this.pauseItems();
    if (ctl.pressed(input, 'pause')) return this.setState(this.sim.time > 0 ? 'play' : 'intro');
    if (input.wasPressed('ArrowUp', 'KeyW')) this.pauseSel = (this.pauseSel + items.length - 1) % items.length;
    if (input.wasPressed('ArrowDown', 'KeyS')) this.pauseSel = (this.pauseSel + 1) % items.length;
    const ui = this.game.ui;
    ui.manual(); // its own arrows
    items.forEach(([label], i) => {
      // only a moving mouse takes the highlight, so a resting pointer doesn't fight the arrow keys
      if (ui.hover(W / 2 - 100, 140 + i * 24, 200, 20) && ui.mouseMoved()) this.pauseSel = i;
      if (ui.button(W / 2 - 100, 140 + i * 24, 200, 20, label, { selected: i === this.pauseSel })) items[i][1]();
    });
    if (input.wasPressed('Enter', 'Space')) items[this.pauseSel][1]();
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = this.game.time;
    const sim = this.sim;
    drawBackground(ctx, this.level.theme, t, W, H, this.view.ox);
    ctx.save();
    if (this.fx.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * 6 * this.fx.shake * 3), Math.round((Math.random() - 0.5) * 6 * this.fx.shake * 3));
    ctx.beginPath();
    ctx.rect(0, 0, W, H - HUD_H);
    ctx.clip();
    ctx.scale(this.zoom, this.zoom);
    const vt = sim.time + (this.state === 'intro' ? t : 0);
    if (this.zoomOut && this.big) this.drawWhole(ctx, vt);
    else this.view.draw(ctx, sim, this.fx, vt, { digGuides: settings().digGuides });
    ctx.restore();
    if (this.big && !this.zoomOut && settings().minimap) this.drawMinimap(ctx, this.level.hint && this.state !== 'paused' ? hintHeight(this.level.hint) + 8 : 4);
    if (this.looking) {
      const msg = `LOOKING - PAUSED - LET GO OF ${keysFor('look')} TO PLAY ON`;
      panel(ctx, W / 2 - msg.length * 3 - 6, H - HUD_H - 18, msg.length * 6 + 12, 14, 0.8);
      drawText(ctx, msg, W / 2, H - HUD_H - 15, { align: 'center', color: '#a8f0ff' });
    }

    drawHud(ctx, H - HUD_H, W, {
      theme: this.level.theme,
      time: sim.time,
      level: this.label,
      gold: sim.goldLeft,
      goldTotal: sim.goldTotal,
      lives: this.livesCount ? this.lives : undefined,
      score: this.score + (this.state === 'won' ? 0 : sim.score),
      breath: sim.player.breath,
      breathMax: sim.breathMax,
      power: sim.power ? { code: sim.power, left: sim.powerT, mines: sim.minesLeft } : undefined,
      bombs: sim.bombCount() ? { type: sim.activeBomb, count: sim.inventory[sim.activeBomb], total: sim.bombCount(), gas: sim.kegs } : undefined,
      title: PALETTES[this.level.theme].title,
      mode: this.level.mode,
    });

    const pal = PALETTES[this.level.theme];
    if (this.level.hint && this.state !== 'paused') drawHint(ctx, this.level.hint);
    if (this.dev && this.state !== 'paused') {
      const kinds = ['chaser', 'patrol', 'wanderer'].map((k) => this.level.wardens.filter((m) => (m.kind ?? 'chaser') === k).length);
      const info = `DEV  ${this.label}  DIFF ${this.difficulty.toFixed(2)}  WARDENS ${kinds.join('/')}  ${this.level.seed ?? ''}${this.fixed ? '  FIXED' : ''}   N NEXT  H BACK  L EDIT`;
      panel(ctx, 4, H - HUD_H - 14, info.length * 6 + 8, 12, 0.75);
      drawText(ctx, info, 8, H - HUD_H - 12, { color: '#80ffb0' });
    }
    if (this.state === 'intro') {
      // a slim banner out of the way: the point of waiting for a key is to look the level over first
      const top = this.level.hint ? H - HUD_H - 34 : 3;
      const ch = this.ctx.kind === 'campaign' && this.ctx.track === 'side' ? chapterOf(WORLDS[this.ctx.world].id, this.ctx.index) : null;
      const head = this.ctx.kind === 'campaign' ? `${this.ctx.track === 'iso' ? 'ISO ' : ''}${ch ? `${this.ctx.index + 1}  ${this.level.name.toUpperCase()}` : `LEVEL ${this.ctx.index + 1}`}` : this.ctx.kind === 'quick' ? `QUICK ${this.ctx.count + 1}` : this.level.name.toUpperCase().slice(0, 28);
      const size = head.length > 30 ? 1 : 2;
      const w = Math.max(230, head.length * 6 * size + 16);
      const cx = this.mini ? Math.min(W / 2, 404 - w / 2) : W / 2; // clear of the minimap
      panel(ctx, cx - w / 2, top, w, 32, 0.85);
      titleText(ctx, head, cx, top + 3, size);
      const place = `${pal.title} - ${ch ? ch.chapter.title : pal.element}`.toUpperCase();
      drawText(ctx, Math.floor(t / 1.5) % 2 ? 'PRESS AN ARROW KEY TO START' : place, cx, top + 21, { align: 'center', color: '#a8f0ff' });
      if (this.big) {
        const tip = `BIG LEVEL ${this.level.w}X${this.level.h}:  HOLD ${keysFor('look')} + ARROWS LOOK   ${keysFor('zoom')} WHOLE LEVEL   ${keysFor('minimap')} MAP`;
        const y = this.level.hint ? top - 19 : H - HUD_H - 19;
        panel(ctx, W / 2 - tip.length * 3 - 8, y, tip.length * 6 + 16, 16, 0.85);
        drawText(ctx, tip, W / 2, y + 4, { align: 'center', color: '#ffe8a0' });
      }
    } else if (this.state === 'paused') {
      panel(ctx, W / 2 - 120, 100, 240, 52 + this.pauseItems().length * 24);
      titleText(ctx, 'PAUSED', W / 2, 110, 2);
      this.game.ui.draw(ctx);
      const tip = this.level.mode === 'iso'
        ? `${keysFor('digLeft')} DIG AHEAD - HOLD + ARROW AIMS   ${keysFor('zoom')} ZOOM`
        : this.big
          ? `${keysFor('look')}+ARROWS LOOK   ${keysFor('zoom')} WHOLE LEVEL   ${keysFor('minimap')} MAP   ${keysFor('mute')} MUTE`
          : `${keysFor('digLeft')} DIG LEFT   ${keysFor('digRight')} DIG RIGHT   ${keysFor('mute')} MUTE`;
      drawText(ctx, tip, W / 2, 106 + 52 + this.pauseItems().length * 24, { align: 'center', color: '#9a9aaa' });
    } else if (this.state === 'won' && this.stateT > 0.6) {
      panel(ctx, W / 2 - 140, 96, 280, 120);
      titleText(ctx, 'LEVEL CLEAR!', W / 2, 106, 3);
      const tt = Math.floor(sim.time);
      drawText(ctx, `TIME ${Math.floor(tt / 60)}:${String(tt % 60).padStart(2, '0')}`, W / 2, 140, { align: 'center' });
      drawText(ctx, `LEVEL SCORE ${sim.score}`, W / 2, 154, { align: 'center', color: '#ffe080' });
      if (this.reward?.key || this.reward?.relic || this.reward?.treasure)
        drawText(ctx, this.reward.relic ? `YOU FOUND THE ${RELIC_NAMES[this.reward.relic].toUpperCase()}!` : this.reward.treasure ? `YOU FOUND A TREASURE: ${this.reward.treasure.toUpperCase()}!` : `YOU FOUND A KEY (${this.reward.key!.toUpperCase()})!`, W / 2, 168, { align: 'center', color: '#80ff90' });
      else if (this.livesCount) drawText(ctx, `TOTAL ${this.score}   LIVES ${this.lives}`, W / 2, 168, { align: 'center' });
      if (Math.floor(t * 2) % 2) drawText(ctx, 'PRESS ENTER', W / 2, 192, { align: 'center', color: '#a8f0ff' });
    } else if (this.state === 'gameover') {
      panel(ctx, W / 2 - 120, 110, 240, 80);
      titleText(ctx, 'GAME OVER', W / 2, 122, 3, ['#ffd0c0', '#ff5030', '#8a1000']);
      drawText(ctx, `SCORE ${this.score}`, W / 2, 156, { align: 'center' });
      if (Math.floor(t * 2) % 2) drawText(ctx, 'PRESS ENTER', W / 2, 172, { align: 'center', color: '#a8f0ff' });
    }
  }

  /** The whole big level, drawn full size off screen and shrunk to fit (crisp halves where they fit). */
  private drawWhole(ctx: CanvasRenderingContext2D, time: number) {
    const sim = this.sim;
    // room for the stone frame round the edge
    const fw = sim.w * CELL + 16, fh = sim.h * CELL + 16;
    if (!this.whole || this.whole.canvas.width !== fw || this.whole.canvas.height !== fh) {
      this.whole = { view: new SideView(fw, fh), canvas: makeCanvas(fw, fh) };
    }
    const { view, canvas } = this.whole;
    view.layout(sim);
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, fw, fh);
    view.draw(g, sim, this.fx, time, { digGuides: settings().digGuides });
    const vh = H - HUD_H;
    const s = fitZoom(fw, fh, W, vh);
    const dw = Math.round(fw * s), dh = Math.round(fh * s);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, Math.floor((W - dw) / 2), Math.floor((vh - dh) / 2), dw, dh);
    ctx.imageSmoothingEnabled = false;
  }

  /** A small overview of a big level in the top-right corner: terrain, gold, wardens, runner and the view. */
  private drawMinimap(ctx: CanvasRenderingContext2D, top: number) {
    const sim = this.sim;
    const px = minimapScale(sim.w, sim.h, 168, 96);
    const mw = Math.ceil(sim.w * px), mh = Math.ceil(sim.h * px);
    // the terrain changes slowly (gold, holes): redraw it a few times a second
    if (!this.mini || this.mini.px !== px || this.game.time - this.mini.t > 0.2 || this.game.time < this.mini.t) {
      const canvas = this.mini?.px === px ? this.mini.canvas : makeCanvas(mw, mh);
      drawTerrain(canvas.getContext('2d')!, sim.lv, 0, 0, px, { exitOpen: sim.exitOpen });
      this.mini = { canvas, px, t: this.game.time };
    }
    const x0 = W - mw - 6, y0 = top;
    panel(ctx, x0 - 3, y0 - 3, mw + 6, mh + 6, 0.85);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(this.mini.canvas, x0, y0);
    ctx.globalAlpha = 1;
    drawMarkers(ctx, sim, x0, y0, px);
    // the part of the level on screen
    const v = this.view as SideView;
    const rx = Math.max(0, -v.ox / CELL), ry = Math.max(0, -v.oy / CELL);
    const rw = Math.min(sim.w - rx, W / CELL), rh = Math.min(sim.h - ry, (H - HUD_H) / CELL);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x0 + rx * px) + 0.5, Math.round(y0 + ry * px) + 0.5, Math.round(rw * px) - 1, Math.round(rh * px) - 1);
  }
}

const KEY_VEC: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

function keyForDir(dx: number, dz: number): Key {
  return (Object.keys(KEY_VEC).find((n) => KEY_VEC[n][0] === dx && KEY_VEC[n][1] === dz) ?? 'right') as Key;
}

/**
 * Iso dig direction for Q (left) / E (right): along the axis the runner faces, whichever of
 * "ahead" or "behind" lies toward that side of the screen.
 */
export function isoDigKey(fdx: number, fdz: number, left: boolean, rot: number): Key {
  const [vx, vz] = rotateDir(fdx, fdz, rot);
  const aheadIsLeft = vx - vz < 0;
  return aheadIsLeft === left ? keyForDir(fdx, fdz) : keyForDir(-fdx, -fdz);
}

/** The world-direction key that moves the runner the way `k` points on a camera turned `rot` times. */
export function screenKey(k: Key, rot: number): Key {
  const v = KEY_VEC[k];
  if (!v || !rot) return k;
  const [dx, dz] = unrotateDir(v[0], v[1], rot);
  return (Object.keys(KEY_VEC).find((n) => KEY_VEC[n][0] === dx && KEY_VEC[n][1] === dz) ?? k) as Key;
}

/** Tutorial hints name actions like {bomb}; show whatever keys the player has bound, wrapped to fit. */
function hintLines(raw: string): string[] {
  const text = raw.replace(/\{(\w+)\}/g, (_, a: string) => (ACTIONS.some((x) => x.id === a) ? keysFor(a as Action) : a));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > 96) {
      lines.push(line);
      line = word;
    } else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  return lines;
}

function hintHeight(raw: string): number {
  return hintLines(raw).length * 10 + 6;
}

/** Tutorial text in a slim panel across the top of the screen. */
function drawHint(ctx: CanvasRenderingContext2D, raw: string) {
  const lines = hintLines(raw);
  panel(ctx, 8, 4, W - 16, hintHeight(raw), 0.85);
  lines.forEach((l, i) => drawText(ctx, l, W / 2, 8 + i * 10, { align: 'center', color: '#ffe8a0' }));
}
