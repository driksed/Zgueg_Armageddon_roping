import type { Vec2 } from "../core/math";
import type { RoperViolation } from "../gameplay/rules";
import type { PlayableGameModeId } from "../modes/ModeDefinition";
import type { ImpactSurface } from "../physics/ImpactDamage";

export type Tool = "rope" | "bazooka" | "grenade" | "parachute";
export type Weapon = "bazooka" | "grenade";
export type GrenadeFuse = 1 | 2 | 3 | 4 | 5;

export interface TeamInventory {
  bazooka: number;
  grenade: number;
}
export type TurnPhase =
  | "countdown"
  | "active"
  | "retreat"
  | "settling"
  | "success"
  | "failure";

export interface SimulationLayout {
  mode: PlayableGameModeId;
  playerSpawns: readonly Vec2[];
  targetPosition: Vec2 | null;
  cratePositions: readonly Vec2[];
}

export interface InputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  usePressed: boolean;
  useReleased: boolean;
  alternatePressed: boolean;
  alternateReleased: boolean;
  selectToolPressed: Tool | null;
  grenadeFusePressed: GrenadeFuse | null;
  restartPressed: boolean;
  backJumpPressed: boolean;
}

export type AirAction = "none" | "jump" | "back-jump" | "backflip";
export type MobilityState = "airborne" | "grounded" | "sliding" | "roping";
export type SlideCause = "none" | "impact" | "explosion";

export interface PlayerState {
  id: 0 | 1;
  name: string;
  position: Vec2;
  velocity: Vec2;
  radius: number;
  facing: -1 | 1;
  grounded: boolean;
  health: number;
  airAction: AirAction;
  rotation: number;
  supportNormal: Vec2 | null;
  mobility: MobilityState;
  slideCause: SlideCause;
  lastImpactSpeed: number;
  lastImpactNormal: Vec2 | null;
  lastImpactDamage: number;
  parachuteArmed: boolean;
  parachuteDeployed: boolean;
  parachuteFallTime: number;
}

export interface RopeState {
  attached: boolean;
  anchor: Vec2;
  pivots: Vec2[];
  length: number;
  aimElevation: number;
}

interface BaseProjectileState {
  kind: Weapon;
  sourcePlayer: 0 | 1;
  position: Vec2;
  velocity: Vec2;
  age: number;
  legal: boolean;
  violations: RoperViolation[];
}

export interface BazookaProjectileState extends BaseProjectileState {
  kind: "bazooka";
}

export interface GrenadeProjectileState extends BaseProjectileState {
  kind: "grenade";
  fuseRemaining: number;
  bounceCount: number;
}

export type ProjectileState =
  | BazookaProjectileState
  | GrenadeProjectileState;

export interface ExplosionState {
  source: Weapon;
  position: Vec2;
  radius: number;
  age: number;
  duration: number;
}

export type SimulationEvent =
  | { type: "rope-attached" }
  | { type: "rope-detached" }
  | {
      type: "rope-bounced";
      position: Vec2;
      normal: Vec2;
      speed: number;
      outgoingSpeed: number;
      strong: boolean;
    }
  | { type: "crate-collected" }
  | { type: "shot-fired"; legal: boolean; violations: RoperViolation[] }
  | {
      type: "explosion";
      position: Vec2;
      radius: number;
      craterRadius: number;
      destructive: boolean;
    }
  | { type: "splash"; position: Vec2 }
  | { type: "jump"; style: Exclude<AirAction, "none"> }
  | { type: "landed" }
  | { type: "target-hit"; legal: boolean }
  | { type: "result"; phase: "success" | "failure" }
  | { type: "turn-started"; player: 0 | 1; turn: number }
  | { type: "turn-ended"; player: 0 | 1 }
  | { type: "parachute-opened"; player: 0 | 1 }
  | { type: "parachute-closed"; player: 0 | 1 }
  | { type: "grenade-bounced"; speed: number }
  | { type: "grenade-fuse-changed"; fuse: GrenadeFuse }
  | {
      type: "impact-damage";
      player: 0 | 1;
      damage: number;
      speed: number;
      referenceSpeed: number;
      surface: ImpactSurface;
      projectedByExplosion: boolean;
    }
  | {
      type: "health-damaged";
      player: 0 | 1;
      damage: number;
      source: "fall" | "bazooka" | "grenade" | "penalty";
    }
  | { type: "restart" };

export const EMPTY_INPUT: InputFrame = {
  left: false,
  right: false,
  up: false,
  down: false,
  usePressed: false,
  useReleased: false,
  alternatePressed: false,
  alternateReleased: false,
  selectToolPressed: null,
  grenadeFusePressed: null,
  restartPressed: false,
  backJumpPressed: false,
};
