/**
 * Fixed-timestep loop: the simulation always advances in whole ticks, rendering happens every
 * animation frame and interpolates between the last two ticks with `alpha`.
 */
export class FixedLoop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private running = false;
  private readonly step: number;

  constructor(
    tickRate: number,
    private readonly onTick: () => void,
    private readonly onFrame: (alpha: number, frameDt: number) => void,
  ) {
    this.step = 1 / tickRate;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.acc = 0;
    const frame = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      this.acc += dt;
      let ticks = 0;
      while (this.acc >= this.step && ticks < 8) {
        this.onTick();
        this.acc -= this.step;
        ticks++;
      }
      if (ticks === 8) this.acc = 0; // fell far behind (tab was hidden): drop the backlog
      this.onFrame(this.acc / this.step, dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
