import { clamp, DEG, emptyInput, MAX_PITCH, type PlayerInput } from '@pixelstrike/sim';

/** Default bindings (KeyboardEvent.code). Rebinding UI comes later; the table is the single source. */
export const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  crouch: ['KeyC'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  walk: ['AltLeft', 'KeyX'],
  reload: ['KeyR'],
  use: ['KeyE'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  buyMenu: ['KeyB'],
} as const;

type Action = keyof typeof BINDINGS;
const ACTION_BY_CODE = new Map<string, Action>();
for (const [action, codes] of Object.entries(BINDINGS) as [Action, readonly string[]][]) {
  for (const c of codes) ACTION_BY_CODE.set(c, action);
}

export interface InputOptions {
  getSensitivity: () => number;
  getInvertY: () => boolean;
  onLockChange: (locked: boolean) => void;
  /** Buy menu key pressed (handled outside the sim). */
  onBuyMenu?: () => void;
}

/**
 * Keyboard + mouse to PlayerInput. View angles update on every mouse event (no input latency);
 * button presses shorter than one tick are latched so they are never lost.
 */
export class InputController {
  yaw = 0;
  pitch = 0;
  locked = false;
  private held = new Set<Action>();
  private fireHeld = false;
  private aimHeld = false;
  private latched = { jump: false, fire: false, reload: false, use: false };
  private slot: 0 | 1 | 2 = 0;

  constructor(
    private readonly target: HTMLElement,
    private readonly opts: InputOptions,
  ) {
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
  }

  async requestLock(): Promise<boolean> {
    try {
      await this.target.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await this.target.requestPointerLock();
      } catch {
        return false;
      }
    }
    return true;
  }

  setView(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  /** Builds this tick's input and clears latched presses. */
  sample(): PlayerInput {
    const h = this.held;
    const input = emptyInput(this.yaw, this.pitch);
    if (!this.locked) return input;
    input.moveZ = (h.has('forward') ? 1 : 0) - (h.has('back') ? 1 : 0);
    input.moveX = (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0);
    input.jump = h.has('jump') || this.latched.jump;
    input.crouch = h.has('crouch');
    input.sprint = h.has('sprint');
    input.walk = h.has('walk');
    input.fire = this.fireHeld || this.latched.fire;
    input.reload = h.has('reload') || this.latched.reload;
    input.aim = this.aimHeld;
    input.use = h.has('use') || this.latched.use;
    input.slot = this.slot;
    this.latched = { jump: false, fire: false, reload: false, use: false };
    this.slot = 0;
    return input;
  }

  dispose(): void {
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    if (document.pointerLockElement === this.target) document.exitPointerLock();
  }

  private onLockChange = () => {
    this.locked = document.pointerLockElement === this.target;
    if (!this.locked) this.releaseAll();
    this.opts.onLockChange(this.locked);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.locked) return;
    const k = this.opts.getSensitivity() * 0.022 * DEG;
    this.yaw -= e.movementX * k;
    this.pitch -= e.movementY * k * (this.opts.getInvertY() ? -1 : 1);
    this.pitch = clamp(this.pitch, -MAX_PITCH, MAX_PITCH);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (!this.locked) return;
    if (e.button === 2) {
      this.aimHeld = true;
      return;
    }
    if (e.button !== 0) return;
    this.fireHeld = true;
    this.latched.fire = true;
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.fireHeld = false;
    if (e.button === 2) this.aimHeld = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.locked) e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.locked) return;
    const action = ACTION_BY_CODE.get(e.code);
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (action === 'buyMenu') {
      this.opts.onBuyMenu?.();
      return;
    }
    if (action === 'slot1') this.slot = 1;
    if (action === 'slot2') this.slot = 2;
    this.held.add(action);
    if (action === 'jump') this.latched.jump = true;
    if (action === 'reload') this.latched.reload = true;
    if (action === 'use') this.latched.use = true;
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const action = ACTION_BY_CODE.get(e.code);
    if (action) this.held.delete(action);
  };

  private releaseAll = () => {
    this.held.clear();
    this.fireHeld = false;
    this.aimHeld = false;
  };
}
