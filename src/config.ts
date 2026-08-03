export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;

export const SIMULATION_HZ = WA_REFERENCE.tickRate;
export const FIXED_STEP = 1 / SIMULATION_HZ;
export const MAX_FRAME_TIME = 0.1;

export const PHYSICS = {
  gravity:
    WA_REFERENCE.gravityPerTickSquared * WA_REFERENCE.tickRate ** 2,
  groundAcceleration: 1_150,
  groundMaxSpeed: 145,
  groundFriction: 1_250,
  airControl: 180,
  maxFallSpeed:
    WA_REFERENCE.wormMaxSpeedPerTick * WA_REFERENCE.tickRate,
  playerRadius: 12,
  wormMaskWidth: 9,
  wormMaskHeight: 16,
  wormCollisionRadius: 8,
  walkMaxPixelClimb: 14,
  walkMaxPixelDrop: 13,
  initialHealth: WA_REFERENCE.roperInitialHealth,
  ropeRange: 430,
  ropeMinLength: 42,
  ropeMaxLength: 430,
  ropeLengthSpeed: 125,
  ropeAcceleration: 1_050,
  wormMaxSpeed:
    WA_REFERENCE.wormMaxSpeedPerTick * WA_REFERENCE.tickRate,
  ropeMaxSpeed:
    WA_REFERENCE.ropeMaxSpeedPerTick * WA_REFERENCE.tickRate,
  ropeDrag: 0.035,
  projectileGravity:
    WA_REFERENCE.gravityPerTickSquared * WA_REFERENCE.tickRate ** 2,
  projectileMinSpeed: 60,
  projectileMaxSpeed: 720,
  projectileChargeTime: 1.15,
  projectileRadius: 3,
  grenadeGravity:
    WA_REFERENCE.gravityPerTickSquared * WA_REFERENCE.tickRate ** 2,
  grenadeMinSpeed: 170,
  grenadeMaxSpeed: 520,
  grenadeRadius: 5,
  grenadeRestitution: 0.48,
  grenadeTangentRetention: 0.82,
  grenadeExplosionRadius: WA_REFERENCE.roperExplosionRadius,
  grenadeCraterRadius: WA_REFERENCE.roperCraterDiameter / 2,
  grenadeExplosionImpulse: 520,
  grenadeExplosionDamage: WA_REFERENCE.roperExplosionDamage,
  parachuteAutoOpenDelay: 0.4,
  parachuteGravityScale: 0.16,
  parachuteMaxFallSpeed: 115,
  parachuteHorizontalAcceleration: 330,
  parachuteHorizontalDrag: 1.4,
  turnCountdown: 3,
  windMaxAcceleration: 115,
  explosionRadius: WA_REFERENCE.roperExplosionRadius,
  explosionCraterRadius: WA_REFERENCE.roperCraterDiameter / 2,
  explosionImpulse: 570,
  explosionDamage: WA_REFERENCE.roperExplosionDamage,
  jumpForwardSpeed: 125,
  jumpUpSpeed: 300,
  backJumpSpeed: 105,
  backJumpUpSpeed: 330,
  backflipSpeed: 135,
  backflipUpSpeed: 430,
  backflipWindow: 0.3,
  backflipAngularSpeed: 10.5,
  minimumSupportUpDot: 0.25,
  impactSlideSpeed: 500,
  impactDamageSafeSpeed:
    WA_REFERENCE.fallImpactThresholdPerTick * WA_REFERENCE.tickRate,
  impactDamageFullSpeed:
    WA_REFERENCE.wormMaxSpeedPerTick * WA_REFERENCE.tickRate,
  fallDamageSchemeValue: WA_REFERENCE.standardFallDamageSchemeValue,
  explosionFallDamage: false,
  impactDamageRearmTime: 0.05,
  impactSettleHoldTime: 0.25,
  slideStopSpeed: 12,
  explosionSlideImpulse: 40,
  terrainVelocityRetention50Hz: WA_REFERENCE.terrainVelocityRetention,
  ropeTerrainRestitution: WA_REFERENCE.ropeTerrainRestitution,
  ropeRepeatedBounceBudgetMultiplier: 0.75,
  ropeBounceMinImpactSpeed: 12,
  ropeActiveMinLength: 6,
} as const;

export const DEFAULT_SEED = 0x5a6e67;
export const WATER_DEPTH = 96;
import { WA_REFERENCE } from "./physics/WaReference";
