import type { SeenTarget, SimWorld } from '@pixelstrike/sim';

interface Frame {
  tick: number;
  players: Map<string, SeenTarget>;
}

/**
 * Ring buffer of where every player was after each tick, used to rewind targets to what a
 * shooter saw on their screen (lag compensation).
 */
export class LagHistory {
  private frames: (Frame | undefined)[];

  constructor(private readonly size = 64) {
    this.frames = new Array(size);
  }

  record(world: SimWorld): void {
    const players = new Map<string, SeenTarget>();
    for (const p of world.players) players.set(p.id, { pos: { ...p.pos }, crouching: p.crouching, alive: p.alive });
    this.frames[world.tick % this.size] = { tick: world.tick, players };
  }

  private frame(tick: number): Frame | undefined {
    const f = this.frames[((tick % this.size) + this.size) % this.size];
    return f && f.tick === tick ? f : undefined;
  }

  /** Target state at a fractional tick, interpolated between the two recorded ticks around it. */
  sample(id: string, tick: number): SeenTarget | null {
    const t0 = Math.floor(tick);
    const a = this.frame(t0)?.players.get(id);
    const b = this.frame(t0 + 1)?.players.get(id);
    if (!a) return b ?? null;
    if (!b) return a;
    const k = tick - t0;
    return {
      pos: { x: a.pos.x + (b.pos.x - a.pos.x) * k, y: a.pos.y + (b.pos.y - a.pos.y) * k, z: a.pos.z + (b.pos.z - a.pos.z) * k },
      crouching: k < 0.5 ? a.crouching : b.crouching,
      alive: a.alive && b.alive,
    };
  }
}
