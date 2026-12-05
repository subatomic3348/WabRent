import { equip } from '../combat/fire';
import { createWeaponState, slotOf } from '../combat/weapons';
import type { PlayerState } from '../entities/player';
import type { SimWorld } from '../world';

export type ShopCategory = 'sidearm' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'armor';

/** Something on the buy menu: a weapon or a piece of armour. */
export interface ShopItem {
  id: string;
  name: string;
  price: number;
  category: ShopCategory;
  /** Weapon given (weapon items). */
  weaponId?: string;
  /** Armour points given (armour items). */
  armor?: number;
}

/** Whether buying costs money and is limited to the buy phase. */
export function shopIsFree(world: SimWorld): boolean {
  return world.match?.mode !== 'bomb';
}

/** Why `p` can't buy `item` right now, or null if they can. */
export function buyBlocker(world: SimWorld, p: PlayerState, item: ShopItem): string | null {
  if (!p.alive) return 'You are dead';
  const m = world.match;
  if (m?.mode === 'bomb' && m.phase !== 'buy') return 'Buying is only allowed during the buy phase';
  if (item.armor !== undefined && p.armor >= item.armor) return 'You already have this armour';
  if (item.weaponId && m?.mode === 'bomb') {
    if (p.weapon.defId === item.weaponId || p.holstered?.defId === item.weaponId) return 'Already owned';
  }
  if (m?.mode === 'bomb' && (m.money[p.id] ?? 0) < item.price) return 'Not enough credits';
  return null;
}

/**
 * Buys an item for a player. Validated here, on the authority, so a client can never give
 * itself a weapon or credits. Returns an error message, or null on success.
 */
export function buyItem(world: SimWorld, p: PlayerState, itemId: string): string | null {
  const item = world.content.shop.get(itemId);
  if (!item) return `Unknown item ${itemId}`;
  const blocked = buyBlocker(world, p, item);
  if (blocked) return blocked;

  if (item.weaponId) {
    const def = world.content.weapons.get(item.weaponId);
    if (!def) return `Unknown weapon ${item.weaponId}`;
    const slot = slotOf(def);
    const state = createWeaponState(def);
    const inHand = world.content.weapons.get(p.weapon.defId);
    const holstered = p.holstered ? world.content.weapons.get(p.holstered.defId) : undefined;
    if (inHand && slotOf(inHand) === slot) {
      p.weapon = state;
    } else if (holstered && slotOf(holstered) === slot) {
      p.holstered = p.weapon;
      p.weapon = state;
    } else {
      p.holstered = p.weapon;
      p.weapon = state;
    }
    equip(world, p, p.weapon);
  }
  if (item.armor !== undefined) p.armor = item.armor;

  const m = world.match;
  if (m?.mode === 'bomb') m.money[p.id] = (m.money[p.id] ?? 0) - item.price;
  world.events.push({ type: 'buy', playerId: p.id, itemId: item.id });
  return null;
}
