// Level editor: paint tiles, place gold/wardens/runner, test-play, check solvability, save/export.

import { drawText, makeCanvas, Rng } from '@games/engine';
import { Level, T, THEMES, FAN_DIR, ITEM, POWER, POWER_NAMES, BOMB_NAMES, fanMeta, fanDir, fanLen, type LevelJSON } from '../core/level';
import { bombSprite, kegSprite, alcoveSprite, powerSprite } from '../render/devices';
import { generate } from '../core/generator';
import { solve } from '../core/solver';
import { autoplay } from '../core/bot';
import { Sim } from '../core/sim';
import { isSolid } from '../core/rules';
import { SideView } from '../render/sideView';
import { FollowCam, PAN_SPEED, minimapScale } from '../render/camera';
import { drawTerrain, drawMarkers } from '../render/minimap';
import { IsoView, unrotateDir } from '../render/isoView';
import { drawBackground } from '../render/background';
import { getArt, CHANNEL_COLORS, CELL, type Art } from '../render/art';
import { PALETTES } from '../render/palette';
import { upsertCustom, saveFix, deleteFix, loadFixes } from '../game/store';
import { ask, askText, giveText } from '../game/dialog';
import { WORLDS, TRACK_NAMES, levelSeed, type Track } from '../game/campaign';
import { botTimeFor } from '../levels/design';
import { panel } from '../game/ui';
import { W, H, type Game, type Scene } from '../game/game';
import { PlayScene } from './play';

type ToolKind = 'tile' | 'gold' | 'warden' | 'player' | 'erase' | 'bomb' | 'gas' | 'armed' | 'power';
interface Tool {
  name: string;
  kind: ToolKind;
  /** Placed with the current trigger channel. */
  channel?: boolean;
  tile?: number;
  meta?: number;
  icon: (art: Art) => HTMLCanvasElement;
}

const solidIcon = (c: string, mark?: string) => () => {
  const cv = makeCanvas(16, 16);
  const g = cv.getContext('2d')!;
  g.fillStyle = c;
  g.fillRect(1, 1, 14, 14);
  if (mark) {
    g.fillStyle = mark;
    for (let i = 3; i < 13; i++) {
      g.fillRect(i, i, 1, 1);
      g.fillRect(15 - i, i, 1, 1);
    }
  }
  return cv;
};

const TOOLS: Tool[] = [
  { name: 'Brick', kind: 'tile', tile: T.BRICK, icon: (a) => a.face[T.BRICK][0] },
  { name: 'Stone', kind: 'tile', tile: T.STONE, icon: (a) => a.face[T.STONE][0] },
  { name: 'Ladder', kind: 'tile', tile: T.LADDER, icon: (a) => a.ladder },
  { name: 'Rope', kind: 'tile', tile: T.BAR, meta: 0, icon: (a) => a.rope },
  { name: 'Chain', kind: 'tile', tile: T.BAR, meta: 1, icon: (a) => a.chain },
  { name: 'Trap brick', kind: 'tile', tile: T.TRAP, icon: (a) => a.face[T.CRUMBLE][1] },
  { name: 'Wood crate', kind: 'tile', tile: T.WOOD, icon: (a) => a.face[T.WOOD][0] },
  { name: 'Crumble', kind: 'tile', tile: T.CRUMBLE, icon: (a) => a.face[T.CRUMBLE][0] },
  { name: 'Water', kind: 'tile', tile: T.WATER, icon: solidIcon('#3a9ae0') },
  { name: 'Lava', kind: 'tile', tile: T.LAVA, icon: (a) => a.lava[0] },
  { name: 'Fan', kind: 'tile', tile: T.FAN, icon: (a) => a.fan[0] },
  { name: 'Flame jet', kind: 'tile', tile: T.JET, icon: (a) => a.jet[1] },
  { name: 'Exit', kind: 'tile', tile: T.EXIT, icon: (a) => a.exitClosed },
  { name: 'Gold', kind: 'gold', icon: (a) => a.gold[0] },
  { name: 'Warden (click again: kind)', kind: 'warden', icon: (a) => a.wardens[0].stand.right[0] },
  { name: 'Runner', kind: 'player', icon: (a) => a.runner.stand.right[0] },
  // Devices (C cycles the trigger channel; linked things share a color)
  { name: 'Phase block', kind: 'tile', tile: T.PHASE_ON, channel: true, icon: (a) => a.face[T.PHASE_ON][0] },
  { name: 'Ghost block', kind: 'tile', tile: T.PHASE_OFF, channel: true, icon: ghostIcon },
  { name: 'Lever', kind: 'tile', tile: T.LEVER, channel: true, icon: (a) => a.face[T.LEVER][0] },
  { name: 'Switch', kind: 'tile', tile: T.SWITCH, channel: true, icon: (a) => a.face[T.SWITCH][0] },
  { name: 'Plate', kind: 'tile', tile: T.PLATE, channel: true, icon: (a) => a.cube[T.PLATE][0] },
  { name: 'Trip wire', kind: 'tile', tile: T.TRIPWIRE, channel: true, icon: (a) => a.cube[T.TRIPWIRE][0] },
  { name: 'Secret plate', kind: 'tile', tile: T.SECRET, channel: true, icon: (a) => a.cube[T.SECRET][0] },
  { name: 'Alcove', kind: 'tile', tile: T.HIDE, icon: () => alcoveSprite() },
  { name: 'Hidden ladder (appears with the last gold)', kind: 'tile', tile: T.HIDDEN_LADDER, icon: (a) => a.ladder },
  { name: 'Bomb pickup', kind: 'bomb', icon: () => bombSprite(1, false) },
  { name: 'Armed bomb', kind: 'armed', icon: () => bombSprite(4, true) },
  { name: 'Powder keg', kind: 'gas', icon: () => kegSprite() },
  { name: 'Power-up', kind: 'power', icon: () => powerSprite(POWER.BOULDER) },
  { name: 'Erase', kind: 'erase', icon: solidIcon('#3a1a1a', '#ff4030') },
];

