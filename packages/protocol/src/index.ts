import { z } from 'zod';
import type { MatchState, PlayerState, SimEvent, TeamId, Vec3 } from '@pixelstrike/sim';

/**
 * Wire protocol, version 1. JSON over WebSocket for now; messages are small and the shapes are
 * still changing. Every client message is validated by the server with the schemas below
 * before it touches game state. Bump PROTOCOL_VERSION on any incompatible change.
 */
export const PROTOCOL_VERSION = 2;

const Name = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, '').trim())
  .pipe(z.string().min(1).max(16));
const Finite = z.number().refine(Number.isFinite, 'must be finite');
const Axis = Finite.transform((v) => Math.max(-1, Math.min(1, v)));
const Team = z.enum(['attack', 'defend']);

export const GameModeSchema = z.enum(['bomb', 'tdm']);
export type GameMode = z.output<typeof GameModeSchema>;

export const RoomSettingsSchema = z.object({
  mode: GameModeSchema.default('bomb'),
  mapId: z.string().min(1).max(64).default('saltworks'),
  /** Bomb mode: rounds needed to win. Sides swap after roundsToWin - 1 rounds. */
  roundsToWin: z.number().int().min(1).max(13).default(13),
  scoreLimit: z.number().int().min(1).max(100).default(20),
  timeLimitSeconds: z.number().int().min(60).max(1800).default(600),
  maxPlayers: z.number().int().min(2).max(10).default(10),
});
export type RoomSettings = z.output<typeof RoomSettingsSchema>;

export const PlayerInputSchema = z.object({
  moveX: Axis,
  moveZ: Axis,
  yaw: Finite,
  pitch: Finite,
  jump: z.boolean(),
  crouch: z.boolean(),
  sprint: z.boolean(),
  walk: z.boolean(),
  fire: z.boolean(),
  reload: z.boolean(),
  aim: z.boolean().default(false),
  use: z.boolean().default(false),
  slot: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
});

export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), v: z.number().int(), name: Name, resume: z.string().max(64).optional() }),
  z.object({ t: z.literal('createRoom'), settings: RoomSettingsSchema.partial().default({}) }),
  z.object({ t: z.literal('joinRoom'), code: z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z]{5}$/)) }),
  z.object({ t: z.literal('leaveRoom') }),
  z.object({ t: z.literal('setTeam'), team: Team }),
  z.object({ t: z.literal('updateSettings'), settings: RoomSettingsSchema.partial() }),
  z.object({ t: z.literal('startMatch') }),
  z.object({ t: z.literal('buy'), itemId: z.string().min(1).max(64) }),
  z.object({
    t: z.literal('input'),
    /** Client tick number of this input; strictly increasing. */
    seq: z.number().int().min(0),
    /** Server tick (fractional) the client was rendering other players at. Used for lag compensation. */
    viewTick: Finite,
    input: PlayerInputSchema,
  }),
  z.object({ t: z.literal('ping'), id: z.number().int(), time: Finite, rtt: z.number().min(0).max(10000).optional() }),
]);
export type ClientMessage = z.input<typeof ClientMessageSchema>;
export type ParsedClientMessage = z.output<typeof ClientMessageSchema>;

export interface RoomPlayerInfo {
  id: string;
  name: string;
  team: TeamId;
  connected: boolean;
  ping: number;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  phase: 'lobby' | 'match';
  settings: RoomSettings;
  players: RoomPlayerInfo[];
}

/** What every client sees of another player. Enemy health is never sent. */
export interface RemotePlayer {
  id: string;
  team: TeamId;
  pos: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  alive: boolean;
  /** Weapon in hand, for the third-person model and kill feed. */
  weaponId: string;
  scoped: boolean;
  /** Planting or defusing (everyone can hear it). */
  action: 'plant' | 'defuse' | null;
  /** Only filled in for teammates. */
  health: number | null;
  armor: number | null;
  /** Only told to teammates. */
  hasBomb: boolean;
}

export interface Snapshot {
  t: 'snapshot';
  tick: number;
  /** Highest input seq the server has applied for this client. */
  ack: number;
  /** Full authoritative state of the receiving player, for reconciliation. */
  you: PlayerState | null;
  players: RemotePlayer[];
  match: MatchState | null;
  /** Gameplay events since the previous snapshot. */
  events: SimEvent[];
}

export type ServerMessage =
  | { t: 'welcome'; playerId: string; resume: string; tickRate: number; v: number }
  | { t: 'error'; code: string; message: string }
  | { t: 'room'; room: RoomInfo }
  | { t: 'leftRoom' }
  | { t: 'matchStart'; mapId: string; tick: number; tickRate: number; settings: RoomSettings }
  | Snapshot
  | { t: 'pong'; id: number; time: number; tick: number };

export function parseClientMessage(raw: string): { ok: true; msg: ParsedClientMessage } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'invalid JSON' };
  }
  const r = ClientMessageSchema.safeParse(json);
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, msg: r.data };
}

export const encode = (msg: ServerMessage | ClientMessage): string => JSON.stringify(msg);
