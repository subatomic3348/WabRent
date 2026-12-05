import {
  createWorld,
  phaseTicksLeft,
  spawnPlayer,
  stepPlayer,
  ticksLeft,
  type PlayerInput,
  type PlayerState,
  type SimEvent,
  type SimWorld,
  type TeamId,
} from '@pixelstrike/sim';
import { DEFAULT_SIDEARM, HORNET_AR, SIM_CONTENT } from '@pixelstrike/content';
import type { RemotePlayer, Snapshot } from '@pixelstrike/protocol';
import * as THREE from 'three';
import { net, useNet, type MatchInfo } from '../net/client';
import type { HumanoidState } from '../render/humanoids';
import { useHud, type MatchHud, type Side } from '../stores/hud';
import { BaseSession, loadMap } from './base-session';

/** Remote players are drawn this far in the past so there are always two snapshots to blend. */
const INTERP_DELAY_SECONDS = 0.1;
/** Prediction errors larger than this snap instead of blending. */
const SNAP_DISTANCE = 2;
/** Event types the client already predicted for its own player; the server's copy is skipped. */
const PREDICTED = new Set<SimEvent['type']>(['shot', 'dryFire', 'reloadStart', 'reloadEnd', 'footstep', 'jump', 'land']);

interface Buffered {
  tick: number;
  players: Map<string, RemotePlayer>;
}

const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/**
 * Online play. The server is the authority; this client:
 * - predicts its own movement and weapon with the shared sim so input feels instant,
 * - reconciles to each snapshot by rewinding to the server state and replaying unacknowledged inputs,
 * - draws other players 100 ms in the past, interpolated between snapshots,
 * - tells the server which moment it was looking at, so hits are judged by what the player saw.
 */
export class OnlineSession extends BaseSession {
  readonly world: SimWorld;
  readonly player: PlayerState;
  private seq = 0;
  private pending: { seq: number; input: PlayerInput }[] = [];
  private inbox: Snapshot[] = [];
  private buffer: Buffered[] = [];
  /** Estimated server tick = offset + local seconds * tickRate. */
  private clockOffset: number | null = null;
  private renderTick = 0;
  private readonly tickRate: number;
  private serverAlive = true;
  private lastMatchJson = '';

  constructor(
    container: HTMLElement,
    match: MatchInfo,
    private readonly myId: string,
  ) {
    const map = loadMap(match.mapId);
    super(container, map, match.tickRate);
    this.tickRate = match.tickRate;
    const bomb = match.settings.mode === 'bomb';
    this.world = createWorld({ map, content: SIM_CONTENT, tickRate: match.tickRate, dummies: false, rules: { respawn: !bomb } });
    const team = useNet.getState().room?.players.find((p) => p.id === myId)?.team ?? 'attack';
    this.player = spawnPlayer(this.world, myId, bomb ? DEFAULT_SIDEARM : HORNET_AR.id, team);
    this.ready();
    net.onSnapshot((s) => this.inbox.push(s));
  }

  buy(itemId: string): void {
    net.send({ t: 'buy', itemId });
  }

  protected override weaponOf(id: string): string | null {
    if (id === this.myId) return this.player.weapon.defId;
    return this.buffer.at(-1)?.players.get(id)?.weaponId ?? null;
  }

  protected override currentTick(): number {
    return this.serverTickNow();
  }

  private spectateIndex = 0;
  private lastHumanoids: HumanoidState[] = [];

  protected override spectateTarget(): HumanoidState | null {
    const allies = this.lastHumanoids.filter((h) => h.palette === 'ally' && h.alive).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (allies.length === 0) return null;
    return allies[this.spectateIndex % allies.length]!;
  }

  override dispose(): void {
    net.onSnapshot(null);
    super.dispose();
  }

  private serverTickNow(): number {
    return (this.clockOffset ?? 0) + (performance.now() / 1000) * this.tickRate;
  }

  private receive(s: Snapshot): void {
    const sample = s.tick - (performance.now() / 1000) * this.tickRate;
    if (this.clockOffset === null || Math.abs(sample - this.clockOffset) > 30) this.clockOffset = sample;
    else this.clockOffset += (sample - this.clockOffset) * 0.05;

    this.buffer.push({ tick: s.tick, players: new Map(s.players.map((p) => [p.id, p])) });
    while (this.buffer.length > 2 && this.buffer[0]!.tick < s.tick - this.tickRate) this.buffer.shift();

    this.world.match = s.match;
    if (s.you) this.reconcile(s.you, s.ack);
    for (const e of s.events) {
      const own = 'playerId' in e ? e.playerId === this.myId : 'shooterId' in e ? e.shooterId === this.myId : false;
      if (own && PREDICTED.has(e.type)) continue;
      this.present(e);
    }
    this.syncMatch(s);
  }

