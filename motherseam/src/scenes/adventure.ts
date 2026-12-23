// The iso adventure's scenes: the New / Continue menu, the overworld you walk, story cards, and the
// realm map. Vaults themselves are played by the play scene (its 'vault' context).

import { drawText } from '@games/engine';
import { T } from '../core/level';
import { Sim } from '../core/sim';
import { S, support } from '../core/rules';
import { IsoView } from '../render/isoView';
import { Fx } from '../render/fx';
import { drawBackground } from '../render/background';
import { HUD_H } from '../render/hud';
import { PALETTES } from '../render/palette';
import { adventureArt } from '../render/adventureArt';
import { drawBackdrop } from '../render/storyArt';
import { drawIsoTerrain } from '../render/minimap';
import { minimapScale } from '../render/camera';
import type { Prop } from '../render/sideView';
import { applyGates, doorAt, gateNear, gateOpen, linkAt, storyAt, RELICS, RELIC_NAMES, type Overworld, type Vec3 } from '../adventure/overworld';
import { getRealm } from '../adventure/realms';
import { getVault, vaultsIn } from '../adventure/vaults';
import { getCard } from '../adventure/story';
import { loadAdventure, newAdventure, saveAdventure, openGate, type AdventureSave } from '../adventure/save';
import { playEvent } from '../game/sfx';
import { panel, titleText, bevel } from '../game/ui';
import { ask } from '../game/dialog';
import { ctl, heldDirs, keysFor } from '../game/settings';
import { W, H, type Game, type Scene } from '../game/game';
import { PlayScene, screenKey } from './play';

const same = (a: Vec3, b: Vec3) => a.x === b.x && a.y === b.y && a.z === b.z;

// ---------------------------------------------------------------------------------------------

/** Adventure: start a new one, or carry on where you stood. */
export class AdventureMenuScene implements Scene {
  private sel = 0;
  constructor(private game: Game) {
    this.sel = loadAdventure() ? 1 : 0;
  }

  update() {
    const input = this.game.input;
    const ui = this.game.ui;
    const saved = loadAdventure();
    ui.manual();
    const items: [string, () => void, boolean][] = [
      ['New adventure', () => void this.start(), true],
      ['Continue', () => this.game.go(new OverworldScene(this.game)), !!saved],
      ['Back', () => this.back(), true],
    ];
    if (input.wasPressed('ArrowDown', 'KeyS')) this.sel = (this.sel + 1) % items.length;
    if (input.wasPressed('ArrowUp', 'KeyW')) this.sel = (this.sel + items.length - 1) % items.length;
    if (input.wasPressed('Escape')) return this.back();
    items.forEach(([label, act, on], i) => {
      if (ui.hover(W / 2 - 90, 168 + i * 28, 180, 22) && ui.mouseMoved()) this.sel = i;
      if (ui.button(W / 2 - 90, 168 + i * 28, 180, 22, label, { selected: i === this.sel, disabled: !on })) act();
    });
    if (input.wasPressed('Enter', 'Space') && items[this.sel][2]) items[this.sel][1]();
  }

  private async start() {
    if (loadAdventure() && !(await ask('New adventure?', 'Start over from the beginning? Your adventure so far will be lost.', 'Start over'))) return;
    const s = newAdventure();
    s.cards.push('opening', `enter-${s.realm}`);
    saveAdventure(s);
    const world = new OverworldScene(this.game);
    this.game.go(new StoryScene(this.game, 'opening', new StoryScene(this.game, `enter-${s.realm}`, world)));
  }

