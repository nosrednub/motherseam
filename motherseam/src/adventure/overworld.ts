// The iso adventure's overworld: one big walkable iso map per realm, with vault doors, gates that keys
// and relics open, story triggers, a spawn point and links to the neighbouring realms. It uses the
// same movement rules as the vaults (it is a Level the sim runs), with no wardens and no gold.

import { Level, T, FAN_DIR, fanMeta, type Theme } from '../core/level';
import type { Relic } from '../levels/iso/vault';

export type { Relic };

export type Vec3 = { x: number; y: number; z: number };

/** The four relics, one from each realm's core (the names the designed vaults use). */
export const RELICS: Relic[] = ['pickaxe', 'diving helm', 'heat ward', 'wind cloak'];
export const RELIC_NAMES: Record<Relic, string> = { pickaxe: 'Pickaxe', 'diving helm': 'Diving helm', 'heat ward': 'Heat ward', 'wind cloak': 'Wind cloak' };

/** What opens a gate: its key (used up when it opens), or holding a relic. */
export type GateKind = 'key' | Relic;

/** One cell of a gate: the tile while it's shut, and once it's open. */
export interface GateCell {
  at: Vec3;
  closed: number;
  open: number;
  /** Tile meta once open (an updraft's lift). */
  openMeta?: number;
}

export interface Gate {
  id: string;
  kind: GateKind;
  /** For a key gate: the key that opens it (a key vault's reward, e.g. 'earth-1'). */
  key?: string;
  cells: GateCell[];
}

export interface Door {
  /** The vault behind it (see vaults.ts). */
  vault: string;
  /** The cell you stand in to enter. */
  at: Vec3;
}

export interface StoryTrigger {
  card: string;
  at: Vec3;
}

export interface RealmLink {
  /** The realm it leads to, and where you arrive there. */
  to: string;
  arrive: Vec3;
  at: Vec3;
}

export interface Overworld {
  realm: string;
  name: string;
  theme: Theme;
  /** The terrain, with every gate shut. */
  level: Level;
  spawn: Vec3;
  doors: Door[];
  gates: Gate[];
  stories: StoryTrigger[];
  links: RealmLink[];
}

/** What the player holds that bears on the map: the key gates opened so far, and relics. */
export interface GateState {
  opened: ReadonlySet<string> | readonly string[];
  relics: ReadonlySet<Relic> | readonly Relic[];
}

const has = <T,>(s: ReadonlySet<T> | readonly T[], v: T) => (Array.isArray(s) ? s.includes(v) : (s as ReadonlySet<T>).has(v));

/** Is this gate open for this player? Key gates stay open once opened; relic gates are open while you hold the relic. */
export function gateOpen(g: Gate, st: GateState): boolean {
  return g.kind === 'key' ? has(st.opened, g.id) : has(st.relics, g.kind);
}

/** The overworld as this player finds it: every gate they've opened (or hold the relic for) open. */
export function applyGates(ow: Overworld, st: GateState): Level {
  const lv = ow.level.clone();
  for (const g of ow.gates) {
    const open = gateOpen(g, st);
    for (const c of g.cells) lv.set(c.at.x, c.at.y, c.at.z, open ? c.open : c.closed, open ? c.openMeta ?? 0 : 0);
  }
  return lv;
}

const same = (a: Vec3, b: Vec3) => a.x === b.x && a.y === b.y && a.z === b.z;

export function doorAt(ow: Overworld, p: Vec3): Door | undefined {
  return ow.doors.find((d) => same(d.at, p));
}
export function storyAt(ow: Overworld, p: Vec3): StoryTrigger | undefined {
  return ow.stories.find((s) => same(s.at, p));
}
export function linkAt(ow: Overworld, p: Vec3): RealmLink | undefined {
  return ow.links.find((l) => same(l.at, p));
}

/** A shut gate next to (or in front of) where you stand, for opening with a key. */
export function gateNear(ow: Overworld, p: Vec3, st: GateState): Gate | undefined {
  return ow.gates.find((g) => !gateOpen(g, st) && g.cells.some((c) => c.at.y === p.y && Math.abs(c.at.x - p.x) + Math.abs(c.at.z - p.z) === 1));
}

// ---- building overworlds by hand ----------------------------------------------------------------

/**
 * Lays out an overworld on an iso grid. Walkways are stone, so nothing on the overworld can be dug;
 * `top` is the row of the walkway blocks, and you stand on row top - 1.
 */
