import type { ShopItem, WeaponDef } from '@pixelstrike/sim';
import { HORNET_AR } from './hornet-ar';
import { KESTREL_SNIPER, PIKE_PISTOL, RAM_SHOTGUN, WASP_SMG } from './arsenal';

export { HORNET_AR, KESTREL_SNIPER, PIKE_PISTOL, RAM_SHOTGUN, WASP_SMG };

export const WEAPONS: ReadonlyMap<string, WeaponDef> = new Map(
  [PIKE_PISTOL, WASP_SMG, RAM_SHOTGUN, HORNET_AR, KESTREL_SNIPER].map((w) => [w.id, w]),
);

/** Everyone starts a round with this. */
export const DEFAULT_SIDEARM = PIKE_PISTOL.id;

/** Buy menu, in display order. Prices are credits. */
export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'pike_pistol', name: 'Pike', price: 0, category: 'sidearm', weaponId: PIKE_PISTOL.id },
  { id: 'wasp_smg', name: 'Wasp', price: 1500, category: 'smg', weaponId: WASP_SMG.id },
  { id: 'ram_shotgun', name: 'Ram', price: 1700, category: 'shotgun', weaponId: RAM_SHOTGUN.id },
  { id: 'hornet_ar', name: 'Hornet AR', price: 2900, category: 'rifle', weaponId: HORNET_AR.id },
  { id: 'kestrel_sniper', name: 'Kestrel', price: 4500, category: 'sniper', weaponId: KESTREL_SNIPER.id },
  { id: 'vest_light', name: 'Light vest', price: 400, category: 'armor', armor: 25 },
  { id: 'vest_heavy', name: 'Heavy plate', price: 1000, category: 'armor', armor: 50 },
];

export const SHOP: ReadonlyMap<string, ShopItem> = new Map(SHOP_ITEMS.map((i) => [i.id, i]));
