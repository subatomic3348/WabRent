import type { WeaponClass } from '@pixelstrike/sim';

const GUN_PROFILES: Record<WeaponClass, { gain: number; bright: number; thump: number; length: number }> = {
  pistol: { gain: 0.4, bright: 6200, thump: 190, length: 0.12 },
  smg: { gain: 0.38, bright: 6800, thump: 170, length: 0.1 },
  shotgun: { gain: 0.75, bright: 3200, thump: 85, length: 0.3 },
  rifle: { gain: 0.55, bright: 5200, thump: 140, length: 0.16 },
  sniper: { gain: 0.9, bright: 4200, thump: 75, length: 0.35 },
};

/**
 * Procedural sound effects built from Web Audio oscillators and noise. Original by construction,
 * so there are no licences to track; recorded assets can replace any voice later.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.7;
  private stepFlip = false;
  private listener = { x: 0, z: 0, yaw: 0 };

  /** Camera position and facing, for placing other players' sounds. */
  setListener(x: number, z: number, yaw: number): void {
    this.listener = { x, z, yaw };
  }

  /** Output node for a sound: plain for your own sounds, distance-faded and panned for others'. */
  private out(at?: { x: number; z: number }): AudioNode | null {
    const { ctx, master } = this;
    if (!ctx || !master) return null;
    if (!at) return master;
    const dx = at.x - this.listener.x;
    const dz = at.z - this.listener.z;
    const dist = Math.hypot(dx, dz);
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, 1 - dist / 45) ** 1.6;
    const pan = ctx.createStereoPanner();
    // Project onto the listener's right vector (yaw 0 faces -Z, right is +X).
    const right = dx * Math.cos(this.listener.yaw) - dz * Math.sin(this.listener.yaw);
    pan.pan.value = dist > 0.01 ? Math.max(-0.9, Math.min(0.9, right / Math.max(dist, 1))) : 0;
    gain.connect(pan).connect(master);
    return gain;
  }

  /** Must be called from a user gesture (the Play click) to satisfy autoplay rules. */
  resume(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return; // Audio unavailable (sandboxed frame, old browser): play silently.
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        data[i] = (seed / 0x7fffffff) * 2 - 1;
      }
    }
    this.ctx.resume().catch(() => {});
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }

  private noiseBurst(opts: {
    pos?: { x: number; z: number };
    at?: number;
    duration: number;
    gain: number;
    filter: BiquadFilterType;
    freq: number;
    q?: number;
    freqEnd?: number;
  }): void {
    const { ctx, noise } = this;
    const dest = this.out(opts.pos);
    if (!ctx || !dest || !noise) return;
    const t = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = opts.filter;
    f.frequency.setValueAtTime(opts.freq, t);
    if (opts.freqEnd) f.frequency.exponentialRampToValueAtTime(opts.freqEnd, t + opts.duration);
    f.Q.value = opts.q ?? 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5, opts.duration + 0.05);
  }

  private tone(opts: {
    pos?: { x: number; z: number };
    at?: number;
    freq: number;
    freqEnd?: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
  }): void {
    const { ctx } = this;
    const dest = this.out(opts.pos);
    if (!ctx || !dest) return;
    const t = ctx.currentTime + (opts.at ?? 0);
    const o = ctx.createOscillator();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(opts.freq, t);
    if (opts.freqEnd) o.frequency.exponentialRampToValueAtTime(opts.freqEnd, t + opts.duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + opts.duration + 0.02);
  }

  /** Each weapon class has its own report so players can tell what is shooting at them. */
  gunshot(pos?: { x: number; z: number }, cls: WeaponClass = 'rifle'): void {
    const jitter = 1 + (Math.random() - 0.5) * 0.08;
    const p = GUN_PROFILES[cls];
    this.noiseBurst({ pos, duration: p.length, gain: p.gain, filter: 'lowpass', freq: p.bright * jitter, freqEnd: 700 });
    this.noiseBurst({ pos, duration: 0.05, gain: p.gain * 0.6, filter: 'highpass', freq: 2500 });
    this.tone({ pos, freq: p.thump * jitter, freqEnd: 40, duration: p.length * 0.7, gain: p.gain * 1.1, type: 'triangle' });
    if (cls === 'sniper') this.noiseBurst({ pos, at: 0.08, duration: 0.5, gain: 0.12, filter: 'lowpass', freq: 900, freqEnd: 200 });
  }

  equip(): void {
    this.noiseBurst({ duration: 0.05, gain: 0.2, filter: 'bandpass', freq: 2000, q: 3 });
    this.noiseBurst({ at: 0.12, duration: 0.04, gain: 0.25, filter: 'bandpass', freq: 1300, q: 3 });
  }

  buy(): void {
    this.tone({ freq: 990, duration: 0.06, gain: 0.1, type: 'square' });
    this.tone({ at: 0.06, freq: 1480, duration: 0.1, gain: 0.1, type: 'square' });
  }

  denied(): void {
    this.tone({ freq: 180, duration: 0.12, gain: 0.12, type: 'square' });
  }

  /** Planting or defusing: keypad presses, audible to everyone nearby. */
  actionTick(pos?: { x: number; z: number }): void {
    this.tone({ pos, freq: 1250 + Math.random() * 400, duration: 0.05, gain: 0.12, type: 'square' });
  }

  bombBeep(pos: { x: number; z: number }, urgent: boolean): void {
    this.tone({ pos, freq: urgent ? 1900 : 1500, duration: 0.09, gain: 0.35, type: 'square' });
  }

  bombPickup(): void {
    this.tone({ freq: 520, duration: 0.08, gain: 0.15, type: 'triangle' });
    this.tone({ at: 0.08, freq: 780, duration: 0.1, gain: 0.15, type: 'triangle' });
  }

  explosion(pos: { x: number; z: number }): void {
    this.noiseBurst({ pos, duration: 2.2, gain: 1.4, filter: 'lowpass', freq: 2400, freqEnd: 80 });
    this.tone({ pos, freq: 70, freqEnd: 25, duration: 1.6, gain: 1.2, type: 'sine' });
  }

  /** Short stinger: rising for good news, falling for bad. */
  stinger(good: boolean): void {
    const notes = good ? [523, 659, 784] : [523, 415, 330];
    notes.forEach((f, i) => this.tone({ at: i * 0.11, freq: f, duration: 0.22, gain: 0.14, type: 'square' }));
  }

  dryFire(): void {
    this.noiseBurst({ duration: 0.03, gain: 0.25, filter: 'bandpass', freq: 3200, q: 4 });
  }

  reload(duration: number): void {
    this.noiseBurst({ at: 0.05, duration: 0.04, gain: 0.3, filter: 'bandpass', freq: 1800, q: 3 });
    this.noiseBurst({ at: duration * 0.45, duration: 0.05, gain: 0.3, filter: 'bandpass', freq: 1200, q: 3 });
    this.noiseBurst({ at: duration * 0.85, duration: 0.04, gain: 0.35, filter: 'bandpass', freq: 2600, q: 4 });
  }

  footstep(pos?: { x: number; z: number }): void {
    this.stepFlip = !this.stepFlip;
    // Other players' steps are louder than your own so they can be heard through the map.
    const k = pos ? 1.6 : 1;
    this.noiseBurst({ pos, duration: 0.07, gain: 0.22 * k, filter: 'lowpass', freq: this.stepFlip ? 700 : 560 });
    this.tone({ pos, freq: this.stepFlip ? 90 : 80, duration: 0.05, gain: 0.12 * k });
  }

  jump(): void {
    this.noiseBurst({ duration: 0.12, gain: 0.08, filter: 'bandpass', freq: 900, freqEnd: 1600, q: 1 });
  }

  land(speed: number): void {
    const k = Math.min(1, speed / 12);
    this.noiseBurst({ duration: 0.1, gain: 0.15 + 0.25 * k, filter: 'lowpass', freq: 500 });
    this.tone({ freq: 70, freqEnd: 40, duration: 0.1, gain: 0.2 + 0.3 * k });
  }

  hit(kind: 'hit' | 'head' | 'kill'): void {
    if (kind === 'head') {
      this.tone({ freq: 1600, duration: 0.08, gain: 0.18, type: 'square' });
      this.tone({ at: 0.04, freq: 2400, duration: 0.1, gain: 0.12, type: 'square' });
    } else {
      this.tone({ freq: 1150, duration: 0.05, gain: 0.14, type: 'square' });
    }
    if (kind === 'kill') {
      this.tone({ at: 0.06, freq: 880, duration: 0.09, gain: 0.14, type: 'square' });
      this.tone({ at: 0.13, freq: 660, duration: 0.14, gain: 0.14, type: 'square' });
    }
  }

  hurt(): void {
    this.tone({ freq: 220, freqEnd: 110, duration: 0.18, gain: 0.25, type: 'sawtooth' });
  }

  uiClick(): void {
    this.tone({ freq: 660, duration: 0.04, gain: 0.08, type: 'square' });
  }
}