function ghostIcon(): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const g = c.getContext('2d')!;
  g.strokeStyle = CHANNEL_COLORS[0];
  g.setLineDash([2, 2]);
  g.strokeRect(1.5, 1.5, 13, 13);
  return c;
}

const ERASE = TOOLS.findIndex((t) => t.kind === 'erase');
const PAL_W = 76;
const TOP = 14;
const BAR_H = 24;
const VW = W - PAL_W;
const VH = H - TOP - BAR_H;
const FAN_NAMES = ['LEFT', 'RIGHT', 'UP', 'BACK', 'FRONT'];

/** 2D levels are 28 x 16 as a rule; a level that needs the room can be any size bigger. */
export const SIDE_DEFAULT = { w: 28, h: 16 };

/** "40x24", "40 24" or "40,24" as a 2D level size (at least 4 x 4), or null if it can't be read. */
export function parseSideSize(text: string): { w: number; h: number } | null {
  const n = text.trim().split(/[x, ]+/i).map((v) => parseInt(v, 10));
  if (n.length !== 2 || n.some((v) => !(v >= 4))) return null;
  return { w: n[0], h: n[1] };
}

export function blankLevel(mode: 'side' | 'iso', theme = THEMES[0], size = SIDE_DEFAULT): Level {
  if (mode === 'side') {
    const { w, h } = size;
    const lv = new Level(w, h, 1, 'side', theme);
    for (let x = 0; x < w; x++) lv.set(x, h - 1, 0, T.STONE);
    lv.player = { x: 2, y: h - 2, z: 0 };
    lv.name = 'My Level';
    return lv;
  }
  const lv = new Level(12, 10, 12, 'iso', theme);
  for (let x = 3; x < 9; x++)
    for (let z = 3; z < 9; z++) {
      lv.set(x, 8, z, T.BRICK);
      lv.set(x, 9, z, T.STONE);
    }
  lv.player = { x: 5, y: 7, z: 5 };
  lv.name = 'My Iso Level';
  return lv;
}

export class EditorScene implements Scene {
  level: Level;
  private sim!: Sim;
  private view!: SideView | IsoView;
  private tool = 0;
  private fanD: number = FAN_DIR.UP;
  private fanL = 6;
  /** Trigger channel for new levers, switches, plates and phase blocks. */
  private channel = 0;
  private bombType = 1;
  private bombPack = false;
  private powerCode: number = POWER.LIFE;
  private layer = 8;
  private undo: LevelJSON[] = [];
  private msg = { text: 'Click to paint, right-click to erase - or arrows + Space / X. Tab or 1-9 picks a tool, Enter the menu.', color: '#c8d0ff', t: 8 };
  private stroke = new Set<string>();
  private lastCell: { x: number; y: number; z: number } | null = null;
  private hover: { x: number; y: number; z: number } | null = null;
  /** Keyboard cursor on the map (arrows move it, Space paints, X erases); null while the mouse is in charge. */
  private kb: { x: number; y: number; z: number } | null = null;
  /** Keyboard is in the toolbar and palette (Enter opens it, Esc goes back to the map). */
  private bar = false;
  /** Where a 2D level bigger than the view is scrolled to (WASD, the wheel, or the minimap). */
  private cam = new FollowCam(VW, VH, VW, VH);
  /** The minimap on a big 2D level (O hides it, to paint the cells under it). */
  private showMini = true;
  /**
   * A mouse button pressed down in this scene. A button still held from the click that opened the
   * editor (the title menu, "Back to editor") doesn't paint until it has been let go once.
   */
  private held = false;

