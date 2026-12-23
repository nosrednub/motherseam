// The vault registry: every vault the overworld's doors lead to, with what it is for and what it gives.
// The designed iso vaults (src/levels/iso/); until a realm has designs for every door, stand-ins fill
// the gaps (none at the moment).

import type { Level } from '../core/level';
import { VAULTS as DESIGNED, buildVault as buildDesigned, type Prize, type VaultKind, type DesignedVault, type Realm } from '../levels/iso';
import { vaultDifficulty } from '../levels/iso/curve';

export type { Prize, VaultKind };

export interface Vault {
  id: string;
  /** The realm whose overworld holds its door (an overworld's realm id). */
  realm: string;
  name: string;
  kind: VaultKind;
  /** What clearing it gives you (the first time only): a key, the realm's relic, or a side vault's treasure. */
  reward?: Prize;
  /** What stands between the path and its door: a key, or a relic. */
  requires?: Prize[];
  /** How hard it plays (warden speed and smarts, on the campaign's 0..1 scale). */
  difficulty: number;
  /** The designed vault behind it; none for a stand-in. */
  designed?: DesignedVault;
  build(): Level;
}

/** Where each of a realm's vaults sits in its play order (main path, the key vault, the core, then the side vaults). */
const ORDER: Record<string, string[]> = {
  earth: ['earth-main-1', 'earth-main-2', 'earth-main-3', 'earth-main-4', 'earth-main-5', 'earth-main-6', 'earth-key-1', 'earth-core', 'earth-side-1', 'earth-side-2'],
};

/**
 * Stand-ins for vaults a realm doesn't have designs for yet (iso training levels or generated iso mazes,
 * wordless); each goes as soon as a design with its id lands. Earth's designed set is complete, so there
 * are none at the moment.
 */
const STAND_INS: Omit<Vault, 'difficulty'>[] = [];

const place = (realm: string, id: string, fallback: number) => {
  const i = ORDER[realm]?.indexOf(id) ?? -1;
  return i >= 0 ? i : fallback;
};

function all(): Vault[] {
  const designed = Object.values(DESIGNED).flatMap((list) =>
    list.map((v, i): Vault => ({ id: v.id, realm: v.realm, name: v.name, kind: v.kind, reward: v.reward, requires: v.requires, difficulty: vaultDifficulty(v.realm, place(v.realm, v.id, i)), designed: v, build: () => buildDesigned(v) })),
  );
  const ids = new Set(designed.map((v) => v.id));
  const stand = STAND_INS.filter((v) => !ids.has(v.id)).map((v): Vault => ({ ...v, difficulty: vaultDifficulty(v.realm as Realm, place(v.realm, v.id, 0)) }));
  const list = [...designed, ...stand];
  // in each realm's play order
  return list.sort((a, b) => (a.realm === b.realm ? place(a.realm, a.id, 99) - place(b.realm, b.id, 99) : 0));
}

let cached: Vault[] | null = null;
const vaults = () => (cached ??= all());

export function getVault(id: string): Vault | undefined {
  return vaults().find((v) => v.id === id);
}

/** A realm's vaults, in play order: the main path first. */
export function vaultsIn(realm: string): Vault[] {
  return vaults().filter((v) => v.realm === realm);
}

/** Is this vault a stand-in for one not designed yet? */
export function isStandIn(v: Vault): boolean {
  return !v.designed;
}

/** A vault's level, named and seeded for play, and wordless. */
export function buildVault(v: Vault): Level {
  const lv = v.build();
  lv.name = v.name;
  lv.seed = `vault-${v.id}`;
  lv.hint = undefined;
  return lv;
}
