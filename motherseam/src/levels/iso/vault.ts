// Designed iso vaults: the adventure's levels, each drawn by hand around one idea on the game's
// rules (walkways in four directions, ladders on wall faces, bars out from walkway ends, falls only off
// corners), with the same written brief as a 2D level plus where it sits in its realm. They're fixed
// data; test/isoVaults.test.ts holds every one to its brief (docs/level-design.md, "Iso vaults").

import { Level, levelFromRows, type Theme } from '../../core/level';
import type { Archetype, Brief } from '../design';

export type Realm = 'earth' | 'water' | 'fire' | 'air';
export const REALMS: Realm[] = ['earth', 'water', 'fire', 'air'];

/** Where a vault sits in its realm: on the main path, behind a gate, holding a key, or at the realm's heart. */
export type VaultKind = 'main' | 'side' | 'key' | 'core';

/** Each realm's core vault gives its relic. */
export type Relic = 'pickaxe' | 'diving helm' | 'heat ward' | 'wind cloak';
export const REALM_RELIC: Record<Realm, Relic> = { earth: 'pickaxe', water: 'diving helm', fire: 'heat ward', air: 'wind cloak' };
export const REALM_THEME: Record<Realm, Theme> = { earth: 'jungle', water: 'temple', fire: 'foundry', air: 'frost' };

/** A key (by id, e.g. 'earth-1') or a relic: what a vault gives, or what its door needs. */
/** What a vault gives the first time it's cleared: a key (key vaults), the realm's relic (the core), or a
 *  bonus treasure (side vaults: collectibles that count toward finishing the adventure). */
export type Prize = { key: string } | { relic: Relic } | { treasure: string };

/** Ideas that only exist in iso, on top of the 2D archetypes. */
export type VaultArchetype =
  | Archetype
  | 'corner drops' // the way on is off the right corner
  | 'walkway maze' // narrow walkways between junction pads
  | 'crossroads' // warden tracks crossing at junctions
  | 'tiers'; // a stack of floating levels joined by ladders on their faces

export type VaultBrief = Omit<Brief, 'archetype'> & { archetype: VaultArchetype };

/** A cell of a vault: x (east), y (down), z (south), as in Level. */
export type Cell = [number, number, number];

export interface VaultAssists {
  /** Gold the wardens carry to you: each piece where it is laid, out of the runner's reach. */
  gold?: Cell[];
  /** Plates (or hidden plates) out of the runner's reach that a warden sets off: the plate tile itself. */
  plates?: Cell[];
  /** Where the runner waits while the wardens deliver; default the start. */
  wait?: Cell;
  /** While it waits, the runner keeps a hole dug in front of it (iso digs the way you face). */
  dig?: 'left' | 'right';
}

export interface DesignedVault {
  /** Unique across every realm, e.g. 'earth-main-1'; overworld doors link to it. */
  id: string;
  name: string;
  realm: Realm;
  kind: VaultKind;
  /** What clearing it gives: key vaults give a key, the core gives its realm's relic. */
  reward?: Prize;
  /** What the player must hold to reach its door on the overworld (for information; the overworld enforces it). */
  requires?: Prize[];
  brief: VaultBrief;
  /**
   * The map: layers[z][y] is a row of x, as in LevelJSON.layers, in the levelFromRows legend ('$' gold,
   * 'P' runner, 'M' 'B' 'V' wardens, 'h' hidden ladder...). Every layer the same size.
   */
  layers: string[][];
  /** Channels for triggers and phase blocks, keyed "x,y,z" (default 0). */
  channels?: Record<string, number>;
  /** Fan stream lengths, keyed "x,y,z" (default 6). */
  fanLens?: Record<string, number>;
  items?: Record<string, number>;
  /** The order to take the gold in (and places to stand), where the order is the puzzle. */
  route?: Cell[];
  /** Pits hunters fall into and fill, so you can walk across their heads. */
  plugs?: Cell[];
  /** Help only the wardens can give. */
  assists?: VaultAssists;
}

/** What's wrong with a vault map's shape, or null if it's fine: every layer the same rows, every row the same width. */
export function vaultShapeProblem(layers: string[][]): string | null {
  if (!layers.length || !layers[0].length) return 'no layers';
  const h = layers[0].length, w = layers[0][0].length;
  for (const [z, rows] of layers.entries()) {
    if (rows.length !== h) return `layer ${z} has ${rows.length} rows, not ${h}`;
    const bad = rows.findIndex((r) => r.length !== w);
    if (bad >= 0) return `layer ${z} row ${bad} is ${rows[bad].length} wide, not ${w}`;
  }
  if (layers.length < 2) return 'an iso vault needs more than one layer';
  return null;
}

/** The vault as a playable iso level. */
export function buildVault(v: DesignedVault, theme: Theme = REALM_THEME[v.realm]): Level {
  const layers = v.layers;
  const d = layers.length, h = layers[0].length, w = layers[0][0].length;
  const lv = new Level(w, h, d, 'iso', theme);
  lv.name = v.name;
  let player = false;
  for (let z = 0; z < d; z++) {
    // each layer is a side slice: read it with the 2D legend, then lay it in at depth z
    const pick = (m?: Record<string, number>) => {
      if (!m) return undefined;
      const out: Record<string, number> = {};
      for (const [k, val] of Object.entries(m)) {
        const [x, y, zz] = k.split(',').map(Number);
        if (zz === z) out[`${x},${y}`] = val;
      }
      return out;
    };
    const slice = levelFromRows(layers[z], theme, v.name, { fanLens: pick(v.fanLens), channels: pick(v.channels), items: pick(v.items) });
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = slice.idx(x, y, 0);
        const j = lv.idx(x, y, z);
        lv.tiles[j] = slice.tiles[i];
        lv.meta[j] = slice.meta[i];
        lv.gold[j] = slice.gold[i];
        lv.items[j] = slice.items[i];
      }
    for (const m of slice.wardens) lv.wardens.push({ ...m, z });
    if (layers[z].some((r) => r.includes('P'))) {
      lv.player = { ...slice.player, z };
      player = true;
    }
  }
  if (!player) lv.player = { x: 0, y: 0, z: 0 };
  return lv;
}

/** The key or relic a prize names, as words. */
export function prizeName(p: Prize): string {
  return 'key' in p ? `key ${p.key}` : 'relic' in p ? p.relic : `treasure ${p.treasure}`;
}
