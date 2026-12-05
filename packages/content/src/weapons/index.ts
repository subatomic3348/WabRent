import type { WeaponDef } from '@pixelstrike/sim';
import { HORNET_AR } from './hornet-ar';

export { HORNET_AR };
export const WEAPONS: ReadonlyMap<string, WeaponDef> = new Map([[HORNET_AR.id, HORNET_AR]]);
