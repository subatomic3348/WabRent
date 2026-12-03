import type { Vec3 } from './core/math';
import type { HitZone } from './combat/hitboxes';

export type DeathCause = 'weapon' | 'fall' | 'out_of_bounds';

/** Everything the presentation layer (audio, VFX, HUD) or the network layer needs to know about a tick. */
export type SimEvent =
  | { type: 'shot'; shooterId: string; origin: Vec3; end: Vec3; hit: 'world' | 'target' | 'none'; normal: Vec3 | null }
  | {
      type: 'hit';
      shooterId: string;
      targetId: string;
      targetKind: 'dummy' | 'player';
      zone: HitZone;
      damage: number;
      killed: boolean;
    }
  | { type: 'dryFire'; playerId: string }
  | { type: 'reloadStart'; playerId: string; duration: number }
  | { type: 'reloadEnd'; playerId: string }
  | { type: 'footstep'; playerId: string; pos: Vec3 }
  | { type: 'jump'; playerId: string }
  | { type: 'land'; playerId: string; speed: number }
  | { type: 'damage'; playerId: string; amount: number; cause: DeathCause }
  | { type: 'death'; playerId: string; cause: DeathCause; killerId: string | null; headshot: boolean }
  | { type: 'respawn'; entityId: string; kind: 'dummy' | 'player' };