  private back() {
    void import('./menus').then((m) => this.game.go(new m.TitleScene(this.game)));
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = this.game.time;
    drawBackground(ctx, 'jungle', t, W, H);
    titleText(ctx, 'ADVENTURE', W / 2, 40, 5);
    drawText(ctx, 'WALK THE REALMS - OPEN THE VAULTS - FIND THE RELICS', W / 2, 100, { align: 'center', color: '#d8d0ff' });
    const s = loadAdventure();
    if (s) {
      const realm = getRealm(s.realm)!;
      drawText(ctx, `SAVED IN ${realm.name.toUpperCase()}: ${s.cleared.length} VAULTS CLEARED, ${s.keys.length} KEYS, ${s.relics.length} RELICS`, W / 2, 124, { align: 'center', color: '#ffe080' });
    }
    panel(ctx, W / 2 - 100, 160, 200, 96, 0.7);
    this.game.ui.draw(ctx);
  }
}

// ---------------------------------------------------------------------------------------------

/** A story card: a few lines over a pixel-art backdrop. Any key moves on; Esc skips. */
export class StoryScene implements Scene {
  private t = 0;
  constructor(
    private game: Game,
    private card: string,
    private next: Scene,
  ) {}

  private text(): string {
    return getCard(this.card)?.lines.join('\n') ?? '';
  }

  update(dt: number) {
    const input = this.game.input;
    this.t += dt;
    if (!getCard(this.card)) return this.game.go(this.next);
    const shown = Math.floor(this.t * 40);
    if (input.wasPressed('Escape')) return this.game.go(this.next);
    if (this.t > 0.25 && (input.wasPressed('Enter', 'Space') || input.mouse.pressed)) {
      // the first press shows all the words; the next goes on
      if (shown < this.text().length) this.t = 999;
      else this.game.go(this.next);
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    const c = getCard(this.card);
    if (!c) return;
    const time = this.game.time;
    drawBackground(ctx, c.theme, time, W, H);
    drawBackdrop(ctx, c.backdrop, time, W);
    panel(ctx, 60, 160, W - 120, 130, 0.88);
    titleText(ctx, c.title.toUpperCase(), W / 2, 172, 2);
    const all = this.text();
    const shown = all.slice(0, Math.floor(this.t * 40));
    shown.split('\n').forEach((line, i) => drawText(ctx, line.toUpperCase(), W / 2, 204 + i * 14, { align: 'center', color: '#fff4c0' }));
    if (shown.length >= all.length && Math.floor(time * 2) % 2) drawText(ctx, 'PRESS ENTER', W / 2, 272, { align: 'center', color: '#a8f0ff' });
    drawText(ctx, 'ESC SKIPS', W - 70, H - 14, { align: 'center', color: '#8a8aa0' });
  }
}

// ---------------------------------------------------------------------------------------------

/** The overworld: walk the realm, enter vault doors, open gates, read the story, travel on. */
export class OverworldScene implements Scene {
  save: AdventureSave;
  ow!: Overworld;
  sim!: Sim;
  view: IsoView;
  fx = new Fx();
  private zoom = 2;
  private msg = { text: '', t: 0 };
  private card?: string;
  /** The cell the runner last stood still in (things happen when you arrive somewhere new). */
  private stood: Vec3 | null = null;
  private deadT = 0;
  private paused = false;
  private pauseSel = 0;

  constructor(
    private game: Game,
    opts: { message?: string; card?: string } = {},
  ) {
    this.save = loadAdventure() ?? newAdventure();
    this.view = new IsoView(W / this.zoom, (H - HUD_H) / this.zoom);
    this.load();
    if (opts.message) this.say(opts.message);
    if (opts.card && !this.save.cards.includes(opts.card) && getCard(opts.card)) this.card = opts.card;
  }

  /** (Re)build the realm as this save finds it: gates applied, the runner where they stood. */
  private load() {
    this.ow = getRealm(this.save.realm) ?? getRealm(newAdventure().realm)!;
    const lv = applyGates(this.ow, this.save);
    const p = this.save.pos;
    // somewhere you can stand, or else the realm's spawn
    lv.player = { ...this.ow.spawn };
    this.sim = new Sim(lv);
    const st = lv.inside(p.x, p.y, p.z) && lv.get(p.x, p.y, p.z) === T.EMPTY ? support(this.sim, p.x, p.y, p.z) : S.FALL;
    if (st === S.STAND || st === S.LADDER) {
      lv.player = { ...p };
      this.sim = new Sim(lv);
    }
    this.stood = { ...lv.player };
    this.deadT = 0;
    this.view.layout(this.sim, lv.player, true);
  }

