// Every realm's designed iso vaults, in play order (the main path first), keyed by realm. The adventure's
// overworld links its doors to these by id.

import type { DesignedVault, Realm } from './vault';
import { EARTH_VAULTS } from './earth';

export * from './vault';

export const VAULTS: Record<Realm, DesignedVault[]> = {
  earth: EARTH_VAULTS,
  water: [],
  fire: [],
  air: [],
};

/** Every vault in every realm. */
export function allVaults(): DesignedVault[] {
  return Object.values(VAULTS).flat();
}

/** The vault with this id, if there is one. */
export function vaultById(id: string): DesignedVault | undefined {
  return allVaults().find((v) => v.id === id);
}
