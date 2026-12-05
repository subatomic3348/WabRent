/** One tick of player intent. This is the only thing a client ever sends about its own player. */
export interface PlayerInput {
  /** Strafe axis, -1 (left) to 1 (right). */
  moveX: number;
  /** Forward axis, -1 (back) to 1 (forward). */
  moveZ: number;
  /** Absolute view angles in radians. */
  yaw: number;
  pitch: number;
  jump: boolean;
  crouch: boolean;
  sprint: boolean;
  walk: boolean;
  fire: boolean;
  reload: boolean;
  /** Hold to scope with a scoped weapon. */
  aim: boolean;
  /** Hold to plant or defuse the bomb. */
  use: boolean;
  /** Weapon slot to switch to this tick: 1 primary, 2 secondary, 0 no change. */
  slot: 0 | 1 | 2;
}

export const emptyInput = (yaw = 0, pitch = 0): PlayerInput => ({
  moveX: 0,
  moveZ: 0,
  yaw,
  pitch,
  jump: false,
  crouch: false,
  sprint: false,
  walk: false,
  fire: false,
  reload: false,
  aim: false,
  use: false,
  slot: 0,
});
