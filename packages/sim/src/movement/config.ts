/** Movement tuning, in metres and seconds. Every value is data so it can be tuned live in the practice range. */
export interface MovementConfig {
  radius: number;
  standHeight: number;
  crouchHeight: number;
  standEye: number;
  crouchEye: number;
  runSpeed: number;
  sprintSpeed: number;
  walkSpeed: number;
  crouchSpeed: number;
  groundAccel: number;
  airAccel: number;
  /** Max speed gained per air-strafe; keeps air control without bunny-hop speed gain. */
  airWishCap: number;
  maxAirSpeed: number;
  friction: number;
  stopSpeed: number;
  gravity: number;
  jumpVelocity: number;
  maxFallSpeed: number;
  stepHeight: number;
  /** Distance between running footstep sounds. Walking and crouching are silent. */
  stepLength: number;
  /** Landing faster than this (m/s) hurts. */
  fallDamageSpeed: number;
  fallDamagePerSpeed: number;
}

export const DEFAULT_MOVEMENT: MovementConfig = {
  radius: 0.3,
  standHeight: 1.8,
  crouchHeight: 1.2,
  standEye: 1.62,
  crouchEye: 1.02,
  runSpeed: 5.4,
  sprintSpeed: 7.0,
  walkSpeed: 2.9,
  crouchSpeed: 2.4,
  groundAccel: 10,
  airAccel: 1.5,
  airWishCap: 0.8,
  maxAirSpeed: 7.5,
  friction: 6,
  stopSpeed: 1.5,
  gravity: 20,
  jumpVelocity: 6.6,
  maxFallSpeed: 40,
  stepHeight: 0.45,
  stepLength: 2.1,
  fallDamageSpeed: 11.5,
  fallDamagePerSpeed: 8,
};
