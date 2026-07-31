import type { Vec2 } from "../core/math";
import type { RoperViolation } from "../gameplay/rules";

export type Tool = "rope" | "bazooka";
export type TurnPhase = "active" | "retreat" | "success" | "failure";

export interface SimulationLayout {
  playerSpawn: Vec2;
  targetPosition: Vec2;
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
  selectRopePressed: boolean;
  selectBazookaPressed: boolean;
  restartPressed: boolean;
}

export interface PlayerState {
  position: Vec2;
  velocity: Vec2;
  radius: number;
  facing: -1 | 1;
  grounded: boolean;
  health: number;
}

export interface RopeState {
  attached: boolean;
  anchor: Vec2;
  pivots: Vec2[];
  length: number;
  aimElevation: number;
}

export interface ProjectileState {
  position: Vec2;
  velocity: Vec2;
  age: number;
  legal: boolean;
  violations: RoperViolation[];
}

export interface ExplosionState {
  position: Vec2;
  age: number;
  duration: number;
}

export type SimulationEvent =
  | { type: "rope-attached" }
  | { type: "rope-detached" }
  | { type: "crate-collected" }
  | { type: "shot-fired"; legal: boolean; violations: RoperViolation[] }
  | {
      type: "explosion";
      position: Vec2;
      radius: number;
      destructive: boolean;
    }
  | { type: "splash"; position: Vec2 }
  | { type: "target-hit"; legal: boolean }
  | { type: "result"; phase: "success" | "failure" }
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
  selectRopePressed: false,
  selectBazookaPressed: false,
  restartPressed: false,
};