  private say(text: string) {
    this.msg = { text, t: 3 };
  }

  private persist() {
    saveAdventure(this.save);
  }

  get here(): Vec3 {
    const p = this.sim.player;
    return { x: p.x, y: p.y, z: p.z };
  }

  update(dt: number) {
    const input = this.game.input;
    this.msg.t -= dt;
    if (this.card) {
      const card = this.card;
      this.card = undefined;
      this.save.cards.push(card);
      this.persist();
      return this.game.go(new StoryScene(this.game, card, this));
    }
    if (this.paused) return this.updatePause();
    if (ctl.pressed(input, 'pause')) {
      this.paused = true;
      this.pauseSel = 0;
      return;
    }
    if (ctl.pressed(input, 'minimap')) return this.game.go(new RealmMapScene(this.game, this));
    if (ctl.pressed(input, 'rotLeft')) this.view.turn(-1);
    if (ctl.pressed(input, 'rotRight')) this.view.turn(1);
    if (ctl.pressed(input, 'zoom')) {
      this.zoom = this.zoom === 2 ? 1 : 2;
      const rot = this.view.rot;
      this.view = new IsoView(W / this.zoom, (H - HUD_H) / this.zoom);
      this.view.snapTo(rot);
      this.view.layout(this.sim, this.sim.pos(this.sim.player), true);
    }
    this.view.tick(dt);

    const sim = this.sim;
    const dirs = heldDirs(input).map((k) => screenKey(k, this.view.rot));
    sim.update(dt, { dirs, digLeft: false, digRight: false, snapStop: true });
    const pal = PALETTES[this.ow.theme];
    for (const e of sim.events) {
      this.fx.onEvent(e, pal, true);
      playEvent(this.game.synth, e);
    }
    sim.events.length = 0;
    this.fx.update(dt);

    if (!sim.player.alive) {
      // a fall off the edge of the world: back to where you last stood safely
      this.deadT += dt;
      if (this.deadT > 0.8) this.load();
    } else this.arrive();
    if (ctl.pressed(input, 'use') || input.wasPressed('Enter')) this.use();
    this.view.layout(sim, sim.pos(sim.player));
  }

  /** Reaching a cell (on the way through, or stopping in it): things that happen when you get somewhere. */
  private arrive() {
    const a = this.sim.player;
    // mid-move, the cell just reached is the one the move started from
    const p = a.moving ? { x: a.fx, y: a.fy, z: a.fz } : this.here;
    if (this.stood && same(this.stood, p)) return;
    this.stood = p;
    const link = linkAt(this.ow, p);
    if (link && getRealm(link.to)) {
      this.save.realm = link.to;
      this.save.pos = { ...link.arrive };
      const card = `enter-${link.to}`;
      this.persist();
      return this.game.go(new OverworldScene(this.game, { card }));
    }
    // somewhere solid to stand is somewhere to come back to
    if (support(this.sim, p.x, p.y, p.z) === S.STAND) {
      this.save.pos = p;
      this.persist();
    }
    const story = storyAt(this.ow, p);
    if (story && !this.save.cards.includes(story.card)) this.card = story.card;
  }

  /** Use: enter the door you stand at, or open the gate in front of you. */
  private use() {
    const p = this.here;
    if (!this.sim.player.alive || this.sim.player.moving) return;
    const door = doorAt(this.ow, p);
    if (door && getVault(door.vault)) {
      this.save.pos = { ...door.at };
      this.persist();
      return this.game.go(new PlayScene(this.game, { kind: 'vault', vault: door.vault, door: door.at }));
    }
    const gate = gateNear(this.ow, p, this.save);
    if (!gate) return;
    if (gate.kind !== 'key') return this.say(`IT WILL TAKE THE ${RELIC_NAMES[gate.kind].toUpperCase()}`);
    if (!openGate(this.save, gate)) return this.say(`LOCKED - IT TAKES KEY ${(gate.key ?? '').toUpperCase()}`);
    this.persist();
    const pos = this.here;
    this.save.pos = pos;
    this.load();
    this.say('THE GATE OPENS');
  }