export class OverworldBuilder {
  lv: Level;
  doors: Door[] = [];
  gates: Gate[] = [];
  stories: StoryTrigger[] = [];
  links: RealmLink[] = [];
  spawn: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    public realm: string,
    public name: string,
    public theme: Theme,
    w: number,
    h: number,
    d: number,
  ) {
    this.lv = new Level(w, h, d, 'iso', theme);
    this.lv.name = name;
  }

  /** A block of walkway, with a footing under it. */
  block(x: number, z: number, top: number, t: number = T.STONE) {
    const lv = this.lv;
    lv.set(x, top, z, t);
    if (top + 1 < lv.h && lv.get(x, top + 1, z) === T.EMPTY) lv.set(x, top + 1, z, T.STONE);
  }

  /** A straight walkway between two cells, inclusive. */
  walk(x0: number, z0: number, x1: number, z1: number, top: number) {
    const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0);
    for (let x = x0, z = z0; ; x += dx, z += dz) {
      this.block(x, z, top);
      if (x === x1 && z === z1) break;
    }
  }

  /** A square plaza. */
  pad(x0: number, z0: number, sx: number, sz: number, top: number) {
    for (let x = x0; x < x0 + sx; x++) for (let z = z0; z < z0 + sz; z++) this.block(x, z, top);
  }

  /** Solid rock from `top` down to `bottom` (inclusive): a step of a mountain, a cliff. */
  mesa(x0: number, z0: number, sx: number, sz: number, top: number, bottom: number) {
    for (let x = x0; x < x0 + sx; x++)
      for (let z = z0; z < z0 + sz; z++)
        for (let y = top; y <= bottom; y++) this.lv.set(x, y, z, T.STONE);
  }

  /** Scenery standing on a walkway or plaza: a ruined pillar, a broken wall (it blocks the way). */
  pillar(x: number, z: number, top: number, height: number, t: number = T.STONE) {
    for (let y = top - height; y < top; y++) this.lv.set(x, y, z, t);
  }

  /** Water lying in a channel (scenery: nothing on the paths overlooks it). */
  water(x0: number, z0: number, sx: number, sz: number, y: number) {
    for (let x = x0; x < x0 + sx; x++)
      for (let z = z0; z < z0 + sz; z++) {
        this.lv.set(x, y, z, T.WATER);
        if (y + 1 < this.lv.h) this.lv.set(x, y + 1, z, T.STONE);
      }
  }

  /** A ladder up a wall face, from the walkway at lowTop to stand on the tier at highTop. */
  ladder(x: number, z: number, highTop: number, lowTop: number) {
    for (let y = highTop; y < lowTop; y++) this.lv.set(x, y, z, T.LADDER);
  }

  start(x: number, z: number, top: number) {
    this.spawn = { x, y: top - 1, z };
    this.lv.player = { ...this.spawn };
  }

  door(vault: string, x: number, z: number, top: number) {
    this.doors.push({ vault, at: { x, y: top - 1, z } });
  }

  story(card: string, x: number, z: number, top: number) {
    this.stories.push({ card, at: { x, y: top - 1, z } });
  }

  link(to: string, x: number, z: number, top: number, arrive: Vec3) {
    this.links.push({ to, at: { x, y: top - 1, z }, arrive });
  }

  /** A Pickaxe's cracked wall, or a Diving helm's deep water: blocks standing in the walkway. */
  wall(id: string, kind: 'pickaxe' | 'diving helm', cells: [number, number][], top: number) {
    for (const [x, z] of cells) this.lv.set(x, top - 1, z, T.STONE);
    this.gates.push({ id, kind, cells: cells.map(([x, z]) => ({ at: { x, y: top - 1, z }, closed: T.STONE, open: T.EMPTY })) });
  }

  /** A barred gate across the walkway that a named key opens. */
  keyGate(id: string, key: string, cells: [number, number][], top: number) {
    for (const [x, z] of cells) this.lv.set(x, top - 1, z, T.STONE);
    this.gates.push({ id, kind: 'key', key, cells: cells.map(([x, z]) => ({ at: { x, y: top - 1, z }, closed: T.STONE, open: T.EMPTY })) });
  }

  /** Lava across the walkway that a Heat ward cools to stone. */
  lava(id: string, cells: [number, number][], top: number) {
    for (const [x, z] of cells) {
      this.block(x, z, top);
      this.lv.set(x, top, z, T.LAVA);
    }
    this.gates.push({ id, kind: 'heat ward', cells: cells.map(([x, z]) => ({ at: { x, y: top, z }, closed: T.LAVA, open: T.STONE })) });
  }

  /** An updraft a Wind cloak brings to life, lifting you from the walkway at lowTop to the tier at highTop. */
  updraft(id: string, x: number, z: number, highTop: number, lowTop: number) {
    this.block(x, z, lowTop);
    this.gates.push({ id, kind: 'wind cloak', cells: [{ at: { x, y: lowTop, z }, closed: T.STONE, open: T.FAN, openMeta: fanMeta(FAN_DIR.UP, lowTop - highTop + 1) }] });
  }

  build(): Overworld {
    return { realm: this.realm, name: this.name, theme: this.theme, level: this.lv, spawn: this.spawn, doors: this.doors, gates: this.gates, stories: this.stories, links: this.links };
  }
}
