// The game simulation: runner, wardens, digging, gold, and the elemental hazards.

import { Rng, hash3 } from '@games/engine';
import { Level, T, DIR_VEC, WARDEN_KINDS, BOMB, ITEM, POWER, isPower, channelOf, type Vec3, type WardenKind, type WardenSpawn } from './level';
import { buildGraph, reach } from './solver';
import { S, type World, support, legalMove, ladderWall, lateralDirs, forEachMove, computeWind, isSolid, isPassable, isFlammable, voidBelow } from './rules';

export const HOLE_TIME = 6.5;
export const HOLE_DIG = 0.3; // time the hole spends "being dug"
export const HOLE_REFILL = 0.6;
export const BREATH_MAX = 5;
export const BURN_TIME = 2.2;
export const JET_PERIOD = 3.2;
export const JET_ON = 1.2;

const DUR = { walk: 0.14, climb: 0.16, bar: 0.16, fall: 0.075, swim: 0.24, wind: 0.2, escape: 0.3 };

/** 'rise' / 'drop' are pure vertical moves (swim up / dive / let go); same as up/down in side view. */
export type Key = 'left' | 'right' | 'up' | 'down' | 'rise' | 'drop';
const KEY_DIR: Record<Key, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], rise: [0, 0], drop: [0, 0] };

export interface PlayerInput {
  /** Held direction keys, most recently pressed first. */
  dirs: Key[];
  digLeft: boolean;
  digRight: boolean;
  /** Face a direction without moving (iso: needed to aim the digger). */
  turn?: Key;
  /** Test hook: request this exact move instead of interpreting keys. */
  raw?: [number, number, number];
  /** Keyboard play: letting go of a direction early in a step settles back into the cell you left. */
  snapStop?: boolean;
  /** Use a lever or switch you're facing. */
  use?: boolean;
  /** Drop the selected bomb in front of you. */
  bomb?: boolean;
  /** Select the next bomb type you're carrying, or a specific one (1-6). */
  bombNext?: boolean;
  bombSelect?: number;
  /** Pick up / drop a power-up. */
  pickup?: boolean;
}

export const POWER_TIME = 8;
export const FREEZE_TIME = 4;

/** A bomb lying (or falling) in the world. Armed bombs are wired to trip wires and can't be picked up. */
export interface Bomb {
  x: number; y: number; z: number;
  type: number;
  fuse: number;
  fallT: number;
  armed: boolean;
  channel: number;
}

export const BOMB_FUSE = 1.6;
export const LEVER_TIME = 8;

export type MoveKind = 'walk' | 'climb' | 'bar' | 'fall' | 'swim' | 'wind' | 'escape';

export interface Actor {
  id: number;
  kind: 'player' | 'warden';
  x: number; y: number; z: number; // current (or destination) cell
  fx: number; fy: number; fz: number; // cell we're moving from
  t: number;
  dur: number;
  moving: boolean;
  moveKind: MoveKind;
  fdx: number; fdz: number; // facing
  state: number;
  alive: boolean;
  deadTime: number;
  busy: number; // digging
  breath: number;
  windT: number;
  anim: number;
  // warden only
  carrying: boolean;
  /** Where the gold this warden carries was first laid (null when not carrying). */
  goldFrom: Vec3 | null;
  dropIn: number;
  /** Seconds this warden has been carrying gold. */
  carryT: number;
  /** Seconds left frozen by fool's gold. */
  frozen: number;
  trapped: number;
  escape: Vec3 | null;
  spawn: Vec3;
  wait: number;
  color: number;
  wardenKind: WardenKind;
  /** Wild wardens: currently chasing (they spotted you) rather than walking their track. */
  chasing: boolean;
}

/**
 * Small advantages the runner can carry into a level (the iso adventure's relics). Left out, the
 * game plays exactly as it always has.
 */
export interface Perks {
  /** How long a dig keeps the runner busy, as a fraction of the usual (Pickaxe). */
  digBusy?: number;
  /** Seconds of breath under water (Diving helm); the usual is BREATH_MAX. */
  breathMax?: number;
  /** Touches of fire or lava the runner survives this level (Heat ward). */
  fireWards?: number;
  /** How hard side winds push the runner, as a fraction of the usual (Wind cloak). */
  gust?: number;
}

/** After a Heat ward saves you, how long fire can't touch you (time to get clear). */
export const WARD_TIME = 1.5;

export interface SimEvent {
  type:
    | 'dig' | 'refill' | 'gold' | 'wardenGold' | 'wardenDrop' | 'trap' | 'wardenDie' | 'die' | 'exitOpen' | 'reveal' | 'win'
    | 'splash' | 'ignite' | 'burnout' | 'steam' | 'crumble' | 'land' | 'respawn' | 'jet' | 'noDig'
    | 'bombDrop' | 'boom' | 'pickup' | 'trigger' | 'leverReset' | 'phase'
    | 'extraLife' | 'powerOn' | 'powerEnd' | 'mine' | 'freeze' | 'ward';
  /** For 'boom': every cell the blast reached, as indexes into a w x h grid. */
  cells?: number[];
  w?: number;
  h?: number;
  /** For 'dig': the cell the runner fired from. */
  from?: Vec3;
  x: number; y: number; z: number;
  cause?: string;
}

function newActor(id: number, kind: Actor['kind'], p: WardenSpawn): Actor {
  return {
    id, kind, x: p.x, y: p.y, z: p.z, fx: p.x, fy: p.y, fz: p.z, t: 0, dur: 1, moving: false, moveKind: 'walk',
    fdx: 1, fdz: 0, state: S.STAND, alive: true, deadTime: 0, busy: 0, breath: BREATH_MAX, windT: 0, anim: 0,
    carrying: false, goldFrom: null, dropIn: 0, carryT: 0, frozen: 0, trapped: 0, escape: null, spawn: { x: p.x, y: p.y, z: p.z }, wait: 0,
    wardenKind: p.kind ?? 'chaser', chasing: false, color: WARDEN_KINDS.indexOf(p.kind ?? 'chaser'),
  };
}

export class Sim implements World {
  lv: Level;
  mode: Level['mode'];
  w: number; h: number; d: number;
  holes: Float32Array;
  burn: Float32Array;
  heat: Float32Array;
  crumble: Float32Array;
  windArr: Int8Array;
  jetFlame: Uint8Array;
  jets: number[] = [];
  /** Cells each blue/purple warden patrols, drawn on the floor so you can read their routes. */
  tracks: { kind: WardenKind; cells: number[] }[] = [];
  player: Actor;
  wardens: Actor[] = [];
  bombs: Bomb[] = [];
  /** Bombs carried, by type (index 1-6). */
  inventory = [0, 0, 0, 0, 0, 0, 0];
  activeBomb = 1;
  kegs = 0;
  /** Trigger channels: whether each one's phase blocks are currently flipped. */
  channels = [false, false, false, false];
  /** The power-up you're holding (0 = none), and seconds left if it's running. */
  power = 0;
  powerT = 0;
  minesLeft = 0;
  /** Extra lives collected this attempt (the play scene turns these into lives). */
  extraLives = 0;
  /** Bombs waiting for the plunger. */
  mines: { x: number; y: number; z: number; armed: boolean }[] = [];
  decoys: { x: number; y: number; z: number }[] = [];
  private levers = new Map<number, number>(); // lever cell -> seconds left
  private usedTriggers = new Set<number>();
  private goldHome = new Map<number, Vec3>(); // gold a warden put down -> where that gold was first laid
  private phaseCells: number[] = [];
  time = 0;
  goldTotal: number;
  exitOpen = false;
  status: 'playing' | 'dying' | 'dead' | 'won' = 'playing';
  score = 0;
  events: SimEvent[] = [];
  wardenSlow: number;
  /** Chance a warden plans a full route to you; otherwise it just heads straight at you. */
  wardenSmart: number;
  /** The runner's perks (none by default). */
  perks: Perks;
  /** Seconds of breath the runner has under water. */
  breathMax = BREATH_MAX;
  /** Heat wards left, and how long the current one still shields the runner. */
  fireWards = 0;
  wardT = 0;
  private rng: Rng;
  private windDirty = true;
  private noDigT = -1;
  private flowT = 0;