  constructor(
    private game: Game,
    level?: Level,
    private id?: string,
    /** Developer mode: the campaign level being fixed (Save stores a fix that replaces the generated level). */
    private campaign?: { world: number; index: number; track: Track },
  ) {
    this.level = level ?? blankLevel('side');
    this.rebuild(true);
  }

  private rebuild(resetView = false) {
    this.sim = new Sim(this.level);
    if (resetView || (this.level.mode === 'iso') !== this.view instanceof IsoView) {
      this.view = this.level.mode === 'iso' ? new IsoView(VW, VH) : new SideView(VW, VH);
      this.layer = Math.max(0, this.level.h - 2);
    }
    if (this.view instanceof IsoView) this.view.layout(this.sim, undefined, true);
    else {
      const mw = this.level.w * CELL, mh = this.level.h * CELL;
      if (resetView || this.cam.mw !== mw || this.cam.mh !== mh) {
        // a new or resized level starts scrolled to the runner
        this.cam = new FollowCam(VW, VH, mw, mh);
        this.cam.snap((this.level.player.x + 0.5) * CELL, (this.level.player.y + 0.5) * CELL);
      }
      this.placeView();
    }
  }

  private placeView() {
    if (!(this.view instanceof SideView)) return;
    const { ox, oy } = this.cam.offset();
    this.view.place(this.sim, ox, oy);
  }

  /** A 2D level too big for the view. */
  private get big(): boolean {
    return this.view instanceof SideView && !this.view.fits(this.sim);
  }

  /** The minimap's place in the bottom-right of the view (big 2D levels only), in screen pixels. */
  private miniRect(): { x: number; y: number; px: number; w: number; h: number } | null {
    if (!this.big || !this.showMini) return null;
    const px = minimapScale(this.level.w, this.level.h, 140, 80);
    const w = Math.ceil(this.level.w * px), h = Math.ceil(this.level.h * px);
    return { x: PAL_W + VW - w - 6, y: TOP + VH - h - 26, px, w, h };
  }

  /** Scroll a big 2D level: WASD, the mouse wheel (Shift for sideways), or a click on the minimap. */
  private scroll(dt: number): boolean {
    if (!this.big) return false;
    const input = this.game.input;
    const c = this.cam;
    if (input.wasPressed('KeyO')) this.showMini = !this.showMini;
    const sx = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
    const sy = (input.isDown('KeyS') ? 1 : 0) - (input.isDown('KeyW') ? 1 : 0);
    c.x = c.clampX(c.x + sx * PAN_SPEED * dt);
    c.y = c.clampY(c.y + sy * PAN_SPEED * dt);
    if (input.mouse.wheel) {
      const d = input.mouse.wheel * CELL * 3;
      if (input.isDown('ShiftLeft', 'ShiftRight')) c.x = c.clampX(c.x + d);
      else c.y = c.clampY(c.y + d);
    }
    // the minimap: click or drag on it to jump there
    const m = this.miniRect();
    let onMini = false;
    if (m) {
      const { x, y } = input.mouse;
      onMini = x >= m.x && y >= m.y && x < m.x + m.w && y < m.y + m.h;
      if (onMini && input.mouse.down && this.held) {
        c.x = c.clampX(((x - m.x) / m.px) * CELL);
        c.y = c.clampY(((y - m.y) / m.px) * CELL);
      }
    }
    this.placeView();
    return onMini;
  }

  /** Scroll just enough to keep the keyboard cursor on screen. */
  private follow(cell: { x: number; y: number }) {
    if (!this.big) return;
    const c = this.cam, margin = 2 * CELL;
    const px = (cell.x + 0.5) * CELL, py = (cell.y + 0.5) * CELL;
    if (px - c.x > VW / 2 - margin) c.x = c.clampX(px - VW / 2 + margin);
    if (c.x - px > VW / 2 - margin) c.x = c.clampX(px + VW / 2 - margin);
    if (py - c.y > VH / 2 - margin) c.y = c.clampY(py - VH / 2 + margin);
    if (c.y - py > VH / 2 - margin) c.y = c.clampY(py + VH / 2 - margin);
    this.placeView();
  }

  private say(text: string, color = '#c8d0ff') {
    this.msg = { text, color, t: 5 };
  }

  private snapshot() {
    this.undo.push(this.level.toJSON());
    if (this.undo.length > 60) this.undo.shift();
  }

  private replace(lv: Level) {
    this.snapshot();
    this.level = lv;
    this.rebuild(true);
  }

