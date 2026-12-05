import type { Vec3 } from './core/math';
import type { HitZone } from './combat/hitboxes';

export type DeathCause = 'weapon' | 'fall' | 'out_of_bounds' | 'bomb';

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
  | { type: 'respawn'; entityId: string; kind: 'dummy' | 'player' }
  | { type: 'equip'; playerId: string; weaponId: string }
  | { type: 'buy'; playerId: string; itemId: string }
  | { type: 'actionStart'; playerId: string; kind: 'plant' | 'defuse' }
  | { type: 'actionCancel'; playerId: string }
  | { type: 'bombPickup'; playerId: string }
  | { type: 'bombDrop'; playerId: string; pos: Vec3 }
  | { type: 'bombPlanted'; playerId: string; pos: Vec3; siteLabel: string }
  | { type: 'bombDefused'; playerId: string }
  | { type: 'bombExploded'; pos: Vec3 }
  | { type: 'roundStart'; round: number }
  | { type: 'buyEnd'; round: number }
  | { type: 'roundEnd'; round: number; winner: 'attack' | 'defend'; reason: RoundEndReason }
  | { type: 'sidesSwapped' };

export type RoundEndReason = 'elimination' | 'time' | 'detonated' | 'defused';