  constructor(level: Level, opts: { wardenSlow?: number; wardenSmart?: number; seed?: string; perks?: Perks } = {}) {
    this.lv = level.clone();
    this.mode = level.mode;
    this.w = level.w; this.h = level.h; this.d = level.d;
    const n = this.w * this.h * this.d;
    this.holes = new Float32Array(n);
    this.burn = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.crumble = new Float32Array(n);
    this.windArr = new Int8Array(n);
    this.jetFlame = new Uint8Array(n);
    this.wardenSlow = opts.wardenSlow ?? 1.4;
    this.wardenSmart = opts.wardenSmart ?? 1;
    this.rng = new Rng(opts.seed ?? level.seed ?? 'sim');
    for (let i = 0; i < n; i++) {
      const t = this.lv.tiles[i];
      if (t === T.JET) this.jets.push(i);
      if (t === T.PHASE_ON || t === T.PHASE_OFF) {
        this.phaseCells.push(i);
        if (t === T.PHASE_ON) this.lv.meta[i] |= 4; // remember how it started
      }
    }
    this.bombs = level.armed.map((b) => ({ x: b.x, y: b.y, z: b.z, type: b.type, fuse: Infinity, fallT: 0, armed: true, channel: b.channel }));
    this.player = newActor(0, 'player', level.player);
    this.perks = opts.perks ?? {};
    this.breathMax = this.perks.breathMax ?? BREATH_MAX;
    this.player.breath = this.breathMax;
    this.fireWards = this.perks.fireWards ?? 0;
    this.wardens = level.wardens.map((m, i) => newActor(i + 1, 'warden', m));
    // wardens take a moment to wake up, so the runner always gets a head start
    for (const m of this.wardens) m.wait = 1;
    for (const m of this.wardens) if (m.wardenKind !== 'chaser') this.tracks.push({ kind: m.wardenKind, cells: this.traceTrack(m) });
    this.goldTotal = level.goldCount();
    this.settleLavaWater();
    computeWind(this.w, this.h, this.d, (x, y, z) => this.lv.get(x, y, z), (x, y, z) => this.lv.getMeta(x, y, z), this.windArr);
    this.windDirty = false;
    if (this.goldTotal === 0) this.openExit();
  }

  /** All the gold is in: the exit opens and any hidden ladders appear. */
  private openExit(at?: { x: number; y: number; z: number }) {
    this.exitOpen = true;
    if (at) this.emit('exitOpen', at.x, at.y, at.z);
    let revealed = false;
    const { w, h } = this;
    for (let i = 0; i < this.lv.tiles.length; i++)
      if (this.lv.tiles[i] === T.HIDDEN_LADDER) {
        this.lv.tiles[i] = T.LADDER;
        revealed = true;
        if (at) this.emit('reveal', i % w, Math.floor(i / w) % h, Math.floor(i / (w * h)));
      }
    if (revealed) this.tilesChanged();
  }

  // ---- World interface ----
  tile(x: number, y: number, z: number) {
    const t = this.lv.get(x, y, z);
    // a hidden ladder is thin air until it appears
    return t === T.HIDDEN_LADDER ? T.EMPTY : t;
  }
  wind(x: number, y: number, z: number) {
    return this.lv.inside(x, y, z) ? this.windArr[this.lv.idx(x, y, z)] : -1;
  }
  /** A warden is a floor: trapped in a hole, standing, or walking off this cell sideways. */
  standOn(x: number, y: number, z: number) {
    for (const m of this.wardens) {
      if (!m.alive) continue;
      const here = m.x === x && m.y === y && m.z === z;
      if (m.trapped > 0 && here) return true;
      if (m.moving && m.fy !== m.y) continue; // climbing or falling wardens aren't something to stand on
      if (here) return true;
      if (m.moving && m.fx === x && m.fy === y && m.fz === z) return true;
    }
    return false;
  }

  get goldLeft(): number {
    let n = this.lv.goldCount();
    for (const m of this.wardens) if (m.carrying) n++;
    return n;
  }

  /** Interpolated render position of an actor. */
  pos(a: Actor): { x: number; y: number; z: number } {
    if (!a.moving) return { x: a.x, y: a.y, z: a.z };
    const t = a.t;
    return { x: a.fx + (a.x - a.fx) * t, y: a.fy + (a.y - a.fy) * t, z: a.fz + (a.z - a.fz) * t };
  }

  isDeadly(x: number, y: number, z: number): boolean {
    if (!this.lv.inside(x, y, z)) return false;
    const i = this.lv.idx(x, y, z);
    const t = this.lv.tiles[i];
    if (t === T.LAVA) return true;
    if (this.burn[i] > 0) return true;
    if (this.jetFlame[i]) return true;
    if (y + 1 < this.h) {
      const b = this.lv.idx(x, y + 1, z);
      if (this.burn[b] > 0 && this.lv.tiles[b] === T.WOOD) return true;
    }
    return false;
  }

  /** Seconds until the jet at this JET cell fires (0 while it is firing). */
  jetTimeToFire(i: number): number {
    const x = i % this.w, y = Math.floor(i / this.w) % this.h, z = Math.floor(i / (this.w * this.h));
    const c = (this.time + hash3(x, y, z, 7) * JET_PERIOD) % JET_PERIOD;
    return c < JET_ON ? 0 : JET_PERIOD - c;
  }

  /** Jet state at a JET cell: 0 idle, 1 warming up, 2 firing. */
  jetState(i: number): number {
    const x = i % this.w, y = Math.floor(i / this.w) % this.h, z = Math.floor(i / (this.w * this.h));
    const c = (this.time + hash3(x, y, z, 7) * JET_PERIOD) % JET_PERIOD;
    if (c < JET_ON) return 2;
    if (c > JET_PERIOD - 0.6) return 1;
    return 0;
  }

  private emit(type: SimEvent['type'], x: number, y: number, z: number, cause?: string) {
    this.events.push({ type, x, y, z, cause });
  }

  // ---- main update ----
  update(dt: number, input: PlayerInput) {
    if (this.status === 'won' || this.status === 'dead') return;
    this.time += dt;
    this.updateHoles(dt);
    this.updateHazards(dt);
    if (this.windDirty) {
      computeWind(this.w, this.h, this.d, (x, y, z) => this.lv.get(x, y, z), (x, y, z) => this.lv.getMeta(x, y, z), this.windArr);
      this.windDirty = false;
    }

    if (this.status === 'dying') {
      this.player.deadTime += dt;
      if (this.player.deadTime > 1.6) this.status = 'dead';
    } else {
      this.updatePlayer(dt, input);
    }
    this.updateDevices(dt);
    for (const m of this.wardens) this.updateWarden(dt, m);
    this.checkCollisions();
  }

  private tilesChanged() {
    this.windDirty = true;
  }

  // ---- holes ----
  private updateHoles(dt: number) {
    const n = this.holes.length;
    for (let i = 0; i < n; i++) {
      if (this.holes[i] <= 0) continue;
      this.holes[i] -= dt;
      if (this.holes[i] <= 0) {
        this.holes[i] = 0;
        this.lv.tiles[i] = T.BRICK;
        this.tilesChanged();
        const x = i % this.w, y = Math.floor(i / this.w) % this.h, z = Math.floor(i / (this.w * this.h));
        this.emit('refill', x, y, z);
        for (const a of [this.player, ...this.wardens]) {
          if (!a.alive) continue;
          if (a.x === x && a.y === y && a.z === z) this.kill(a, 'crushed');
        }
      }
    }
  }

  // ---- hazards: fire, water, crumbling floors, jets ----
  private updateHazards(dt: number) {
    const { w, h } = this;
    const lv = this.lv;
    const n = lv.tiles.length;

    // Jets
    this.jetFlame.fill(0);
    for (const i of this.jets) {
      if (lv.tiles[i] !== T.JET) continue;
      if (this.jetState(i) !== 2) continue;
      const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
      for (let k = 1; k <= 2; k++) {
        if (y - k < 0) break;
        const j = lv.idx(x, y - k, z);
        const t = lv.tiles[j];
        if (isFlammable(t, lv.meta[j]) && this.burn[j] <= 0) this.ignite(j);
        if (!isPassable(t)) break;
        this.jetFlame[j] = 1;
      }
    }

    // Fire
    for (let i = 0; i < n; i++) {
      const t = lv.tiles[i];
      if (this.burn[i] > 0) {
        const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
        // water puts it out
        if (this.nearTile(x, y, z, T.WATER)) {
          this.burn[i] = 0;
          this.heat[i] = 0;
          this.emit('steam', x, y, z);
          continue;
        }
        this.burn[i] -= dt;
        if (this.burn[i] <= 0) {
          this.burn[i] = 0;
          lv.tiles[i] = T.EMPTY;
          lv.meta[i] = 0;
          this.tilesChanged();
          this.emit('burnout', x, y, z);
          continue;
        }
        if (this.burn[i] < BURN_TIME - 0.4) this.heatNeighbors(x, y, z, dt * 2.2);
      } else if (isFlammable(t, lv.meta[i])) {
        const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
        if (this.nearTile(x, y, z, T.LAVA)) this.heat[i] += dt * 0.25;
        if (this.heat[i] >= 1) this.ignite(i);
      }
    }

    // Crumbling floors
    for (let i = 0; i < n; i++) {
      if (this.crumble[i] <= 0) continue;
      this.crumble[i] -= dt;
      if (this.crumble[i] <= 0) {
        this.crumble[i] = 0;
        lv.tiles[i] = T.EMPTY;
        this.tilesChanged();
        const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
        this.emit('crumble', x, y, z);
      }
    }

    // Water flow (a few times a second)
    this.flowT += dt;
    if (this.flowT >= 0.1) {
      this.flowT = 0;
      this.flowWater();
    }
  }