  /** Server state wins; then replay inputs the server hasn't processed yet. */
  private reconcile(you: PlayerState, ack: number): void {
    const p = this.player;
    const before = new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z);
    const authoritative = structuredClone(you);
    Object.assign(p, authoritative);
    this.serverAlive = authoritative.alive;
    this.pending = this.pending.filter((x) => x.seq > ack);
    if (p.alive) {
      const saved = this.world.events;
      for (const { input } of this.pending) {
        this.world.events = [];
        stepPlayer(this.world, p, input);
      }
      this.world.events = saved;
    }
    const error = before.sub(new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z));
    if (error.length() < SNAP_DISTANCE) this.correction.add(error);
    else this.correction.set(0, 0, 0);
  }

  private prevFire = false;

  protected step(input: PlayerInput): SimEvent[] {
    for (const s of this.inbox.splice(0)) this.receive(s);
    if (this.clockOffset === null) return [];
    // While spectating, a click switches to the next teammate.
    if (!this.player.alive && input.fire && !this.prevFire) this.spectateIndex++;
    this.prevFire = input.fire;
    const seq = this.seq++;
    net.send({ t: 'input', seq, viewTick: this.renderTick, input });
    if (!this.player.alive || !this.serverAlive) return [];
    this.pending.push({ seq, input });
    if (this.pending.length > 120) this.pending.shift();
    this.world.events = [];
    stepPlayer(this.world, this.player, input);
    return this.world.events.filter((e) => PREDICTED.has(e.type));
  }

  protected humanoidStates(): HumanoidState[] {
    this.renderTick = this.serverTickNow() - INTERP_DELAY_SECONDS * this.tickRate;
    const rt = this.renderTick;
    const buf = this.buffer;
    if (buf.length === 0) return [];
    let a = buf[0]!;
    let b = buf[buf.length - 1]!;
    for (let i = 0; i < buf.length - 1; i++) {
      if (buf[i]!.tick <= rt && buf[i + 1]!.tick >= rt) {
        a = buf[i]!;
        b = buf[i + 1]!;
        break;
      }
    }
    if (rt >= b.tick) a = b;
    const t = b.tick === a.tick ? 1 : Math.min(1, Math.max(0, (rt - a.tick) / (b.tick - a.tick)));
    const out: HumanoidState[] = [];
    const roster = useNet.getState().room?.players ?? [];
    for (const [id, pb] of b.players) {
      const pa = a.players.get(id) ?? pb;
      const ally = pb.team === this.player.team;
      out.push({
        id,
        x: pa.pos.x + (pb.pos.x - pa.pos.x) * t,
        y: pa.pos.y + (pb.pos.y - pa.pos.y) * t,
        z: pa.pos.z + (pb.pos.z - pa.pos.z) * t,
        yaw: lerpAngle(pa.yaw, pb.yaw, t),
        pitch: pa.pitch + (pb.pitch - pa.pitch) * t,
        crouching: t < 0.5 ? pa.crouching : pb.crouching,
        alive: t < 0.5 ? pa.alive : pb.alive,
        palette: ally ? 'ally' : 'enemy',
        label: ally ? roster.find((r) => r.id === id)?.name : undefined,
        hasBomb: pb.hasBomb,
      });
    }
    this.lastHumanoids = out;
    return out;
  }

  protected describe(id: string): { name: string; side: Side } {
    if (id === this.myId) return { name: 'You', side: 'self' };
    const r = useNet.getState().room?.players.find((p) => p.id === id);
    const team: TeamId | undefined = r?.team;
    return { name: r?.name ?? 'Unknown', side: team === this.player.team ? 'ally' : 'enemy' };
  }

  private syncMatch(s: Snapshot): void {
    const m = s.match;
    // The client keeps the server's match state so prediction applies the same rules (buy-phase freeze).
    this.world.match = m;
    if (!m) return;
    let hud: MatchHud;
    if (m.mode === 'tdm') {
      hud = {
        mode: 'tdm',
        myTeam: this.player.team,
        scores: m.scores,
        scoreLimit: m.scoreLimit,
        secondsLeft: Math.ceil(ticksLeft(m, s.tick) / this.tickRate),
        phase: m.phase,
        winner: m.winner,
        stats: m.stats,
      };
    } else {
      hud = {
        mode: 'bomb',
        myTeam: this.player.team,
        scores: m.scores,
        roundsToWin: m.roundsToWin,
        round: m.round,
        phase: m.phase,
        secondsLeft: Math.ceil(phaseTicksLeft(m, s.tick) / this.tickRate),
        bomb: m.bomb.state,
        siteLabel: m.bomb.siteLabel,
        winner: m.winner,
        lastRound: m.lastRound,
        stats: m.stats,
        money: m.money,
      };
    }
    // Only touch React when something visible changed (score, clock second, phase).
    const json = JSON.stringify(hud);
    if (json === this.lastMatchJson) return;
    this.lastMatchJson = json;
    useHud.setState({ match: hud });
  }
}