  update(dt: number) {
    const input = this.game.input;
    const ui = this.game.ui;
    this.msg.t -= dt;
    if (input.mouse.pressed || input.mouse.rightPressed) this.held = true;
    else if (!input.mouse.down && !input.mouse.right) this.held = false;
    const lv = this.level;
    const iso = lv.mode === 'iso';
    // on the map the arrow keys move the cursor; in the menu they move between buttons
    if (!this.bar) ui.manual();

    // palette
    TOOLS.forEach((t, i) => {
      const x = 2 + (i % 3) * 24, y = 16 + Math.floor(i / 3) * 23;
      const icon = t.icon(getArt(lv.theme));
      const scale = icon.width > 16 || icon.height > 16 ? 16 / Math.max(icon.width, icon.height) : 1;
      if (ui.button(x, y, 23, 22, '', { icon, selected: i === this.tool, iconScale: scale })) {
        if (i === this.tool && t.tile === T.FAN) this.fanD = (this.fanD + 1) % (iso ? 5 : 3);
        if (i === this.tool && t.kind === 'bomb') this.cycleBombType(iso);
        if (i === this.tool && t.kind === 'power') this.powerCode = this.powerCode >= POWER.FOOLS_GOLD ? POWER.LIFE : this.powerCode + 1;
        this.tool = i;
      }
    });
    if (input.wasPressed('KeyC')) this.channel = (this.channel + 1) % 4;
    if (input.wasPressed('KeyB')) this.bombPack = !this.bombPack;
    for (let k = 1; k <= 9; k++) if (input.wasPressed(`Digit${k}`)) this.tool = k - 1;
    if (!this.bar && input.wasPressed('Tab')) this.tool = (this.tool + (input.isDown('ShiftLeft', 'ShiftRight') ? TOOLS.length - 1 : 1)) % TOOLS.length;
    if (input.wasPressed('Digit0')) this.tool = ERASE;
    if (input.wasPressed('KeyF')) this.fanD = (this.fanD + 1) % (iso ? 5 : 3);
    if (input.wasPressed('Equal', 'NumpadAdd')) this.fanL = Math.min(20, this.fanL + 1);
    if (input.wasPressed('Minus', 'NumpadSubtract')) this.fanL = Math.max(1, this.fanL - 1);
    if (iso && this.view instanceof IsoView) {
      // turn the camera to reach blocks hidden behind others
      if (input.wasPressed('BracketLeft', 'Comma')) this.view.turn(-1);
      if (input.wasPressed('BracketRight', 'Period')) this.view.turn(1);
      this.view.tick(dt);
    }
    if (iso) {
      if (input.wasPressed('KeyQ', 'PageUp') || input.mouse.wheel < 0) this.layer = Math.max(0, this.layer - 1);
      if (input.wasPressed('KeyE', 'PageDown') || input.mouse.wheel > 0) this.layer = Math.min(lv.h - 1, this.layer + 1);
    }
    if ((input.isDown('MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight') && input.wasPressed('KeyZ')) || input.wasPressed('Backspace')) this.doUndo();

    // toolbar
    const btns: [string, () => void][] = this.campaign
      ? [
          ['Theme', () => this.cycleTheme()],
          ['Size', () => this.resize()],
          ['Check', () => this.check()],
          ['Test', () => this.test()],
          ['Save fix', () => this.save()],
          ['Revert', () => this.revert()],
          ['Play', () => this.playCampaign()],
          ['Export', () => this.exportFile()],
          ['Back', () => this.back()],
        ]
      : [
      ['New', () => void this.newSide()],
      ['New iso', () => this.replace(blankLevel('iso', lv.theme))],
      ['Generate', () => this.generate()],
      ['Theme', () => this.cycleTheme()],
      ['Size', () => this.resize()],
      ['Check', () => this.check()],
      ['Test', () => this.test()],
      ['Save', () => this.save()],
      ['Export', () => this.exportFile()],
      ['Back', () => this.back()],
    ];
    const bw = Math.floor((W - 8) / btns.length);
    btns.forEach(([label, act], i) => {
      if (ui.button(4 + i * bw, H - BAR_H + 2, bw - 3, BAR_H - 4, label)) act();
    });
    if (input.wasPressed('KeyT')) this.test();
    if (input.wasPressed('Escape')) {
      if (this.bar) {
        this.bar = false;
        this.say('Map: arrows move, Space paints, X erases, Tab picks a tool, Enter opens the menu');
      } else this.back();
    } else if (!this.bar && input.wasPressed('Enter', 'NumpadEnter')) {
      // into the toolbar, on its first button
      this.bar = true;
      ui.focusOn(4, H - BAR_H + 2, bw - 3, BAR_H - 4);
      this.say('Menu: arrows choose, Enter presses, Esc back to the map');
    }
    if (ui.button(PAL_W, 0, 220, TOP, '', {})) this.rename();
    if (!this.bar) this.keyboardEdit();
    const onMini = !iso && this.scroll(dt);

    // painting
    const mx = input.mouse.x - PAL_W, my = input.mouse.y - TOP;
    const inView = mx >= 0 && my >= 0 && mx < VW && my < VH && !onMini;
    if (ui.mouseMoved() && inView) this.kb = null;
    this.hover = null;
    if (this.kb) this.hover = { ...this.kb, y: iso ? this.layer : this.kb.y };
    else if (inView) {
      const c = this.view instanceof IsoView ? this.view.pick(mx, my, this.layer) : this.view.pick(mx, my);
      if (lv.inside(c.x, c.y, c.z)) this.hover = c;
    }
    const first = input.mouse.pressed || input.mouse.rightPressed;
    if (first) {
      if (this.hover) this.snapshot();
      this.stroke.clear();
      this.lastCell = null;
    }
    if (this.hover && ((this.held && (input.mouse.down || input.mouse.right)) || first)) {
      // fill in every cell between samples so fast drags leave no gaps
      const to = this.hover;
      const from = this.lastCell ?? to;
      const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z), 1);
      let changed = false;
      for (let s = 0; s <= steps; s++) {
        const c = { x: Math.round(from.x + ((to.x - from.x) * s) / steps), y: Math.round(from.y + ((to.y - from.y) * s) / steps), z: Math.round(from.z + ((to.z - from.z) * s) / steps) };
        const key = `${c.x},${c.y},${c.z}`;
        if (this.stroke.has(key)) continue;
        this.stroke.add(key);
        this.apply(c.x, c.y, c.z, input.mouse.right || input.mouse.rightPressed ? ERASE : this.tool, first);
        changed = true;
      }
      this.lastCell = to;
      if (changed) this.rebuild();
    } else this.lastCell = null;
  }

  /** The map from the keyboard: arrows move the cursor, Space paints (hold it to paint as you go), X or Delete erases. */
  private keyboardEdit() {
    const input = this.game.input;
    const lv = this.level;
    const iso = lv.mode === 'iso';
    const dirs: [string, number, number][] = [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]];
    const step = dirs.find(([code]) => input.wasPressed(code));
    const paint = input.wasPressed('Space') || (step && input.isDown('Space'));
    const erase = input.wasPressed('KeyX', 'Delete') || (step && input.isDown('KeyX', 'Delete'));
    if (!step && !paint && !erase) return;
    if (!this.kb) {
      // start where the mouse was, or on the runner
      const p = this.hover ?? lv.player;
      this.kb = { x: p.x, y: iso ? this.layer : p.y, z: p.z };
      this.say('Map: arrows move, Space paints, X erases, Tab picks a tool, Enter opens the menu');
    } else if (step) {
      let [, dx, dy] = step;
      let dz = 0;
      if (iso) {
        // the arrows move the way they point on screen, whichever way the camera faces
        const rot = this.view instanceof IsoView ? this.view.rot : 0;
        [dx, dz] = unrotateDir(dx, dy, rot);
        dy = 0;
      }
      const n = { x: this.kb.x + dx, y: this.kb.y + dy, z: this.kb.z + dz };
      if (lv.inside(n.x, iso ? this.layer : n.y, n.z)) this.kb = n;
    }
    if (!iso) this.follow(this.kb);
    const c = { ...this.kb, y: iso ? this.layer : this.kb.y };
    if (paint || erase) {
      this.snapshot();
      this.apply(c.x, c.y, c.z, erase ? ERASE : this.tool, true);
      this.rebuild();
    }
  }

  private apply(x: number, y: number, z: number, toolIdx: number, first: boolean) {
    const lv = this.level;
    const t = TOOLS[toolIdx];
    const removeWarden = () => (lv.wardens = lv.wardens.filter((m) => !(m.x === x && m.y === y && m.z === z)));
    switch (t.kind) {
      case 'erase':
        lv.set(x, y, z, T.EMPTY);
        lv.setGold(x, y, z, false);
        lv.items[lv.idx(x, y, z)] = 0;
        lv.armed = lv.armed.filter((b) => !(b.x === x && b.y === y && b.z === z));
        removeWarden();
        break;
      case 'bomb':
        if (!isSolid(lv.get(x, y, z))) lv.items[lv.idx(x, y, z)] = this.bombType | (this.bombPack ? ITEM.PACK : 0);
        break;
      case 'gas':
        if (!isSolid(lv.get(x, y, z))) lv.items[lv.idx(x, y, z)] = ITEM.POWDER_KEG;
        break;
      case 'power':
        if (!isSolid(lv.get(x, y, z))) lv.items[lv.idx(x, y, z)] = this.powerCode;
        break;
      case 'armed':
        if (!first || isSolid(lv.get(x, y, z))) return;
        if (lv.armed.some((b) => b.x === x && b.y === y && b.z === z)) lv.armed = lv.armed.filter((b) => !(b.x === x && b.y === y && b.z === z));
        else lv.armed.push({ x, y, z, type: this.bombType, channel: this.channel });
        break;
      case 'gold':
        if (!isSolid(lv.get(x, y, z))) lv.setGold(x, y, z, true);
        break;
      case 'warden':
        if (!first) return;
        {
          // clicking a warden cycles dark chaser -> blue patroller -> purple wanderer -> removed
          const m = lv.wardens.find((m) => m.x === x && m.y === y && m.z === z);
          if (!m) {
            if (!isSolid(lv.get(x, y, z))) lv.wardens.push({ x, y, z, kind: 'chaser' });
          } else if (m.kind === 'wanderer') removeWarden();
          else m.kind = m.kind === 'patrol' ? 'wanderer' : 'patrol';
        }
        break;
      case 'player':
        if (!isSolid(lv.get(x, y, z))) lv.player = { x, y, z };
        break;
      case 'tile': {
        const meta = t.tile === T.FAN ? fanMeta(this.fanD, this.fanL) : t.channel ? this.channel : t.meta ?? 0;
        lv.set(x, y, z, t.tile!, meta);
        if (isSolid(t.tile!)) {
          lv.setGold(x, y, z, false);
          removeWarden();
        }
        break;
      }
    }
  }

  private cycleBombType(iso: boolean) {
    // side levels have no depth axis, so skip Z (and star acts like a cross there)
    const types = iso ? [1, 2, 3, 4, 5, 6] : [1, 2, 4, 6];
    this.bombType = types[(types.indexOf(this.bombType) + 1) % types.length] ?? 1;
  }

  private doUndo() {
    const prev = this.undo.pop();
    if (!prev) return this.say('Nothing to undo');
    this.level = Level.fromJSON(prev);
    this.rebuild();
  }

  private generate() {
    const seed = `ed${Math.floor(new Rng(Date.now()).next() * 1e9).toString(36)}`;
    const lv = generate({ theme: this.level.theme, mode: this.level.mode, difficulty: 0.5, seed });
    lv.name = `Generated ${seed}`;
    this.replace(lv);
    this.say('Generated a fresh level - tweak away.');
  }

  private cycleTheme() {
    this.snapshot();
    this.level.theme = THEMES[(THEMES.indexOf(this.level.theme) + 1) % THEMES.length];
    this.rebuild();
    this.say(`Theme: ${PALETTES[this.level.theme].title}`);
  }

  /** A new 2D level: 28 x 16 is the norm, but a level that needs the room can be bigger. */
  private async newSide() {
    const ans = await askText('New level', 'Width x height. 28x16 is the norm; go bigger (40x24, 56x20, 28x32...) when the idea needs the room. Big levels scroll: WASD, the wheel, or the minimap.', '28x16', 12);
    if (ans === null) return;
    const size = parseSideSize(ans);
    if (!size) return this.say('Could not read that size - try 40x24', '#ff8070');
    this.replace(blankLevel('side', this.level.theme, size));
    if (size.w * CELL > VW || size.h * CELL > VH) this.say(`New ${size.w}x${size.h} level - WASD or the wheel scrolls, or click the minimap`);
  }

  private async resize() {
    const lv = this.level;
    const cur = lv.mode === 'iso' ? `${lv.w}x${lv.h}x${lv.d}` : `${lv.w}x${lv.h}`;
    const ans = await askText('Level size', lv.mode === 'iso' ? 'Width x height x depth (up to 20x14x20)' : 'Width x height (28x16 is the norm; bigger levels scroll)', cur, 12);
    if (!ans) return;
    if (lv.mode !== 'iso') {
      const size = parseSideSize(ans);
      if (!size) return this.say('Could not read that size (at least 4x4)', '#ff8070');
      return this.replace(lv.resized(size.w, size.h, 1));
    }
    const n = ans.split(/[x, ]+/).map((s) => parseInt(s, 10));
    if (n.some((v) => !(v > 0))) return this.say('Could not read that size', '#ff8070');
    const [w, h, d] = [Math.min(20, n[0]), Math.min(14, n[1] ?? lv.h), Math.min(20, n[2] ?? lv.d)];
    if (w < 4 || h < 4) return this.say('Too small', '#ff8070');
    this.replace(lv.resized(w, h, d));
  }

  private check(): boolean {
    const r = solve(this.level);
    if (!r.ok) {
      this.say(r.reason, '#ff8070');
      return false;
    }
    // the solver says it's possible; now prove it by playing it (wardens left out)
    const bot = autoplay(this.level, { maxTime: botTimeFor(this.level, 600) });
    if (!bot.ok) {
      this.say(`Solver OK, but the test runner failed: ${bot.reason}`, '#ffc060');
      return false;
    }
    const t = Math.round(bot.time);
    this.say(`Beatable! Test runner finished in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}${r.needsDig ? ' (needs digging)' : ''}`, '#80ff90');
    return true;
  }

  private test() {
    // coming back from the test, the click that brings us back mustn't paint
    this.held = false;
    if (!this.level.goldCount()) this.say('Tip: add some gold!', '#ffe080');
    this.game.go(new PlayScene(this.game, { kind: 'test', level: this.level.clone(), back: this }));
  }

  /** "Jungle Ruins 2D 12": the campaign level being fixed. */
  private campaignName(): string {
    const c = this.campaign!;
    return `${WORLDS[c.world].name} ${TRACK_NAMES[c.track]} ${c.index + 1}`;
  }

  private async save() {
    if (this.campaign) {
      const c = this.campaign;
      // check it first: a fix that can't be finished is worse than the level it replaces
      const r = solve(this.level);
      if (!r.ok && !(await ask('Save this fix?', `The solver can't finish this level: ${r.reason}.\n\nSave the fix anyway?`, 'Save anyway'))) return;
      saveFix(levelSeed(c.world, c.index, c.track), this.level.toJSON());
      this.say(`Saved fix for ${this.campaignName()} - it now replaces that level on this computer`, '#80ff90');
      return;
    }
    this.id = upsertCustom(this.level.toJSON(), this.id);
    this.say(`Saved "${this.level.name}"`, '#80ff90');
  }

  /** Throw away this computer's fix for the campaign level and load the original back up. */
  private async revert() {
    const c = this.campaign!;
    const seed = levelSeed(c.world, c.index, c.track);
    if (!loadFixes()[seed]) return this.say('No saved fix for this level yet', '#ffe080');
    if (!(await ask('Revert this level?', `Delete your fix for ${this.campaignName()} and go back to the original?`, 'Revert'))) return;
    deleteFix(seed);
    void import('../game/campaign').then((m) => {
      this.replace(m.campaignLevel(c.world, c.index, c.track).level);
      this.say(`Back to the original ${this.campaignName()}`, '#80ff90');
    });
  }

  /** Play the campaign level as it now stands (with the saved fix, if any). */
  private playCampaign() {
    this.game.go(new PlayScene(this.game, { kind: 'campaign', ...this.campaign! }));
  }

  private async rename() {
    const name = await askText('Level name', '', this.level.name, 40);
    if (name?.trim()) this.level.name = name.trim().slice(0, 40);
  }

  private exportFile() {
    const file = `${this.level.name.replace(/[^\w-]+/g, '_') || 'level'}.json`;
    void giveText('Export level', 'Import it again from My Levels.', file, JSON.stringify(this.level.toJSON()));
  }

  private back() {
    const c = this.campaign;
    void import('./menus').then((m) => this.game.go(c ? new m.LevelSelectScene(this.game, c.world, c.track) : new m.TitleScene(this.game)));
  }

  draw(ctx: CanvasRenderingContext2D) {
    const lv = this.level;
    const t = this.game.time;
    drawBackground(ctx, lv.theme, t, W, H);
    ctx.save();
    ctx.translate(PAL_W, TOP);
    ctx.beginPath();
    ctx.rect(0, 0, VW, VH);
    ctx.clip();
    const iso = this.view instanceof IsoView;
    this.view.draw(ctx, this.sim, null, t, { layer: iso ? this.layer : undefined, showHidden: true });
    if (this.view instanceof IsoView) this.drawIsoGrid(ctx, this.view);
    else this.drawSideGrid(ctx, this.view);
    ctx.restore();
    this.drawMinimap(ctx);

    // palette + bars
    panel(ctx, 0, 0, PAL_W, H - BAR_H, 0.9);
    ctx.fillStyle = 'rgba(10,10,18,0.9)';
    ctx.fillRect(PAL_W, 0, VW, TOP);
    ctx.fillRect(0, H - BAR_H, W, BAR_H);
    this.game.ui.draw(ctx);
    const tool = TOOLS[this.tool];
    let toolName = tool.name;
    if (tool.tile === T.FAN) toolName += ` ${FAN_NAMES[this.fanD]} x${this.fanL} (F/+/-)`;
    if (tool.channel || tool.kind === 'armed') toolName += ` CH${this.channel + 1} (C)`;
    if (tool.kind === 'power') toolName += ` ${POWER_NAMES[this.powerCode]} (click again)`;
    if (tool.kind === 'bomb' || tool.kind === 'armed') toolName += ` ${BOMB_NAMES[this.bombType]}${tool.kind === 'bomb' && this.bombPack ? ' x5' : ''} (click again/B)`;
    drawText(ctx, this.campaign ? `FIXING ${this.campaignName().toUpperCase()}` : `${lv.name.slice(0, 26)}`, PAL_W + 4, 4, { color: this.campaign ? '#80ffb0' : '#fff4c0' });
    const info = `${lv.mode.toUpperCase()} ${lv.w}x${lv.h}${lv.mode === 'iso' ? 'x' + lv.d : ''}  ${PALETTES[lv.theme].element.toUpperCase()}  ${toolName.toUpperCase()}${lv.mode === 'iso' ? `  LAYER ${this.layer} (Q/E)  TURN [ ]` : ''}`;
    drawText(ctx, info, W - 4, 4, { color: '#a0a0b8', align: 'right' });
    if (this.msg.t > 0) {
      const mw = Math.min(VW - 20, this.msg.text.length * 6 + 12);
      panel(ctx, PAL_W + (VW - mw) / 2, H - BAR_H - 20, mw, 16);
      drawText(ctx, this.msg.text, PAL_W + VW / 2, H - BAR_H - 16, { align: 'center', color: this.msg.color });
    }
    // gold count under the palette
    drawText(ctx, `GOLD ${lv.goldCount()}`, 6, 312, { color: '#ffe080' });
    drawText(ctx, `WARDENS ${lv.wardens.length}`, 6, 322, { color: '#e0a0ff' });
  }

  /** Big 2D levels: an overview in the corner with the part on screen outlined; click it to go there. */
  private drawMinimap(ctx: CanvasRenderingContext2D) {
    const m = this.miniRect();
    if (!m || !(this.view instanceof SideView)) return;
    panel(ctx, m.x - 3, m.y - 3, m.w + 6, m.h + 6, 0.85);
    drawTerrain(ctx, this.level, m.x, m.y, m.px);
    drawMarkers(ctx, this.level, m.x, m.y, m.px);
    const v = this.view;
    const rx = Math.max(0, -v.ox / CELL), ry = Math.max(0, -v.oy / CELL);
    const rw = Math.min(this.level.w - rx, VW / CELL), rh = Math.min(this.level.h - ry, VH / CELL);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(m.x + rx * m.px) + 0.5, Math.round(m.y + ry * m.px) + 0.5, Math.round(rw * m.px) - 1, Math.round(rh * m.px) - 1);
    drawText(ctx, 'WASD/WHEEL SCROLL  O HIDES', m.x + m.w, m.y - 12, { align: 'right', color: '#a0a0b8' });
  }

  private drawSideGrid(ctx: CanvasRenderingContext2D, v: SideView) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const { x0, y0, x1, y1 } = v.visibleCells(this.sim);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ctx.fillRect(v.ox + x * 16, v.oy + y * 16, 1, 1);
    if (this.hover) {
      ctx.strokeStyle = '#ffe060';
      ctx.lineWidth = 1;
      ctx.strokeRect(v.ox + this.hover.x * 16 + 0.5, v.oy + this.hover.y * 16 + 0.5, 15, 15);
      this.drawFanHint(ctx, v.ox + this.hover.x * 16, v.oy + this.hover.y * 16);
    }
  }

  private drawIsoGrid(ctx: CanvasRenderingContext2D, v: IsoView) {
    const lv = this.level;
    const y = this.layer;
    const top = (x: number, z: number) => v.project(x, y, z, lv.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= lv.w; x++) {
      const [ax, ay] = top(x, 0), [bx, by] = top(x, lv.d);
      ctx.moveTo(ax + 0.5, ay + 0.5);
      ctx.lineTo(bx + 0.5, by + 0.5);
    }
    for (let z = 0; z <= lv.d; z++) {
      const [ax, ay] = top(0, z), [bx, by] = top(lv.w, z);
      ctx.moveTo(ax + 0.5, ay + 0.5);
      ctx.lineTo(bx + 0.5, by + 0.5);
    }
    ctx.stroke();
    if (this.hover) {
      const { x, z } = this.hover;
      const pts = [top(x, z), top(x + 1, z), top(x + 1, z + 1), top(x, z + 1)];
      ctx.strokeStyle = '#ffe060';
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + 0.5, py + 0.5) : ctx.moveTo(px + 0.5, py + 0.5)));
      ctx.closePath();
      ctx.stroke();
      // drop line to show height
      const [fx, fy] = v.project(x + 0.5, lv.h, z + 0.5, lv.h);
      const [tx, ty] = v.project(x + 0.5, y, z + 0.5, lv.h);
      ctx.strokeStyle = 'rgba(255,224,96,0.35)';
      ctx.beginPath();
      ctx.moveTo(fx + 0.5, fy);
      ctx.lineTo(tx + 0.5, ty);
      ctx.stroke();
    }
  }

  private drawFanHint(ctx: CanvasRenderingContext2D, px: number, py: number) {
    const lv = this.level;
    if (!this.hover) return;
    const t = lv.get(this.hover.x, this.hover.y, this.hover.z);
    if (t !== T.FAN) return;
    const m = lv.getMeta(this.hover.x, this.hover.y, this.hover.z);
    drawText(ctx, `${FAN_NAMES[fanDir(m)]} ${fanLen(m)}`, px + 8, py - 9, { align: 'center', color: '#ffe060' });
  }
}