  private nearTile(x: number, y: number, z: number, t: number): boolean {
    for (const [dx, dy, dz] of DIR_VEC) if (this.lv.get(x + dx, y + dy, z + dz) === t) return true;
    return this.lv.get(x, y + 1, z) === t;
  }

  private heatNeighbors(x: number, y: number, z: number, amt: number) {
    const lv = this.lv;
    for (const [dx, dy, dz] of [...DIR_VEC, [0, 1, 0] as const]) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (!lv.inside(nx, ny, nz)) continue;
      const j = lv.idx(nx, ny, nz);
      if (this.burn[j] > 0 || !isFlammable(lv.tiles[j], lv.meta[j])) continue;
      this.heat[j] += amt;
      if (this.heat[j] >= 1) this.ignite(j);
    }
  }

  private ignite(i: number) {
    if (this.burn[i] > 0) return;
    this.burn[i] = BURN_TIME;
    this.heat[i] = 0;
    const w = this.w, h = this.h;
    this.emit('ignite', i % w, Math.floor(i / w) % h, Math.floor(i / (w * h)));
  }

  private settleLavaWater() {
    const lv = this.lv;
    for (let z = 0; z < this.d; z++)
      for (let y = 0; y < this.h; y++)
        for (let x = 0; x < this.w; x++)
          if (lv.get(x, y, z) === T.LAVA && this.nearTile(x, y, z, T.WATER)) lv.set(x, y, z, T.STONE);
  }

  private flowWater() {
    const { w, h, d, lv } = this;
    const moved = new Uint8Array(lv.tiles.length);
    const open = (t: number) => t === T.EMPTY || t === T.HOLE;
    let changed = false;
    for (let y = h - 1; y >= 0; y--)
      for (let z = 0; z < d; z++)
        for (let x = 0; x < w; x++) {
          const i = lv.idx(x, y, z);
          if (lv.tiles[i] !== T.WATER || moved[i]) continue;
          // water meets lava: cools it into stone
          for (const [dx, dy, dz] of [...DIR_VEC, [0, 1, 0] as const]) {
            if (lv.get(x + dx, y + dy, z + dz) === T.LAVA) {
              lv.set(x + dx, y + dy, z + dz, T.STONE);
              this.emit('steam', x + dx, y + dy, z + dz);
              changed = true;
            }
          }
          if (y + 1 < h) {
            const b = lv.idx(x, y + 1, z);
            if (open(lv.tiles[b])) {
              lv.tiles[b] = T.WATER;
              lv.tiles[i] = T.EMPTY;
              moved[b] = 1;
              changed = true;
              continue;
            }
          } else if (voidBelow(this, y)) {
            lv.tiles[i] = T.EMPTY; // pours off the island
            changed = true;
            continue;
          }
          // spread sideways only if it will fall, or there's water pressing from above
          const pressed = lv.get(x, y - 1, z) === T.WATER;
          const dirs = this.rng.shuffle([...(this.mode === 'iso' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]])]);
          for (const [dx, dz] of dirs) {
            const nx = x + dx, nz = z + dz;
            if (!lv.inside(nx, y, nz)) continue;
            const j = lv.idx(nx, y, nz);
            if (!open(lv.tiles[j])) continue;
            const below = y + 1 < h ? lv.tiles[lv.idx(nx, y + 1, nz)] : T.STONE;
            if (open(below) || pressed) {
              lv.tiles[j] = T.WATER;
              lv.tiles[i] = T.EMPTY;
              moved[j] = 1;
              changed = true;
              break;
            }
          }
        }
    if (changed) this.tilesChanged();
  }

  // ---- movement helpers ----
  private startMove(a: Actor, dx: number, dy: number, dz: number, dur: number, kind: MoveKind) {
    a.fx = a.x; a.fy = a.y; a.fz = a.z;
    a.x += dx; a.y += dy; a.z += dz;
    a.t = 0;
    a.dur = dur;
    a.moving = true;
    a.moveKind = kind;
    if (dx || dz) {
      a.fdx = dx;
      a.fdz = dz;
    }
  }

  private moveDuration(a: Actor, s: number, dx: number, dy: number, dz: number): [number, MoveKind] {
    let dur: number;
    let kind: MoveKind;
    const target = this.lv.get(a.x + dx, a.y + dy, a.z + dz);
    if (s === S.WATER || target === T.WATER) { dur = DUR.swim; kind = 'swim'; }
    else if (dy !== 0) { dur = DUR.climb; kind = 'climb'; }
    else if (s === S.BAR || target === T.BAR) { dur = DUR.bar; kind = 'bar'; }
    else { dur = DUR.walk; kind = 'walk'; }
    const wd = this.wind(a.x, a.y, a.z);
    if (wd >= 0 && wd !== 2) {
      const [wx, , wz] = DIR_VEC[wd];
      const dot = wx * dx + wz * dz;
      // a Wind cloak takes some of the bite out of a head or tail wind
      const gust = a.kind === 'player' ? this.perks.gust ?? 1 : 1;
      if (dot < 0) dur *= 1 + 0.8 * gust;
      else if (dot > 0) dur *= 1 - 0.3 * gust;
    }
    if (a.kind === 'warden') dur *= this.wardenSlow;
    return [dur, kind];
  }

  private occupiedByWarden(x: number, y: number, z: number, self?: Actor): boolean {
    for (const m of this.wardens) {
      if (m === self || !m.alive) continue;
      if (m.x === x && m.y === y && m.z === z) return true;
    }
    return false;
  }

  /** Advance an actor along its current move; calls decide() whenever it is free to choose. */
  private stepActor(a: Actor, dt: number, decide: () => void) {
    let rem = dt;
    for (let iter = 0; iter < 3 && rem > 0; iter++) {
      if (!a.moving) {
        decide();
        if (!a.moving) break;
      }
      const need = (1 - a.t) * a.dur;
      if (rem < need) {
        a.t += rem / a.dur;
        rem = 0;
      } else {
        rem -= need;
        a.t = 1;
        a.moving = false;
        this.arrive(a);
        if (!a.alive || a.trapped > 0 || a.frozen > 0) break;
      }
    }
  }

  private arrive(a: Actor) {
    const { x, y, z } = a;
    const lv = this.lv;
    const i = lv.idx(x, y, z);
    const s = support(this, x, y, z);
    if (a.moveKind === 'fall' && s !== S.FALL) this.emit(s === S.SURFACE || s === S.WATER ? 'splash' : 'land', x, y, z);
    if (a.moveKind !== 'swim' && lv.tiles[i] === T.WATER && a.fy < y) this.emit('splash', x, y, z);

    // crumbling floor underfoot
    this.touchCrumble(a);

    this.steppedOn(a);
    this.touchTraps(a);
    if (!a.alive) return;
    if (a.kind === 'player') for (const m of this.mines) if (!m.armed && (m.x !== x || m.y !== y || m.z !== z)) m.armed = true;
    if (a.kind === 'player') {
      if (lv.items[i]) this.pickup(i);
      if (lv.gold[i]) {
        lv.gold[i] = 0;
        this.score += 250;
        this.emit('gold', x, y, z);
        if (this.goldLeft === 0 && !this.exitOpen) this.openExit({ x, y, z });
      }
      if (lv.tiles[i] === T.EXIT && this.exitOpen && this.status === 'playing') {
        this.status = 'won';
        this.score += 1500;
        this.emit('win', x, y, z);
      }
    } else {
      if (a.escape) {
        const e = a.escape;
        a.escape = null;
        this.startMove(a, e.x - x, e.y - y, e.z - z, DUR.walk * this.wardenSlow, 'escape');
        return;
      }
      if (lv.tiles[i] === T.HOLE && this.holes[i] > 0) {
        a.trapped = 2.4 * (this.wardenSlow / 1.4); // slower wardens on easy levels also stay stuck longer
        this.score += 75;
        this.emit('trap', x, y, z);
        if (a.carrying) this.dropGold(a, x, y - 1, z);
        return;
      }
      if (lv.gold[i] && !a.carrying && this.rng.chance(0.6)) {
        lv.gold[i] = 0;
        a.carrying = true;
        a.goldFrom = this.goldHome.get(i) ?? { x, y, z };
        this.goldHome.delete(i);
        a.carryT = 0;
        a.dropIn = this.rng.int(6, 22);
        this.emit('wardenGold', x, y, z);
      } else if (a.carrying) {
        a.dropIn--;
        if ((a.dropIn <= 0 || a.carryT > 8) && s === S.STAND && lv.tiles[i] === T.EMPTY && !lv.gold[i]) this.dropGold(a, x, y, z);
      }
    }
  }

  /** Put down the gold a warden carries at (x, y, z). Gold the runner couldn't reach there and live goes
   *  back to where it was first laid instead (unless `relocate` is false: a warden trapped in your hole
   *  drops it where it is). Returns false if (x, y, z) can't hold gold right now. */
  private dropGold(a: Actor, x: number, y: number, z: number, relocate = true): boolean {
    const lv = this.lv;
    const free = (c: Vec3) => lv.inside(c.x, c.y, c.z) && !lv.hasGold(c.x, c.y, c.z) && isPassable(lv.get(c.x, c.y, c.z));
    const here = { x, y, z };
    if (!free(here)) return false;
    const home = a.goldFrom ?? a.spawn;
    const spot = !relocate || this.runnerCanReach(here) || !free(home) ? here : home;
    lv.setGold(spot.x, spot.y, spot.z, true);
    if (spot !== home) this.goldHome.set(lv.idx(spot.x, spot.y, spot.z), home);
    a.carrying = false;
    a.goldFrom = null;
    this.emit('wardenDrop', spot.x, spot.y, spot.z);
    return true;
  }

  /** Can the runner get to this cell from where it is now and live (digging allowed)? Dug holes count as
   *  the brick they'll become: they refill, so they don't cut the runner off from anything. */
  private runnerCanReach(c: Vec3): boolean {
    const p = this.player;
    let lv = this.lv;
    if (lv.tiles.includes(T.HOLE)) {
      lv = lv.clone();
      for (let i = 0; i < lv.tiles.length; i++) if (lv.tiles[i] === T.HOLE) lv.tiles[i] = T.BRICK;
    }
    return reach(buildGraph(lv), lv.idx(p.x, p.y, p.z))[lv.idx(c.x, c.y, c.z)] === 1;
  }

  private touchCrumble(a: Actor) {
    if (a.kind !== 'player') return; // cracked floors only give way under the runner's weight
    const { x, y, z } = a;
    if (y + 1 >= this.h) return;
    const b = this.lv.idx(x, y + 1, z);
    if (this.lv.tiles[b] === T.CRUMBLE && this.crumble[b] <= 0) this.crumble[b] = 0.55;
  }

  private kill(a: Actor, cause: string) {
    if (!a.alive) return;
    a.alive = false;
    a.deadTime = 0;
    a.moving = false;
    const p = { x: a.x, y: a.y, z: a.z };
    if (a.kind === 'player') {
      this.status = 'dying';
      this.emit('die', p.x, p.y, p.z, cause);
    } else {
      if (a.carrying) {
        a.carrying = false;
        // gold carried by a warden that dies reappears just above where it died if the runner can get
        // there and live; otherwise (over lava, in open air, sealed in) it goes back to where it was laid
        if (!this.dropGold(a, p.x, p.y - 1, p.z)) {
          const home = a.goldFrom ?? a.spawn;
          if (!this.dropGold(a, home.x, home.y, home.z)) this.lv.setGold(home.x, home.y, home.z, true);
        }
        a.carrying = false;
        a.goldFrom = null;
      }
      a.trapped = 0;
      a.escape = null;
      this.score += 75;
      this.emit('wardenDie', p.x, p.y, p.z, cause);
    }
  }

  // ---- player ----
  private updatePlayer(dt: number, input: PlayerInput) {
    const a = this.player;
    if (!a.alive) return;
    if (input.bombSelect && this.inventory[input.bombSelect] > 0) this.activeBomb = input.bombSelect;
    if (a.frozen > 0) {
      a.frozen -= dt;
      return;
    }
    if (this.powerT > 0) {
      // brickskin: any run key turns you back
      if (this.power === POWER.BRICKSKIN && input.dirs.length) this.powerT = 0.0001;
      this.powerT -= dt;
      if (this.powerT <= 0) this.endPower();
      else if (this.power === POWER.BRICKSKIN) return; // a brick doesn't run
    }
    if (input.bombNext) this.cycleBomb();
    if (this.wardT > 0) this.wardT -= dt;
    a.anim += dt;
    if (a.busy > 0) {
      a.busy -= dt;
      return;
    }

    // breath
    if (this.lv.get(a.x, a.y, a.z) === T.WATER) a.breath -= dt;
    else a.breath = Math.min(this.breathMax, a.breath + dt * 2.5);
    if (a.breath <= 0) return this.kill(a, 'drowned');

    // digging mid-stride snaps back to the cell you're mostly still in, like the original;
    // so does letting go of the direction before you're halfway across
    const lateral = a.moving && a.fy === a.y && (a.moveKind === 'walk' || a.moveKind === 'bar');
    const stillWanted = () =>
      input.dirs.some((k) => {
        const [kx, kz] = KEY_DIR[k];
        return kx === a.x - a.fx && kz === a.z - a.fz && (kx !== 0 || kz !== 0);
      });
    const letGo = !!input.snapStop && !stillWanted();
    if ((input.digLeft || input.digRight || letGo) && lateral && a.t < (letGo ? 0.4 : 0.5)) {
      [a.x, a.fx] = [a.fx, a.x];
      [a.z, a.fz] = [a.fz, a.z];
      a.t = 1 - a.t;
    }
    this.stepActor(a, dt, () => this.decidePlayer(a, input));
    // holding a direction braces you against side winds
    const bracing = input.dirs.length > 0 && this.wind(a.x, a.y, a.z) !== 2;
    if (!a.moving && a.alive && !bracing) this.applyWindIdle(a, dt);
    if (!a.moving) this.touchCrumble(a);
    if (a.alive && this.isDeadly(a.x, a.y, a.z) && (!a.moving || a.t > 0.4)) {
      // a Heat ward takes the touch, and shields you a moment while you get clear
      if (this.wardT > 0) return;
      if (this.fireWards > 0) {
        this.fireWards--;
        this.wardT = WARD_TIME;
        this.emit('ward', a.x, a.y, a.z);
        // stepping sideways into fire, it throws you back the way you came
        if (a.moving && a.fy === a.y && !this.isDeadly(a.fx, a.fy, a.fz)) {
          [a.x, a.fx] = [a.fx, a.x];
          [a.z, a.fz] = [a.fz, a.z];
          a.t = 1 - a.t;
        }
        return;
      }
      this.kill(a, this.deathCause(a));
    }
  }

  private deathCause(a: Actor): string {
    const t = this.lv.get(a.x, a.y, a.z);
    if (t === T.LAVA) return 'lava';
    return 'fire';
  }

  private keyToMove(a: Actor, s: number, k: Key): [number, number, number] | null {
    const tryUp = (): [number, number, number] | null => (legalMove(this, s, a.x, a.y, a.z, 0, -1, 0) ? [0, -1, 0] : null);
    const tryDown = (): [number, number, number] | null => (legalMove(this, s, a.x, a.y, a.z, 0, 1, 0) ? [0, 1, 0] : null);
    if (k === 'rise') return tryUp();
    if (k === 'drop') return tryDown();
    if (this.mode === 'side') {
      if (k === 'left') return [-1, 0, 0];
      if (k === 'right') return [1, 0, 0];
      return k === 'up' ? tryUp() : tryDown();
    }
    // iso: arrows walk the four directions; on a ladder, pushing toward the wall it leans on
    // climbs up (and onto the ledge at the top), pushing away climbs down
    const [kx, kz] = KEY_DIR[k];
    const wall = ladderWall(this, a.x, a.y, a.z);
    if (wall) {
      if (kx === wall[0] && kz === wall[1]) return tryUp() ?? [kx, 0, kz];
      if (kx === -wall[0] && kz === -wall[1]) {
        const floor = legalMove(this, s, a.x, a.y, a.z, kx, 0, kz) && support(this, a.x + kx, a.y, a.z + kz) !== S.FALL;
        return floor ? [kx, 0, kz] : tryDown() ?? [kx, 0, kz];
      }
    }
    return [kx, 0, kz];
  }

  ladderWall(x: number, y: number, z: number) {
    return ladderWall(this, x, y, z);
  }

  /** Test/AI helper: the move a key would actually start right now (null if it would be blocked). */
  previewLegal(k: Key): [number, number, number] | null {
    const a = this.player;
    const s = support(this, a.x, a.y, a.z);
    const mv = this.keyToMove(a, s, k);
    if (!mv || !legalMove(this, s, a.x, a.y, a.z, ...mv) || this.blockedByTrappedWarden(a.x + mv[0], a.y + mv[1], a.z + mv[2])) return null;
    return mv;
  }

  /** Test/AI helper: the move a key would make right now. */
  previewKey(k: Key): [number, number, number] | null {
    const a = this.player;
    return this.keyToMove(a, support(this, a.x, a.y, a.z), k);
  }

  private decidePlayer(a: Actor, input: PlayerInput) {
    if (!a.alive || a.busy > 0) return;
    const s = support(this, a.x, a.y, a.z);
    a.state = s;
    if (s === S.FALL) {
      if (voidBelow(this, a.y)) return this.kill(a, 'fell');
      this.startMove(a, 0, 1, 0, DUR.fall, 'fall');
      return;
    }
    if (input.turn) {
      const [dx, dz] = KEY_DIR[input.turn];
      if ((dx || dz) && (this.mode === 'iso' || dz === 0)) {
        a.fdx = dx;
        a.fdz = dz;
      }
    }
    if (input.use && this.useFacing(a)) return;
    if (input.use && this.usePower(a)) return;
    if (input.pickup && this.swapPower(a)) return;
    if (input.bomb && this.dropBomb(a)) return;
    // digging
    if (input.digLeft || input.digRight) {
      let dx = 0, dz = 0;
      if (this.mode === 'side') dx = input.digLeft ? -1 : 1;
      else { dx = a.fdx; dz = a.fdz; }
      if (this.mode === 'side') a.fdx = dx;
      if (this.tryDig(a, s, dx, dz)) return;
      if (this.time - this.noDigT > 0.35) {
        this.noDigT = this.time;
        this.emit('noDig', a.x + dx, a.y + 1, a.z + dz);
      }
    }
    const candidates: ([number, number, number] | null)[] = input.raw ? [input.raw] : input.dirs.map((k) => this.keyToMove(a, s, k));
    for (const mv of candidates) {
      if (!mv) continue;
      const [dx, dy, dz] = mv;
      if (legalMove(this, s, a.x, a.y, a.z, dx, dy, dz) && !this.blockedByTrappedWarden(a.x + dx, a.y + dy, a.z + dz)) {
        const [dur, kind] = this.moveDuration(a, s, dx, dy, dz);
        this.startMove(a, dx, dy, dz, dur, kind);
        a.windT = 0;
        return;
      }
      // blocked: at least turn to face that way
      if (dy === 0) {
        a.fdx = dx;
        a.fdz = dz;
      }
    }
  }

  private blockedByTrappedWarden(x: number, y: number, z: number) {
    for (const m of this.wardens) if (m.alive && m.trapped > 0 && m.x === x && m.y === y && m.z === z) return true;
    return false;
  }

  canDigAt(a: Actor, dx: number, dz: number): boolean {
    return this.canDigFrom(a.x, a.y, a.z, dx, dz);
  }

  /** Could a runner standing at (x,y,z) blast the brick diagonally below in direction (dx,dz)? */
  canDigFrom(x: number, y: number, z: number, dx: number, dz: number): boolean {
    const ax = x + dx, ay = y, az = z + dz;
    const lv = this.lv;
    if (!lv.inside(ax, ay + 1, az)) return false;
    if (lv.get(ax, ay + 1, az) !== T.BRICK) return false;
    // the space above has to be open: empty, or a hole you've just dug (that's how you dig down two layers)
    const above = this.tile(ax, ay, az);
    if (above !== T.EMPTY && above !== T.HOLE) return false;
    if (this.occupiedByWarden(ax, ay, az)) return false;
    return true;
  }

  private tryDig(a: Actor, s: number, dx: number, dz: number): boolean {
    if (s !== S.STAND && s !== S.LADDER) return false;
    if (!this.canDigAt(a, dx, dz)) return false;
    const tx = a.x + dx, ty = a.y + 1, tz = a.z + dz;
    const i = this.lv.idx(tx, ty, tz);
    this.lv.tiles[i] = T.HOLE;
    this.holes[i] = HOLE_TIME;
    this.tilesChanged();
    a.busy = 0.22 * (a.kind === 'player' ? this.perks.digBusy ?? 1 : 1);
    a.fdx = dx;
    a.fdz = dz;
    this.events.push({ type: 'dig', x: tx, y: ty, z: tz, from: { x: a.x, y: a.y, z: a.z } });
    return true;
  }

  private applyWindIdle(a: Actor, dt: number) {
    const wd = this.wind(a.x, a.y, a.z);
    const st = support(this, a.x, a.y, a.z);
    // you hang on to ladders and ropes in a side wind
    if (wd < 0 || (wd !== 2 && (st === S.LADDER || st === S.BAR))) {
      a.windT = 0;
      return;
    }
    a.windT += dt;
    // a Wind cloak: side gusts push the runner less often
    const gust = a.kind === 'player' && wd !== 2 ? this.perks.gust ?? 1 : 1;
    if (a.windT < DUR.wind / gust) return;
    a.windT = 0;
    const [dx, dy, dz] = DIR_VEC[wd];
    const nx = a.x + dx, ny = a.y + dy, nz = a.z + dz;
    if (!this.lv.inside(nx, ny, nz) || !isPassable(this.lv.get(nx, ny, nz))) return;
    if (a.kind === 'warden' && this.occupiedByWarden(nx, ny, nz, a)) return;
    this.startMove(a, dx, dy, dz, DUR.wind, 'wind');
  }

  // ---- wardens ----
  private wardenWorld: World = {
    mode: 'side', w: 0, h: 0, d: 0,
    tile: (x, y, z) => {
      const t = this.lv.get(x, y, z);
      if (t === T.HOLE) return T.BRICK; // wardens don't see holes coming
      if (t === T.WATER) return T.STONE; // and won't dive
      return t;
    },
    wind: (x, y, z) => this.wind(x, y, z),
    standOn: (x, y, z) => this.standOn(x, y, z),
  };

  private updateWarden(dt: number, m: Actor) {
    m.anim += dt;
    if (!m.alive) {
      m.deadTime += dt;
      if (m.deadTime > 2.2) this.respawnWarden(m);
      return;
    }
    if (m.trapped > 0) {
      m.trapped -= dt;
      if (m.trapped <= 0) this.tryEscape(m);
      return;
    }
    if (m.frozen > 0) {
      m.frozen -= dt;
      return;
    }
    if (m.carrying) {
      m.carryT += dt;
      // wardens don't hold gold forever, even when they're stuck in place
      if (m.carryT > 10 && !m.moving && support(this, m.x, m.y, m.z) === S.STAND && this.lv.get(m.x, m.y, m.z) === T.EMPTY && !this.lv.hasGold(m.x, m.y, m.z))
        this.dropGold(m, m.x, m.y, m.z);
    }
    if (m.wait > 0 && !m.moving && support(this, m.x, m.y, m.z) !== S.FALL) {
      // waiting never suspends gravity
      m.wait -= dt;
      if (m.wait > 0) return;
    }
    this.stepActor(m, dt, () => this.decideWarden(m));
    if (!m.alive) return;
    if (!m.moving) {
      this.applyWindIdle(m, dt);
      this.touchCrumble(m);
    }
    if (this.isDeadly(m.x, m.y, m.z) && (!m.moving || m.t > 0.4)) this.kill(m, 'fire');
    const t = this.lv.get(m.x, m.y, m.z);
    if (t === T.WATER && !m.moving) m.breath -= dt;
    else m.breath = BREATH_MAX;
    if (m.breath <= 0) this.kill(m, 'drowned');
  }

  private tryEscape(m: Actor) {
    const lv = this.lv;
    const i = lv.idx(m.x, m.y, m.z);
    if (lv.tiles[i] !== T.HOLE) {
      m.trapped = 0;
      return;
    }
    const ax = m.x, ay = m.y - 1, az = m.z;
    // standing on the force field over the hole keeps the warden in, until the brick refills on it
    const p = this.player;
    const onField = p.alive && ((p.x === ax && p.y === ay && p.z === az) || (p.moving && p.fx === ax && p.fy === ay && p.fz === az));
    if (onField || !isPassable(lv.get(ax, ay, az)) || this.occupiedByWarden(ax, ay, az, m)) {
      m.trapped = 0.3;
      return;
    }
    // climb out toward the player if possible
    const dirs = [...(this.mode === 'iso' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]])].sort(
      (u, v) => Math.abs(ax + u[0] - p.x) + Math.abs(az + u[1] - p.z) - (Math.abs(ax + v[0] - p.x) + Math.abs(az + v[1] - p.z)),
    );
    for (const [dx, dz] of dirs) {
      const ex = ax + dx, ez = az + dz;
      if (!lv.inside(ex, ay, ez)) continue;
      if (!isPassable(lv.get(ex, ay, ez)) || this.occupiedByWarden(ex, ay, ez, m)) continue;
      m.escape = { x: ex, y: ay, z: ez };
      this.startMove(m, 0, -1, 0, DUR.escape * this.wardenSlow, 'escape');
      return;
    }
    m.trapped = 0.4;
  }

  private respawnWarden(m: Actor) {
    const lv = this.lv;
    const candidates: Vec3[] = [m.spawn];
    const home = lv.get(m.spawn.x, m.spawn.y, m.spawn.z);
    // a warden comes back where it started, waiting while that spot is busy; only if the spot itself is
    // gone (filled in, burning) does it come back somewhere else
    if (!isPassable(home) || this.isDeadly(m.spawn.x, m.spawn.y, m.spawn.z)) {
      for (let y = 0; y < this.h; y++)
        for (let z = 0; z < this.d; z++)
          for (let x = 0; x < this.w; x++) {
            if (lv.get(x, y, z) !== T.EMPTY) continue;
            if (support(this, x, y, z) !== S.STAND) continue;
            candidates.push({ x, y, z });
          }
    }
    const p = this.player;
    for (const c of candidates) {
      if (!isPassable(lv.get(c.x, c.y, c.z)) || this.isDeadly(c.x, c.y, c.z)) continue;
      if (this.occupiedByWarden(c.x, c.y, c.z, m)) continue;
      if (Math.abs(c.x - p.x) + Math.abs(c.y - p.y) + Math.abs(c.z - p.z) < 4) continue;
      m.x = m.fx = c.x; m.y = m.fy = c.y; m.z = m.fz = c.z;
      m.alive = true;
      m.moving = false;
      m.trapped = 0;
      m.deadTime = 0;
      m.breath = BREATH_MAX;
      m.wait = 0.5;
      this.emit('respawn', c.x, c.y, c.z);
      return;
    }
    m.deadTime = 1.5; // try again shortly
  }

  private decideWarden(m: Actor) {
    if (m.trapped > 0) return;
    const s = support(this, m.x, m.y, m.z);
    m.state = s;
    if (s === S.FALL) {
      if (voidBelow(this, m.y)) return this.kill(m, 'fell');
      if (this.occupiedByWarden(m.x, m.y + 1, m.z, m)) return;
      this.startMove(m, 0, 1, 0, DUR.fall * 1.2, 'fall');
      return;
    }
    if (this.status !== 'playing') return;
    let step: [number, number, number] | null;
    if (this.playerUnseen()) {
      // nobody can see you in an alcove (or invisible, a brick or masked): hunters wander off along their path
      m.chasing = false;
      step = this.wardenPatrolStep(m);
    } else if (m.wardenKind === 'patrol') step = this.wardenPatrolStep(m);
    else if (m.wardenKind === 'wanderer') {
      // wild warden: walks its track until it spots you nearby, then chases until you get well away
      const p = this.player;
      const d = Math.abs(p.x - m.x) + Math.abs(p.z - m.z) + Math.abs(p.y - m.y) * 2;
      if (d <= 5) m.chasing = true;
      else if (d > 9) m.chasing = false;
      step = !m.chasing ? this.wardenPatrolStep(m) : this.rng.chance(this.wardenSmart) ? this.wardenNextStep(m) : this.wardenGreedyStep(m) ?? this.wardenNextStep(m);
    }
    else step = this.rng.chance(this.wardenSmart) ? this.wardenNextStep(m) : this.wardenGreedyStep(m) ?? this.wardenNextStep(m);
    if (!step) {
      m.wait = 0.3;
      return;
    }
    const [dx, dy, dz] = step;
    if (this.occupiedByWarden(m.x + dx, m.y + dy, m.z + dz, m) || this.blockedByTrappedWarden(m.x + dx, m.y + dy, m.z + dz)) {
      // wardens walking a track turn back when they bump into another warden, instead of both waiting forever
      const walking = m.wardenKind === 'patrol' || (m.wardenKind === 'wanderer' && !m.chasing) || this.playerUnseen();
      if (walking && dy === 0) {
        m.fdx = -dx;
        m.fdz = -dz;
      }
      m.wait = walking ? 0.1 : 0.25;
      return;
    }
    const [dur, kind] = this.moveDuration(m, s, dx, dy, dz);
    this.startMove(m, dx, dy, dz, dur, kind);
  }

  /** Blue warden: blind; walks its path back and forth, turning at walls and ledges (but not at holes it can't see). */
  private wardenPatrolStep(m: Actor): [number, number, number] | null {
    return this.patrolMove(m.x, m.y, m.z, m.fdx, m.fdz, m);
  }

  /** Where a track-walking warden at (x,y,z) facing (fdx,fdz) goes next; `self` makes other wardens count as walls. */
  patrolMove(x: number, y: number, z: number, fdx: number, fdz: number, self?: Actor): [number, number, number] | null {
    const mw = this.wardenWorld;
    mw.mode = this.mode; mw.w = this.w; mw.h = this.h; mw.d = this.d;
    const s = support(mw, x, y, z);
    const free = (nx: number, ny: number, nz: number) => !self || !this.occupiedByWarden(nx, ny, nz, self);
    const ok = (dx: number, dz: number) =>
      (dx || dz) && legalMove(mw, s, x, y, z, dx, 0, dz) && support(mw, x + dx, y, z + dz) !== S.FALL && !this.isDeadly(x + dx, y, z + dz) && free(x + dx, y, z + dz);
    if (ok(fdx, fdz)) return [fdx, 0, fdz];
    if (ok(-fdx, -fdz)) return [-fdx, 0, -fdz];
    // dead end both ways: try the other axis, then a ladder
    for (const [dx, dz] of lateralDirs(this.mode)) if (ok(dx, dz)) return [dx, 0, dz];
    for (const dy of [-1, 1]) if (legalMove(mw, s, x, y, z, 0, dy, 0) && !this.isDeadly(x, y + dy, z) && free(x, y + dy, z)) return [0, dy, 0];
    return null;
  }

  /** Walk a patrol route ahead of time (ignoring other wardens) to show it on the floor. */
  private traceTrack(m: Actor): number[] {
    const cells = new Set<number>();
    let { x, y, z, fdx, fdz } = m;
    for (let i = 0; i < 80; i++) {
      cells.add(this.lv.idx(x, y, z));
      const mv = this.patrolMove(x, y, z, fdx, fdz);
      if (!mv) break;
      x += mv[0]; y += mv[1]; z += mv[2];
      if (mv[0] || mv[2]) { fdx = mv[0]; fdz = mv[2]; }
      // fall where gravity would take a walker
      while (y + 1 < this.h && support(this.wardenWorld, x, y, z) === S.FALL) y++;
    }
    return [...cells];
  }

  /** Classic-style warden: take whichever single move gets closest to the runner (can be outwitted). */
  private wardenGreedyStep(m: Actor): [number, number, number] | null {
    const mw = this.wardenWorld;
    mw.mode = this.mode; mw.w = this.w; mw.h = this.h; mw.d = this.d;
    const p = this.player;
    const score = (x: number, y: number, z: number) => Math.abs(x - p.x) + Math.abs(z - p.z) + Math.abs(y - p.y) * 2;
    let best: [number, number, number] | null = null;
    let bestScore = score(m.x, m.y, m.z);
    forEachMove(mw, m.x, m.y, m.z, (x, y, z) => this.isDeadly(x, y, z), (x, y, z) => {
      const sc = score(x, y, z) - (x - m.x === m.fdx && z - m.z === m.fdz ? 0.1 : 0);
      if (sc < bestScore) {
        bestScore = sc;
        best = [x - m.x, y - m.y, z - m.z];
      }
    });
    return best;
  }

  /** Breadth-first search toward the player; if unreachable, head for the closest reachable cell. */
  private wardenNextStep(m: Actor): [number, number, number] | null {
    const { w, h, d } = this;
    const mw = this.wardenWorld;
    mw.mode = this.mode; mw.w = w; mw.h = h; mw.d = d;
    const n = w * h * d;
    const parent = new Int32Array(n).fill(-1);
    const start = this.lv.idx(m.x, m.y, m.z);
    const p = this.player;
    const goal = this.lv.idx(p.x, p.y, p.z);
    parent[start] = start;
    const queue = [start];
    let best = start;
    let bestH = Infinity;
    const heur = (i: number) => {
      const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / (w * h));
      return Math.abs(x - p.x) + Math.abs(z - p.z) + Math.abs(y - p.y) * 1.5;
    };
    const blocked = (x: number, y: number, z: number) => this.isDeadly(x, y, z);
    for (let qi = 0; qi < queue.length; qi++) {
      const c = queue[qi];
      if (c === goal) {
        best = c;
        break;
      }
      const hc = heur(c);
      if (hc < bestH) {
        bestH = hc;
        best = c;
      }
      const x = c % w, y = Math.floor(c / w) % h, z = Math.floor(c / (w * h));
      forEachMove(mw, x, y, z, blocked, (nx, ny, nz) => {
        const j = (nz * h + ny) * w + nx;
        if (parent[j] !== -1) return;
        parent[j] = c;
        queue.push(j);
      });
    }
    if (best === start) return null;
    let c = best;
    while (parent[c] !== start) c = parent[c];
    const x = c % w, y = Math.floor(c / w) % h, z = Math.floor(c / (w * h));
    return [x - m.x, y - m.y, z - m.z];
  }

  // ---- devices: bombs, triggers, phase blocks, alcoves ----

  /** Can wardens see the runner? Not in an alcove, or while invisible, a brick or masked. */
  playerUnseen(): boolean {
    return this.playerHidden() || (this.powerT > 0 && (this.power === POWER.GHOSTLIGHT || this.power === POWER.BRICKSKIN || this.power === POWER.MASK));
  }

  /** Boulder: wardens that touch you are destroyed, and blasts can't hurt you. */
  invulnerable(): boolean {
    return this.powerT > 0 && this.power === POWER.BOULDER;
  }

  /** Fire the held power-up. */
  private usePower(a: Actor): boolean {
    const p = this.power;
    if (!p || this.powerT > 0) return false;
    const { x, y, z } = a;
    switch (p) {
      case POWER.GHOSTLIGHT:
      case POWER.BRICKSKIN:
      case POWER.BOULDER:
      case POWER.MASK:
        this.powerT = POWER_TIME;
        break;
      case POWER.TREAD_MINE:
        if (this.mines.some((m) => m.x === x && m.y === y && m.z === z)) return false;
        this.mines.push({ x, y, z, armed: false }); // arms once you step off it
        if (--this.minesLeft <= 0) this.power = 0;
        break;
      case POWER.PLUNGER:
        // the plunger: every bomb you armed goes off at once
        for (const b of this.bombs) if (b.armed && b.channel < 0) {
          b.armed = false;
          b.fuse = 0.05;
        }
        this.power = 0;
        break;
      case POWER.FOOLS_GOLD:
        if (this.decoys.some((d) => d.x === x && d.y === y && d.z === z)) return false;
        this.decoys.push({ x: x + a.fdx, y, z: z + a.fdz });
        this.power = 0;
        break;
      default:
        return false;
    }
    a.busy = 0.15;
    this.emit('powerOn', x, y, z, String(p));
    return true;
  }

  private endPower() {
    const p = this.player;
    this.powerT = 0;
    this.power = 0;
    this.emit('powerEnd', p.x, p.y, p.z);
  }

  /** G: drop the held power-up here, or swap it for the one you're standing on. */
  private swapPower(a: Actor): boolean {
    if (this.powerT > 0) return false;
    const i = this.lv.idx(a.x, a.y, a.z);
    const here = this.lv.items[i];
    if (!this.power && !isPower(here)) return false;
    if (here && !isPower(here)) return false;
    const held = this.power;
    // take what's here (if anything), then leave what we were holding in its place
    this.power = isPower(here) ? here : 0;
    this.powerT = 0;
    this.minesLeft = this.power === POWER.TREAD_MINE ? 3 : 0;
    this.lv.items[i] = held;
    if (isPower(here)) this.emit('pickup', a.x, a.y, a.z);
    a.busy = 0.15;
    return true;
  }

  /** Tread mines and fool's gold go off when someone arrives on them. */
  private touchTraps(a: Actor) {
    const mine = this.mines.find((m) => m.armed && m.x === a.x && m.y === a.y && m.z === a.z);
    if (mine) {
      this.mines.splice(this.mines.indexOf(mine), 1);
      this.emit('mine', a.x, a.y, a.z);
      this.kill(a, 'mine');
      return;
    }
    const decoy = this.decoys.find((d) => d.x === a.x && d.y === a.y && d.z === a.z);
    if (decoy) {
      this.decoys.splice(this.decoys.indexOf(decoy), 1);
      a.frozen = FREEZE_TIME;
      a.moving = false;
      this.emit('freeze', a.x, a.y, a.z);
    }
  }

  /** Is the runner tucked into an alcove (wardens can't see them)? */
  playerHidden(): boolean {
    const p = this.player;
    return p.alive && !p.moving && this.lv.get(p.x, p.y, p.z) === T.HIDE;
  }

  private pickup(i: number) {
    const code = this.lv.items[i];
    if (isPower(code) && code !== POWER.LIFE && this.power) return; // hands full: G swaps
    this.lv.items[i] = 0;
    if (code === POWER.LIFE) {
      this.extraLives++;
      const w = this.w, h = this.h;
      this.emit('extraLife', i % w, Math.floor(i / w) % h, Math.floor(i / (w * h)));
      return;
    }
    if (isPower(code)) {
      this.power = code;
      this.powerT = 0;
      this.minesLeft = code === POWER.TREAD_MINE ? 3 : 0;
    } else if (code === ITEM.POWDER_KEG) this.kegs++;
    else {
      const type = code & 7;
      const had = this.inventory[this.activeBomb] > 0;
      this.inventory[type] += code & ITEM.PACK ? 5 : 1;
      if (!had) this.activeBomb = type;
    }
    const w = this.w, h = this.h;
    this.emit('pickup', i % w, Math.floor(i / w) % h, Math.floor(i / (w * h)));
  }

  private cycleBomb() {
    for (let k = 1; k <= 6; k++) {
      const t = ((this.activeBomb - 1 + k) % 6) + 1;
      if (this.inventory[t] > 0) {
        this.activeBomb = t;
        return;
      }
    }
  }

  bombCount(): number {
    return this.inventory.reduce((s, n) => s + n, 0);
  }

  /** Drop the selected bomb in the cell you're facing; it falls if there's nothing under it (over a ledge). */
  private dropBomb(a: Actor): boolean {
    if (this.inventory[this.activeBomb] <= 0) this.cycleBomb();
    if (this.inventory[this.activeBomb] <= 0) return false;
    // with a plunger, bombs are set at your feet and wait for the plunger (so they can go right up against a wall)
    const detonate = this.power === POWER.PLUNGER;
    const x = detonate ? a.x : a.x + a.fdx, y = a.y, z = detonate ? a.z : a.z + a.fdz;
    if (!this.lv.inside(x, y, z) || !isPassable(this.lv.get(x, y, z)) || this.bombAt(x, y, z)) {
      this.emit('noDig', x, y, z);
      return false;
    }
    this.inventory[this.activeBomb]--;
    if (detonate) this.bombs.push({ x, y, z, type: this.activeBomb, fuse: Infinity, fallT: 0, armed: true, channel: -1 });
    else this.bombs.push({ x, y, z, type: this.activeBomb, fuse: BOMB_FUSE, fallT: 0, armed: false, channel: 0 });
    a.busy = 0.15;
    this.emit('bombDrop', x, y, z);
    if (this.inventory[this.activeBomb] <= 0) this.cycleBomb();
    return true;
  }

  bombAt(x: number, y: number, z: number): Bomb | undefined {
    return this.bombs.find((b) => b.x === x && b.y === y && b.z === z);
  }

  /** Pull a lever or flip a switch you're facing. */
  private useFacing(a: Actor): boolean {
    const x = a.x + a.fdx, y = a.y, z = a.z + a.fdz;
    const t = this.lv.get(x, y, z);
    if (t !== T.LEVER && t !== T.SWITCH) return false;
    this.activate(this.lv.idx(x, y, z), a);
    a.busy = 0.2;
    return true;
  }

  /** Floor triggers fire when someone arrives standing on them (wardens can set off plates, not trip wires). */
  private steppedOn(a: Actor) {
    if (a.y + 1 >= this.h) return;
    const i = this.lv.idx(a.x, a.y + 1, a.z);
    const t = this.lv.tiles[i];
    if (t === T.PLATE || t === T.SECRET || (t === T.TRIPWIRE && a.kind === 'player')) this.activate(i, a);
  }

  private activate(i: number, by: Actor) {
    const t = this.lv.tiles[i];
    const ch = channelOf(this.lv.meta[i]);
    const w = this.w, h = this.h;
    const [x, y, z] = [i % w, Math.floor(i / w) % h, Math.floor(i / (w * h))];
    switch (t) {
      case T.LEVER:
        // a lever's effect runs on a timer and can't be interrupted
        if ([...this.levers.keys()].some((j) => channelOf(this.lv.meta[j]) === ch)) return;
        this.levers.set(i, LEVER_TIME);
        this.channels[ch] = !this.channels[ch];
        break;
      case T.SWITCH:
        this.channels[ch] = !this.channels[ch];
        break;
      case T.PLATE:
      case T.SECRET:
        if (this.usedTriggers.has(i)) return;
        this.usedTriggers.add(i);
        this.channels[ch] = !this.channels[ch];
        break;
      case T.TRIPWIRE:
        if (this.usedTriggers.has(i)) return;
        this.usedTriggers.add(i);
        for (const b of this.bombs) if (b.armed && b.channel === ch) {
          b.armed = false;
          b.fuse = 0.05;
        }
        this.emit('trigger', x, y, z, by.kind);
        return;
      default:
        return;
    }
    this.emit('trigger', x, y, z, by.kind);
    this.applyPhase(ch);
  }

  isTriggerUsed(i: number) {
    return this.usedTriggers.has(i);
  }

  anyLeverActive() {
    return this.levers.size > 0;
  }

  leverTime(i: number) {
    return this.levers.get(i) ?? 0;
  }

  /** Phase blocks on a channel appear or vanish to match it; anyone inside a block that phases in is crushed. */
  private applyPhase(ch: number) {
    const lv = this.lv;
    for (const i of this.phaseCells) {
      if (channelOf(lv.meta[i]) !== ch) continue;
      const startSolid = (lv.meta[i] & 4) !== 0;
      const solid = startSolid !== this.channels[ch];
      const want = solid ? T.PHASE_ON : T.PHASE_OFF;
      if (lv.tiles[i] === want) continue;
      lv.tiles[i] = want;
      const w = this.w, h = this.h;
      const [x, y, z] = [i % w, Math.floor(i / w) % h, Math.floor(i / (w * h))];
      this.emit('phase', x, y, z);
      if (solid) {
        for (const a of [this.player, ...this.wardens]) if (a.alive && a.x === x && a.y === y && a.z === z) this.kill(a, 'crushed');
        const b = this.bombAt(x, y, z);
        if (b) this.bombs.splice(this.bombs.indexOf(b), 1);
      }
    }
    this.tilesChanged();
  }

  private updateDevices(dt: number) {
    // levers spring back when their time runs out
    for (const [i, left] of this.levers) {
      const rest = left - dt;
      if (rest > 0) {
        this.levers.set(i, rest);
        continue;
      }
      this.levers.delete(i);
      const ch = channelOf(this.lv.meta[i]);
      this.channels[ch] = !this.channels[ch];
      const w = this.w, h = this.h;
      this.emit('leverReset', i % w, Math.floor(i / w) % h, Math.floor(i / (w * h)));
      this.applyPhase(ch);
    }
    // bombs: fall, tick down, go off
    for (const b of [...this.bombs]) {
      if (!this.bombs.includes(b)) continue;
      if (!b.armed) b.fuse -= dt;
      const below = this.lv.get(b.x, b.y + 1, b.z);
      const resting = isSolid(below) || below === T.LADDER || (b.y + 1 >= this.h && this.mode === 'side') || !!this.bombAt(b.x, b.y + 1, b.z);
      if (!resting && !b.armed) {
        b.fallT += dt;
        if (b.fallT >= 0.08) {
          b.fallT = 0;
          b.y++;
          if (b.y >= this.h) {
            this.bombs.splice(this.bombs.indexOf(b), 1); // fell out of the world
            continue;
          }
        }
      }
      if (b.fuse <= 0) this.explode(b);
    }
  }

  /** Cells a bomb's blast reaches. Line blasts run through bricks but stop at anything undiggable. */
  blastCells(b: { x: number; y: number; z: number; type: number }): number[] {
    const lv = this.lv;
    const cells = new Set<number>();
    const add = (x: number, y: number, z: number) => cells.add(lv.idx(x, y, z));
    add(b.x, b.y, b.z);
    const stops = (t: number) => isSolid(t) && t !== T.BRICK && t !== T.TRAP && t !== T.CRUMBLE;
    if (b.type === BOMB.BURST) {
      for (let dz = -1; dz <= 1; dz++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const x = b.x + dx, y = b.y + dy, z = b.z + dz;
            if (lv.inside(x, y, z) && !stops(lv.get(x, y, z)) && lv.get(x, y, z) !== T.LADDER) add(x, y, z);
          }
      return [...cells];
    }
    const axes: [number, number, number][] = [];
    if (b.type === BOMB.X || b.type === BOMB.CROSS || b.type === BOMB.STAR) axes.push([1, 0, 0]);
    if (b.type === BOMB.Y || b.type === BOMB.CROSS || b.type === BOMB.STAR) axes.push([0, 1, 0]);
    if (b.type === BOMB.Z || b.type === BOMB.STAR) axes.push([0, 0, 1]);
    const reach = Math.min(5, 2 + this.kegs);
    for (const [ax, ay, az] of axes)
      for (const sgn of [1, -1])
        for (let k = 1; k <= reach; k++) {
          const x = b.x + ax * k * sgn, y = b.y + ay * k * sgn, z = b.z + az * k * sgn;
          if (!lv.inside(x, y, z)) break;
          const t = lv.get(x, y, z);
          if (t === T.WOOD) this.ignite(lv.idx(x, y, z)); // crates catch fire rather than shatter
          if (stops(t) || t === T.LADDER) break;
          add(x, y, z);
        }
    return [...cells];
  }

  private explode(b: Bomb) {
    this.bombs.splice(this.bombs.indexOf(b), 1);
    const lv = this.lv;
    const cells = this.blastCells(b);
    const w = this.w, h = this.h;
    for (const i of cells) {
      const t = lv.tiles[i];
      const [x, y, z] = [i % w, Math.floor(i / w) % h, Math.floor(i / (w * h))];
      if (t === T.BRICK || t === T.TRAP) {
        // blasted bricks grow back, just like dug ones
        lv.tiles[i] = T.HOLE;
        this.holes[i] = HOLE_TIME;
      } else if (t === T.CRUMBLE) lv.tiles[i] = T.EMPTY;
      for (const a of [this.player, ...this.wardens]) {
        if (!a.alive) continue;
        const p = this.pos(a);
        if (a.kind === 'player' && this.invulnerable()) continue;
        if (Math.round(p.x) === x && Math.round(p.y) === y && Math.round(p.z) === z) this.kill(a, 'blast');
      }
      const other = this.bombAt(x, y, z);
      if (other) {
        other.armed = false;
        other.fuse = Math.min(other.fuse, 0.12); // chain reaction
      }
    }
    this.tilesChanged();
    this.events.push({ type: 'boom', x: b.x, y: b.y, z: b.z, cells, w: this.w, h: this.h });
  }

  private checkCollisions() {
    const p = this.player;
    if (!p.alive || this.status !== 'playing') return;
    if (this.playerHidden()) return; // tucked into the alcove: wardens walk right past
    // invisible, a brick or masked: wardens pass right through you
    if (this.powerT > 0 && (this.power === POWER.GHOSTLIGHT || this.power === POWER.BRICKSKIN || this.power === POWER.MASK)) return;
    const pp = this.pos(p);
    for (const m of this.wardens) {
      if (!m.alive || m.frozen > 0) continue; // frozen solid by fool's gold: harmless until it thaws
      const mp = this.pos(m);
      const dx = mp.x - pp.x, dy = mp.y - pp.y, dz = mp.z - pp.z;
      // wardens get you from the side or by dropping on you; standing on a warden's head is safe
      if (Math.hypot(dx, dz) < 0.7 && dy > -0.85 && dy < 0.5) {
        if (this.invulnerable()) {
          this.kill(m, 'ball'); // the boulder flattens wardens
          continue;
        }
        this.kill(p, 'warden');
        return;
      }
    }
  }

  /** Remaining hole time at a cell (0 if none). */
  holeAt(x: number, y: number, z: number): number {
    return this.lv.inside(x, y, z) ? this.holes[this.lv.idx(x, y, z)] : 0;
  }

  isSolidAt(x: number, y: number, z: number) {
    return isSolid(this.lv.get(x, y, z));
  }
}
