import {
  buyItem,
  createBombMatch,
  createWeaponState,
  createWorld,
  phaseTicksLeft,
  spawnPlayer,
  stepWorld,
  type PlayerInput,
  type PlayerState,
  type SimEvent,
  type SimWorld,
} from '@pixelstrike/sim';
import { DEFAULT_SIDEARM, HORNET_AR, SIM_CONTENT, WEAPONS } from '@pixelstrike/content';
import { useHud } from '../stores/hud';
import type { HumanoidState } from '../render/humanoids';
import type { Side } from '../stores/hud';
import { BaseSession, loadMap } from './base-session';

const LOCAL_ID = 'local';

export type PracticeKind = 'range' | 'bomb_drill';

/**
 * Offline play: the whole world is simulated in the browser.
 * - range: the test range with targets; every weapon is free from the buy menu.
 * - bomb_drill: solo bomb rounds on Saltworks to learn the map, the economy and the plant.
 */
export class LocalSession extends BaseSession {
  readonly world: SimWorld;
  readonly player: PlayerState;
  private prevDummies = new Map<string, { x: number; y: number; z: number }>();
  private lastHudJson = '';

  constructor(
    container: HTMLElement,
    private readonly kind: PracticeKind = 'range',
  ) {
    const map = loadMap(kind === 'range' ? 'test_range' : 'saltworks');
    super(container, map, 60);
    const drill = kind === 'bomb_drill';
    this.world = createWorld({ map, content: SIM_CONTENT, seed: 1337, dummies: !drill, rules: { respawn: !drill } });
    this.player = spawnPlayer(this.world, LOCAL_ID, drill ? DEFAULT_SIDEARM : HORNET_AR.id, 'attack');
    if (drill) createBombMatch(this.world, { roundsToWin: 13 });
    else this.player.holstered = createWeaponState(WEAPONS.get(DEFAULT_SIDEARM)!);
    this.ready();
  }

  buy(itemId: string): void {
    if (buyItem(this.world, this.player, itemId)) this.audio.denied();
  }

  protected step(input: PlayerInput): SimEvent[] {
    this.prevDummies.clear();
    for (const d of this.world.dummies) this.prevDummies.set(d.id, { ...d.pos });
    const events = stepWorld(this.world, new Map([[LOCAL_ID, input]]));
    this.syncDrillHud();
    return events;
  }

  private syncDrillHud(): void {
    const m = this.world.match;
    if (this.kind !== 'bomb_drill' || m?.mode !== 'bomb') return;
    const hud = {
      mode: 'bomb' as const,
      myTeam: this.player.team,
      scores: m.scores,
      roundsToWin: m.roundsToWin,
      round: m.round,
      phase: m.phase,
      secondsLeft: Math.ceil(phaseTicksLeft(m, this.world.tick) / this.world.tickRate),
      bomb: m.bomb.state,
      siteLabel: m.bomb.siteLabel,
      winner: m.winner,
      lastRound: m.lastRound,
      stats: m.stats,
      money: m.money,
    };
    const json = JSON.stringify(hud);
    if (json === this.lastHudJson) return;
    this.lastHudJson = json;
    useHud.setState({ match: hud });
  }

  protected humanoidStates(alpha: number): HumanoidState[] {
    return this.world.dummies.map((d) => {
      const p = this.prevDummies.get(d.id) ?? d.pos;
      return {
        id: d.id,
        x: p.x + (d.pos.x - p.x) * alpha,
        y: p.y + (d.pos.y - p.y) * alpha,
        z: p.z + (d.pos.z - p.z) * alpha,
        yaw: d.yaw,
        pitch: 0,
        crouching: false,
        alive: d.alive,
        palette: 'dummy',
      };
    });
  }

  protected describe(id: string): { name: string; side: Side } {
    return id === LOCAL_ID ? { name: 'You', side: 'self' } : { name: 'Training dummy', side: 'enemy' };
  }
}
