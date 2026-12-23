// How hard the iso vaults are, measured the way the 2D curve is (src/levels/curve.ts): how often the
// warden-aware bot wins each vault with its wardens about, six tries a vault. A realm's vaults are grouped by
// kind - the main path, the side vaults, the key vaults and the core - and each kind has a band. A realm's
// bands are enforced (test/isoVaults.test.ts) once it has its full set; see docs/level-design.md, "Iso vaults".

import { autoplay } from '../../core/bot';
import { botTimeFor } from '../design';
import { simOptsFor } from '../../game/campaign';
import { REALMS, buildVault, type DesignedVault, type Realm, type VaultKind } from './vault';
import { VAULTS } from '.';

/** Vaults per realm on the plan's full count (30 main, 15 side, 4 key, 1 core). */
export const VAULTS_PER_REALM = 50;

/** The sim's difficulty (warden speed and smarts) for a realm's i-th vault: the same 0..1 ramp the 2D worlds use. */
export function vaultDifficulty(realm: Realm, index: number): number {
  const p = (REALMS.indexOf(realm) + Math.min(index, VAULTS_PER_REALM) / VAULTS_PER_REALM) / REALMS.length;
  return Math.min(1, 0.02 + p * 0.95);
}

/** Sim options (warden speed and smarts) for a realm's i-th vault. */
export function vaultSimOpts(realm: Realm, index: number) {
  return simOptsFor(vaultDifficulty(realm, index));
}

/** The bot's time limit for a vault: botTimeFor on its ground plan (w x d), so a sprawling vault gets longer. */
export function vaultBotTime(level: { w: number; d: number }): number {
  return botTimeFor({ w: level.w, h: level.d });
}

/**
 * Bot win rate with wardens, [lowest, highest], per kind of vault in the first realm. The main path
 * is the realm's spine and should mostly be won; key vaults ask a little more; side vaults are the optional
 * hard ones; the core is the realm's finale. Later realms sit WORLD_STEP lower each.
 */
export const KIND_BANDS: Record<VaultKind, [number, number]> = {
  main: [0.5, 0.95],
  key: [0.35, 0.8],
  side: [0.2, 0.65],
  core: [0.15, 0.5],
};
const WORLD_STEP = 0.04;

/** Realms with their full set of vaults, held to the bands. The rest are still being designed. */
export const BANDED_REALMS: Realm[] = ['earth'];
const FLOOR = 0.1;

export function kindBand(realm: Realm, kind: VaultKind): [number, number] {
  const shift = REALMS.indexOf(realm) * WORLD_STEP;
  const [lo, hi] = KIND_BANDS[kind];
  return [Math.max(FLOOR, lo - shift), hi - shift];
}

export const VAULT_SEEDS = ['a', 'b', 'c', 'd', 'e', 'f'];

export interface VaultMeasure {
  id: string;
  name: string;
  kind: VaultKind;
  /** Wins out of VAULT_SEEDS with wardens; null for warden-plug and warden-helper vaults (proven another way). */
  wins: number | null;
}

/** Play one vault the way the measure does. */
export function measureVault(realm: Realm, index: number, v: DesignedVault): VaultMeasure {
  if (v.plugs || v.assists) return { id: v.id, name: v.name, kind: v.kind, wins: null };
  const level = buildVault(v);
  const order = v.route?.map(([x, y, z]) => [x, y, z] as [number, number, number]);
  const opts = { wardens: true, ...vaultSimOpts(realm, index), maxTime: vaultBotTime(level), order };
  const wins = VAULT_SEEDS.filter((seed) => autoplay(level, { ...opts, seed }).ok).length;
  return { id: v.id, name: v.name, kind: v.kind, wins };
}

export interface KindMeasure {
  kind: VaultKind;
  /** Average win rate over the kind's measurable vaults (NaN if it has none yet). */
  rate: number;
  band: [number, number];
  vaults: VaultMeasure[];
}

/** Measure every vault of a realm, grouped by kind. */
export function measureRealm(realm: Realm): KindMeasure[] {
  const vaults = (VAULTS[realm] ?? []).map((v, i) => measureVault(realm, i, v));
  return (['main', 'key', 'side', 'core'] as VaultKind[]).map((kind) => {
    const of = vaults.filter((v) => v.kind === kind);
    const counted = of.filter((v) => v.wins !== null);
    const rate = counted.length ? counted.reduce((s, v) => s + v.wins!, 0) / (counted.length * VAULT_SEEDS.length) : NaN;
    return { kind, rate, band: kindBand(realm, kind), vaults: of };
  });
}