  /** What Use would do here, for the prompt. */
  private prompt(): string {
    const p = this.here;
    if (!this.sim.player.alive) return '';
    const door = doorAt(this.ow, p);
    const use = keysFor('use');
    if (door) {
      const v = getVault(door.vault);
      return v ? `${use}: ENTER ${v.name.toUpperCase()}${this.save.cleared.includes(v.id) ? ' (CLEARED)' : ''}` : '';
    }
    const gate = gateNear(this.ow, p, this.save);
    if (gate?.kind === 'key') return this.save.keys.includes(gate.key ?? '') ? `${use}: OPEN THE GATE (KEY ${(gate.key ?? '').toUpperCase()})` : `A LOCKED GATE - IT TAKES KEY ${(gate.key ?? '').toUpperCase()}`;
    if (gate) return `NEEDS THE ${RELIC_NAMES[gate.kind].toUpperCase()}`;
    return '';
  }

  private pauseItems(): [string, () => void][] {
    return [
      ['Resume', () => (this.paused = false)],
      ['Realm map', () => this.game.go(new RealmMapScene(this.game, this))],
      ['Save & quit to title', () => {
        this.persist();
        void import('./menus').then((m) => this.game.go(new m.TitleScene(this.game)));
      }],
    ];
  }

  private updatePause() {
    const input = this.game.input;
    const ui = this.game.ui;
    const items = this.pauseItems();
    if (ctl.pressed(input, 'pause')) {
      this.paused = false;
      return;
    }
    ui.manual();
    if (input.wasPressed('ArrowUp', 'KeyW')) this.pauseSel = (this.pauseSel + items.length - 1) % items.length;
    if (input.wasPressed('ArrowDown', 'KeyS')) this.pauseSel = (this.pauseSel + 1) % items.length;
    items.forEach(([label, act], i) => {
      if (ui.hover(W / 2 - 100, 140 + i * 24, 200, 20) && ui.mouseMoved()) this.pauseSel = i;
      if (ui.button(W / 2 - 100, 140 + i * 24, 200, 20, label, { selected: i === this.pauseSel })) act();
    });
    if (input.wasPressed('Enter', 'Space')) items[this.pauseSel][1]();
  }

  /** Doors, shut gates, story notes and realm links, as sprites in the scene. */
  props(time: number): Prop[] {
    const art = adventureArt();
    const out: Prop[] = [];
    const p = this.here;
    for (const d of this.ow.doors) {
      const img = this.save.cleared.includes(d.vault) ? art.door.cleared : same(d.at, p) ? art.door.open[Math.floor(time * 8) % art.door.open.length] : art.door.shut;
      out.push({ ...d.at, img, dy: -2 });
    }
    for (const g of this.ow.gates) {
      if (gateOpen(g, this.save)) continue;
      const img = g.kind === 'key' ? art.keyGate : g.kind === 'pickaxe' ? art.crack : g.kind === 'diving helm' ? art.deep : g.kind === 'wind cloak' ? art.vent : null;
      if (!img) continue; // lava draws itself
      for (const c of g.cells) out.push({ ...c.at, img, cube: true });
    }
    for (const s of this.ow.stories) if (!this.save.cards.includes(s.card)) out.push({ ...s.at, img: art.story, dy: -18 + Math.round(Math.sin(time * 3) * 2) });
    for (const l of this.ow.links) out.push({ ...l.at, img: art.link, dy: 2 - Math.round(Math.sin(time * 4) * 1) });
    return out;
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = this.game.time;
    drawBackground(ctx, this.ow.theme, t, W, H, this.view.ox);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H - HUD_H);
    ctx.clip();
    ctx.scale(this.zoom, this.zoom);
    this.view.draw(ctx, this.sim, this.fx, t, { props: this.props(t) });
    ctx.restore();
    drawAdventureHud(ctx, this.save, this.ow);
    const prompt = this.prompt();
    if (prompt) {
      panel(ctx, W / 2 - prompt.length * 3 - 8, H - HUD_H - 22, prompt.length * 6 + 16, 16, 0.85);
      drawText(ctx, prompt, W / 2, H - HUD_H - 18, { align: 'center', color: '#ffe8a0' });
    }
    if (this.msg.t > 0) {
      panel(ctx, W / 2 - this.msg.text.length * 6 - 12, 20, this.msg.text.length * 12 + 24, 26, 0.85);
      titleText(ctx, this.msg.text, W / 2, 26, 2);
    }
    if (this.paused) {
      panel(ctx, W / 2 - 120, 100, 240, 52 + this.pauseItems().length * 24);
      titleText(ctx, 'PAUSED', W / 2, 110, 2);
      this.game.ui.draw(ctx);
    }
  }
}

