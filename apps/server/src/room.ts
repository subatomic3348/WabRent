import {
  buyItem,
  createBombMatch,
  createTdm,
  createWorld,
  emptyInput,
  parseMap,
  removePlayer,
  spawnPlayer,
  stepWorld,
  type BombConfig,
  type MatchState,
  type PlayerInput,
  type PlayerState,
  type SimEvent,
  type SimWorld,
  type TeamId,
} from '@pixelstrike/sim';
import { BUILTIN_MAPS, DEFAULT_SIDEARM, HORNET_AR, MATERIALS, PREFABS, SIM_CONTENT } from '@pixelstrike/content';
import { encode, type GameMode, type RemotePlayer, type RoomInfo, type RoomSettings, type ServerMessage } from '@pixelstrike/protocol';
import type { Connection } from './connection';
import { LagHistory } from './lag-history';

/** Longest rewind allowed for lag compensation, in seconds. High-ping players cannot shoot further into the past. */
export const MAX_REWIND_SECONDS = 0.2;
/** Inputs queued beyond this are dropped so a lagging client cannot build up delay. */
const MAX_QUEUED_INPUTS = 8;
/** A disconnected player keeps their slot (team, score) this long. */
export const RECONNECT_GRACE_MS = 60_000;
const RETURN_TO_LOBBY_SECONDS = 8;

export interface Member {
  id: string;
  name: string;
  team: TeamId;
  conn: Connection | null;
  disconnectedAt: number | null;
  ping: number;
  queue: { seq: number; viewTick: number; input: PlayerInput }[];
  lastInput: PlayerInput;
  lastSeq: number;
  ack: number;
  viewTick: number;
}

export type MapTable = Readonly<Record<string, unknown>>;

/** Maps that support a mode (any online mode when none is given). */
export function playableMaps(maps: MapTable = BUILTIN_MAPS, mode?: GameMode): string[] {
  return Object.entries(maps)
    .filter(([, raw]) => {
      const r = parseMap(raw);
      if (!r.ok) return false;
      const modes = r.map.meta.modes;
      return mode ? modes.includes(mode) : modes.includes('tdm') || modes.includes('bomb');
    })
    .map(([id]) => id);
}

export class Room {
  readonly members = new Map<string, Member>();
  hostId: string;
  phase: 'lobby' | 'match' = 'lobby';
  world: SimWorld | null = null;
  private history = new LagHistory();
  private pendingEvents: SimEvent[] = [];
  private readonly snapshotEvery: number;

  constructor(
    readonly code: string,
    public settings: RoomSettings,
    hostId: string,
    private readonly tickRate: number,
    snapshotRate: number,
    private readonly maps: MapTable = BUILTIN_MAPS,
    private readonly bombConfig: Partial<BombConfig> = {},
  ) {
    this.hostId = hostId;
    this.snapshotEvery = Math.max(1, Math.round(tickRate / snapshotRate));
  }

  get connectedCount(): number {
    let n = 0;
    for (const m of this.members.values()) if (m.conn) n++;
    return n;
  }

