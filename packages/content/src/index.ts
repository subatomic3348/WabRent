import type { SimContent } from '@pixelstrike/sim';
import { PREFABS } from './prefabs';
import { DEFAULT_SIDEARM, SHOP, WEAPONS } from './weapons';

export * from './weapons';
export * from './prefabs';
export * from './materials';
export * from './environments';
export * from './maps';

/** The subset of content the simulation needs. */
export const SIM_CONTENT: SimContent = { weapons: WEAPONS, prefabs: PREFABS, shop: SHOP, defaultSidearm: DEFAULT_SIDEARM };