/** The adventure's status bar: realm, keys, relics and vaults cleared. */
export function drawAdventureHud(ctx: CanvasRenderingContext2D, save: AdventureSave, ow: Overworld) {
  const art = adventureArt();
  const y = H - HUD_H;
  const g = ctx.createLinearGradient(0, y, 0, H);
  g.addColorStop(0, '#3a3a42');
  g.addColorStop(1, '#1a1a20');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, HUD_H);
  const box = (x: number, w: number) => bevel(ctx, x, y + 3, w, HUD_H - 6, '#101014');
  box(4, 128);
  drawText(ctx, ow.name.toUpperCase(), 10, y + 8, { color: '#fff4c0' });
  box(136, 46);
  ctx.drawImage(art.key, 141, y + 6);
  drawText(ctx, `X${save.keys.length}`, 156, y + 8, { color: save.keys.length ? '#ffe080' : '#8a8aa0' });
  box(186, 76);
  RELICS.forEach((r, i) => {
    const held = save.relics.includes(r);
    ctx.globalAlpha = held ? 1 : 0.22;
    ctx.drawImage(art.relic[r], 192 + i * 17, y + 6);
    ctx.globalAlpha = 1;
  });
  const done = completion(save, ow.realm);
  box(266, 86);
  drawText(ctx, `VAULTS ${done.cleared}/${done.vaults}`, 273, y + 8, { color: done.cleared === done.vaults && done.vaults ? '#80ff90' : '#ffffff' });
  box(356, 56);
  ctx.drawImage(art.treasure, 361, y + 6);
  drawText(ctx, `${done.found}/${done.treasures}`, 377, y + 8, { color: done.found === done.treasures && done.treasures ? '#80ff90' : done.found ? '#ffe080' : '#8a8aa0' });
  drawText(ctx, `${keysFor('minimap')} MAP  ESC MENU`, W - 8, y + 8, { align: 'right', color: '#8a8aa0' });
}

/** How much of a realm is done: vaults cleared, and side-vault treasures found, out of its totals. */
export function completion(save: AdventureSave, realm: string): { cleared: number; vaults: number; found: number; treasures: number } {
  const vaults = vaultsIn(realm);
  const treasures = vaults.flatMap((v) => (v.reward && 'treasure' in v.reward ? [v.reward.treasure] : []));
  return {
    cleared: vaults.filter((v) => save.cleared.includes(v.id)).length,
    vaults: vaults.length,
    found: treasures.filter((t) => save.treasures.includes(t)).length,
    treasures: treasures.length,
  };
}

// ---------------------------------------------------------------------------------------------

/** The realm from above: where the doors, gates and ways on are, and where you stand. */
export class RealmMapScene implements Scene {
  constructor(
    private game: Game,
    private back: OverworldScene,
  ) {}