  info(): RoomInfo {
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      settings: this.settings,
      players: [...this.members.values()].map((m) => ({
        id: m.id,
        name: m.name,
        team: m.team,
        connected: m.conn !== null,
        ping: m.ping,
      })),
    };
  }

  broadcast(msg: ServerMessage): void {
    const text = encode(msg);
    for (const m of this.members.values()) m.conn?.sendRaw(text);
  }

  broadcastRoom(): void {
    this.broadcast({ t: 'room', room: this.info() });
  }

  /** Smaller team first; ties go to attack. */
  private balancedTeam(): TeamId {
    let attack = 0;
    let defend = 0;
    for (const m of this.members.values()) m.team === 'attack' ? attack++ : defend++;
    return defend < attack ? 'defend' : 'attack';
  }

  addMember(id: string, name: string, conn: Connection): Member {
    const m: Member = {
      id,
      name,
      team: this.balancedTeam(),
      conn,
      disconnectedAt: null,
      ping: 0,
      queue: [],
      lastInput: emptyInput(),
      lastSeq: -1,
      ack: -1,
      viewTick: 0,
    };
    this.members.set(id, m);
    if (this.phase === 'match') this.enterMatch(m);
    this.broadcastRoom();
    return m;
  }

  /** Reattaches a returning player within the grace period. */
  reconnect(m: Member, conn: Connection): void {
    m.conn = conn;
    m.disconnectedAt = null;
    m.queue = [];
    m.lastSeq = -1;
    m.ack = -1;
    conn.send({ t: 'room', room: this.info() });
    if (this.phase === 'match') this.enterMatch(m);
    this.broadcastRoom();
  }

  disconnect(m: Member): void {
    m.conn = null;
    m.disconnectedAt = Date.now();
    if (this.world) removePlayer(this.world, m.id);
    this.reassignHost();
    this.broadcastRoom();
  }

  removeMember(id: string): void {
    this.members.delete(id);
    if (this.world) removePlayer(this.world, id);
    this.reassignHost();
    this.broadcastRoom();
  }

  private reassignHost(): void {
    const host = this.members.get(this.hostId);
    if (host?.conn) return;
    const next = [...this.members.values()].find((m) => m.conn);
    if (next) this.hostId = next.id;
  }

  /** Drops members whose grace period has expired and returns their ids. */
  sweep(now: number): string[] {
    const expired: string[] = [];
    for (const m of [...this.members.values()]) {
      if (!m.conn && m.disconnectedAt !== null && now - m.disconnectedAt > RECONNECT_GRACE_MS) {
        this.removeMember(m.id);
        expired.push(m.id);
      }
    }
    return expired;
  }

  setTeam(m: Member, team: TeamId): string | null {
    if (this.phase !== 'lobby') return 'Teams can only change in the lobby';
    m.team = team;
    this.broadcastRoom();
    return null;
  }

  updateSettings(by: Member, patch: Partial<RoomSettings>): string | null {
    if (by.id !== this.hostId) return 'Only the host can change settings';
    if (this.phase !== 'lobby') return 'Settings can only change in the lobby';
    const next = { ...this.settings, ...patch };
    const maps = playableMaps(this.maps, next.mode);
    if (patch.mapId && !maps.includes(patch.mapId)) return `Map ${patch.mapId} does not support ${next.mode}`;
    // Switching mode keeps the map if it supports the new mode, otherwise picks the first that does.
    if (!maps.includes(next.mapId)) {
      if (maps.length === 0) return `No map supports ${next.mode}`;
      next.mapId = maps[0]!;
    }
    this.settings = next;
    this.broadcastRoom();
    return null;
  }

  start(by: Member): string | null {
    if (by.id !== this.hostId) return 'Only the host can start the match';
    if (this.phase !== 'lobby') return 'The match has already started';
    const parsed = parseMap(this.maps[this.settings.mapId], {
      knownPrefabs: new Set(PREFABS.keys()),
      knownMaterials: new Set(MATERIALS.keys()),
    });
    if (!parsed.ok) return `Map ${this.settings.mapId} is invalid`;
    if (!parsed.map.meta.modes.includes(this.settings.mode)) return `Map ${this.settings.mapId} does not support ${this.settings.mode}`;
    const bomb = this.settings.mode === 'bomb';
    const world = createWorld({
      map: parsed.map,
      content: SIM_CONTENT,
      tickRate: this.tickRate,
      seed: (Math.random() * 2 ** 31) | 0,
      dummies: false,
      rules: { respawn: !bomb },
    });
    if (!bomb) world.match = createTdm(this.settings, 0, this.tickRate);
    world.lagCompensation = (shooter, target) => {
      const m = this.members.get(shooter.id);
      const latest = world.tick - 1;
      const maxRewind = MAX_REWIND_SECONDS * this.tickRate;
      const at = Math.min(latest, Math.max(latest - maxRewind, m?.viewTick ?? latest));
      return this.history.sample(target.id, at);
    };
    this.world = world;
    this.history = new LagHistory();
    this.pendingEvents = [];
    this.phase = 'match';
    for (const m of this.members.values()) if (m.conn) this.enterMatch(m);
    if (bomb) createBombMatch(world, { roundsToWin: this.settings.roundsToWin, config: this.bombConfig });
    this.history.record(world);
    this.broadcastRoom();
    return null;
  }

  private enterMatch(m: Member): void {
    const world = this.world;
    if (!world || !m.conn) return;
    const weapon = this.settings.mode === 'bomb' ? DEFAULT_SIDEARM : HORNET_AR.id;
    if (!world.players.some((p) => p.id === m.id)) spawnPlayer(world, m.id, weapon, m.team);
    m.conn.send({ t: 'matchStart', mapId: this.settings.mapId, tick: world.tick, tickRate: this.tickRate, settings: this.settings });
  }

  buy(m: Member, itemId: string): string | null {
    const p = this.world?.players.find((x) => x.id === m.id);
    if (!this.world || !p) return 'Not in a match';
    return buyItem(this.world, p, itemId);
  }

  queueInput(m: Member, seq: number, viewTick: number, input: PlayerInput): void {
    if (this.phase !== 'match' || seq <= m.lastSeq) return;
    m.lastSeq = seq;
    m.queue.push({ seq, viewTick, input });
    while (m.queue.length > MAX_QUEUED_INPUTS) m.queue.shift();
  }

  /** One authoritative tick: apply one queued input per player, simulate, record history, send snapshots. */
  tick(): void {
    const world = this.world;
    if (!world) return;
    const inputs = new Map<string, PlayerInput>();
    for (const m of this.members.values()) {
      if (!m.conn) continue;
      const next = m.queue.shift();
      if (next) {
        // Edge-triggered intents must not repeat if the next input is late.
        m.lastInput = { ...next.input };
        m.ack = next.seq;
        m.viewTick = next.viewTick;
      } else {
        m.lastInput = { ...m.lastInput, jump: false, reload: false, slot: 0 };
      }
      inputs.set(m.id, m.lastInput);
    }
    const events = stepWorld(world, inputs);
    this.pendingEvents.push(...events);
    if (events.some((e) => e.type === 'sidesSwapped')) {
      for (const m of this.members.values()) m.team = m.team === 'attack' ? 'defend' : 'attack';
      this.broadcastRoom();
    }
    this.history.record(world);

    if (world.tick % this.snapshotEvery === 0) this.sendSnapshots();

    const match = world.match;
    if (match?.phase === 'ended' && match.endTick !== null && world.tick - match.endTick >= RETURN_TO_LOBBY_SECONDS * this.tickRate) {
      this.phase = 'lobby';
      this.world = null;
      this.broadcastRoom();
    }
  }

  private sendSnapshots(): void {
    const world = this.world!;
    const events = this.pendingEvents;
    this.pendingEvents = [];
    for (const m of this.members.values()) {
      if (!m.conn) continue;
      const me = world.players.find((p) => p.id === m.id) ?? null;
      const myTeam = me?.team ?? m.team;
      const players: RemotePlayer[] = world.players
        .filter((p) => p.id !== m.id)
        .map((p) => remoteView(p, p.team === myTeam));
      m.conn.sendRaw(encode({ t: 'snapshot', tick: world.tick, ack: m.ack, you: me, players, match: matchView(world.match, world.players, myTeam), events }));
    }
  }
}

/** What one client sees of another player: no enemy health, armour or bomb. */
function remoteView(p: PlayerState, ally: boolean): RemotePlayer {
  return {
    id: p.id,
    team: p.team,
    pos: p.pos,
    yaw: p.yaw,
    pitch: p.pitch,
    crouching: p.crouching,
    alive: p.alive,
    weaponId: p.weapon.defId,
    scoped: p.scoped,
    action: p.action?.kind ?? null,
    health: ally ? p.health : null,
    armor: ally ? p.armor : null,
    hasBomb: ally && p.hasBomb,
  };
}

/** Hides enemy credits and who carries the bomb from players who shouldn't know. */
function matchView(match: MatchState | null, players: readonly PlayerState[], team: TeamId): MatchState | null {
  if (match?.mode !== 'bomb') return match;
  const money: Record<string, number> = {};
  for (const p of players) if (p.team === team && match.money[p.id] !== undefined) money[p.id] = match.money[p.id]!;
  const bomb = team === 'attack' || match.bomb.state !== 'carried' ? match.bomb : { ...match.bomb, carrierId: null };
  return { ...match, money, bomb };
}
