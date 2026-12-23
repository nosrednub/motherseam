// The iso adventure's save: where you stand, the vaults you've cleared, your keys and relics, the gates
// you've opened and the story cards you've seen. Kept in localStorage under lre.adventure.v1.

import type { Perks } from '../core/sim';
import { RELICS, gateOpen, type Gate, type Relic, type Vec3 } from './overworld';
import { getRealm, FIRST_REALM } from './realms';
import type { Vault } from './vaults';
import type { Prize } from '../levels/iso';

export const ADVENTURE_KEY = 'lre.adventure.v1';

export interface AdventureSave {
  v: 1;
  realm: string;
  pos: Vec3;
  /** Vault ids cleared at least once. */
  cleared: string[];
  /** Keys in hand, by name (each opens one key gate of its name, and is used up doing it). */
  keys: string[];
  relics: Relic[];
  /** Key gates opened (they stay open). */
  opened: string[];
  /** Story cards seen. */
  cards: string[];
  /** Bonus treasures found in side vaults. */
  treasures: string[];
}

export function newAdventure(): AdventureSave {
  const ow = getRealm(FIRST_REALM)!;
  return { v: 1, realm: ow.realm, pos: { ...ow.spawn }, cleared: [], keys: [], relics: [], opened: [], cards: [], treasures: [] };
}

export function loadAdventure(): AdventureSave | null {
  try {
    const raw = localStorage.getItem(ADVENTURE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as AdventureSave;
    if (s?.v !== 1 || !getRealm(s.realm)) return null;
    return {
      v: 1,
      realm: s.realm,
      pos: s.pos ?? getRealm(s.realm)!.spawn,
      cleared: s.cleared ?? [],
      keys: Array.isArray(s.keys) ? s.keys.filter((k) => typeof k === 'string') : [],
      relics: (s.relics ?? []).filter((r) => RELICS.includes(r)),
      opened: s.opened ?? [],
      cards: s.cards ?? [],
      treasures: Array.isArray(s.treasures) ? s.treasures.filter((t) => typeof t === 'string') : [],
    };
  } catch {
    return null;
  }
}

export function saveAdventure(s: AdventureSave) {
  try {
    localStorage.setItem(ADVENTURE_KEY, JSON.stringify(s));
  } catch {
    // storage blocked: the adventure lasts for this session only
  }
}

/**
 * Mark a vault cleared. Its reward comes the first time only: a key (to spend on a key gate), its
 * relic, or a side vault's treasure. Returns what was given, if anything.
 */
export function clearVault(s: AdventureSave, v: Vault): Partial<Prize> {
  if (s.cleared.includes(v.id)) return {};
  s.cleared.push(v.id);
  if (!v.reward) return {};
  if ('key' in v.reward) {
    s.keys.push(v.reward.key);
    return { key: v.reward.key };
  }
  if ('treasure' in v.reward) {
    if (!s.treasures.includes(v.reward.treasure)) s.treasures.push(v.reward.treasure);
    return { treasure: v.reward.treasure };
  }
  if (!s.relics.includes(v.reward.relic)) s.relics.push(v.reward.relic);
  return { relic: v.reward.relic };
}

/** Spend the key a key gate takes. False if it isn't a shut key gate or you don't hold its key. */
export function openGate(s: AdventureSave, g: Gate): boolean {
  if (g.kind !== 'key' || gateOpen(g, s)) return false;
  const k = s.keys.indexOf(g.key ?? '');
  if (k < 0) return false;
  s.keys.splice(k, 1);
  s.opened.push(g.id);
  return true;
}

/** The perks the relics you hold give you inside a vault. With none, the game plays as it always has. */
export function perksFor(relics: readonly Relic[]): Perks {
  const p: Perks = {};
  if (relics.includes('pickaxe')) p.digBusy = 0.6;
  if (relics.includes('diving helm')) p.breathMax = 8;
  if (relics.includes('heat ward')) p.fireWards = 1;
  if (relics.includes('wind cloak')) p.gust = 0.5;
  return p;
}