  update() {
    const input = this.game.input;
    if (input.wasPressed('Escape', 'Enter', 'Space') || ctl.pressed(input, 'minimap') || input.mouse.pressed) this.game.go(this.back);
  }

  draw(ctx: CanvasRenderingContext2D) {
    const { ow, save } = this.back;
    const lv = applyGates(ow, save);
    drawBackground(ctx, ow.theme, this.game.time, W, H);
    titleText(ctx, ow.name.toUpperCase(), W / 2, 10, 3);
    const px = minimapScale(lv.w, lv.d, 520, 230, 10);
    const mw = lv.w * px, mh = lv.d * px;
    const x0 = Math.floor((W - mw) / 2), y0 = 48;
    panel(ctx, x0 - 6, y0 - 6, mw + 12, mh + 12, 0.9);
    drawIsoTerrain(ctx, lv, x0, y0, px);
    const art = adventureArt();
    const at = (p: Vec3, img: HTMLCanvasElement) => ctx.drawImage(img, Math.round(x0 + (p.x + 0.5) * px - img.width / 2), Math.round(y0 + (p.z + 0.5) * px - img.height / 2));
    for (const g of ow.gates) {
      if (gateOpen(g, save)) continue;
      for (const c of g.cells) {
        ctx.fillStyle = g.kind === 'key' ? '#ffd040' : '#ff5040';
        ctx.fillRect(x0 + c.at.x * px, y0 + c.at.z * px, px, px);
      }
      const c = g.cells[0].at;
      at({ x: c.x, y: c.y, z: c.z - 1 }, g.kind === 'key' ? art.key : art.relic[g.kind]);
    }
    for (const d of ow.doors) {
      const done = save.cleared.includes(d.vault);
      ctx.fillStyle = done ? '#80ff90' : '#ffe060';
      ctx.fillRect(x0 + d.at.x * px + 1, y0 + d.at.z * px + 1, px - 2, px - 2);
      ctx.fillStyle = '#000';
      ctx.fillRect(x0 + d.at.x * px + px / 2 - 1, y0 + d.at.z * px + px / 2 - 1, 2, 2);
      // a side vault's treasure, until it's found
      const rw = getVault(d.vault)?.reward;
      if (rw && 'treasure' in rw && !save.treasures.includes(rw.treasure)) at({ ...d.at, z: d.at.z + 1 }, art.treasure);
    }
    for (const l of ow.links) at(l.at, art.link);
    for (const s of ow.stories) if (!save.cards.includes(s.card)) at(s.at, art.story);
    const me = this.back.here;
    ctx.fillStyle = '#000000';
    ctx.fillRect(x0 + me.x * px - 2, y0 + me.z * px - 2, px + 4, px + 4);
    ctx.fillStyle = Math.floor(this.game.time * 3) % 2 ? '#ffffff' : '#a8f0ff';
    ctx.fillRect(x0 + me.x * px - 1, y0 + me.z * px - 1, px + 2, px + 2);
    const ly = y0 + mh + 16;
    drawText(ctx, 'YELLOW VAULT  GREEN CLEARED  GEM TREASURE  GOLD KEY GATE  RED RELIC GATE  WHITE YOU', W / 2, ly, { align: 'center', color: '#c8d0ff' });
    const done = completion(save, ow.realm);
    drawText(ctx, `VAULTS CLEARED ${done.cleared}/${done.vaults}    TREASURES FOUND ${done.found}/${done.treasures}`, W / 2, ly + 14, { align: 'center', color: done.cleared === done.vaults && done.found === done.treasures ? '#80ff90' : '#ffe080' });
    if (save.treasures.length) drawText(ctx, `TREASURES: ${save.treasures.join(', ').toUpperCase()}`.slice(0, 100), W / 2, ly + 28, { align: 'center', color: '#c8d0ff' });
    drawText(ctx, 'ESC OR ENTER: BACK', W / 2, H - 16, { align: 'center', color: '#8a8aa0' });
  }
}
