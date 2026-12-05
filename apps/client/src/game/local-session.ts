import { createWorld, spawnPlayer, stepWorld, type PlayerInput, type PlayerState, type SimEvent, type SimWorld } from '@pixelstrike/sim';
import { HORNET_AR, SIM_CONTENT } from '@pixelstrike/content';
import type { HumanoidState } from '../render/humanoids';
import type { Side } from '../stores/hud';
import { BaseSession, loadMap } from './base-session';

const LOCAL_ID = 'local';

/** Offline practice: the whole world is simulated in the browser. */
export class LocalSession extends BaseSession {
  readonly world: SimWorld;
  readonly player: PlayerState;
  private prevDummies = new Map<string, { x: number; y: number; z: number }>();

  constructor(container: HTMLElement, mapId = 'test_range') {
    const map = loadMap(mapId);
    super(container, map, 60);
    this.world = createWorld({ map, content: SIM_CONTENT, seed: 1337 });
    this.player = spawnPlayer(this.world, LOCAL_ID, HORNET_AR.id);
    this.ready();
  }

  protected step(input: PlayerInput): SimEvent[] {
    this.prevDummies.clear();
    for (const d of this.world.dummies) this.prevDummies.set(d.id, { ...d.pos });
    return stepWorld(this.world, new Map([[LOCAL_ID, input]]));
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
