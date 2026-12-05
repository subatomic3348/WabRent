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
});
