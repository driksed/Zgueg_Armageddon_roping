export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;

export const SIMULATION_HZ = 120;
export const FIXED_STEP = 1 / SIMULATION_HZ;
export const MAX_FRAME_TIME = 0.1;

export const PHYSICS = {
  gravity: 920,
  groundAcceleration: 1_150,
  groundMaxSpeed: 145,
  groundFriction: 1_250,
  airControl: 180,
  maxFallSpeed: 860,
  playerRadius: 12,
  ropeRange: 430,
  ropeMinLength: 42,
  ropeMaxLength: 430,
  ropeLengthSpeed: 125,
  ropeAcceleration: 1_050,
  ropeMaxSpeed: 780,
  ropeDrag: 0.035,
  projectileGravity: 430,
  projectileMinSpeed: 300,
  projectileMaxSpeed: 720,
  projectileChargeTime: 1.15,
  projectileRadius: 3,
  windMaxAcceleration: 115,
  explosionRadius: 82,
  explosionImpulse: 570,
  explosionDamage: 115,
} as const;

export const DEFAULT_SEED = 0x5a6e67;
export const WATER_DEPTH = 96;
