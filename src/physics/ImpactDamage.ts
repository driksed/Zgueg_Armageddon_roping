import { PHYSICS } from "../config";
import type { Vec2 } from "../core/math";
import { WA_REFERENCE } from "./WaReference";

export type ImpactSurface = "landing" | "wall" | "ceiling";

export interface ImpactDamageResult {
  damage: number;
  referenceSpeed: number;
  surface: ImpactSurface;
}

export const classifyImpactSurface = (impactNormal: Vec2): ImpactSurface =>
  impactNormal.y <= -PHYSICS.minimumSupportUpDot
    ? "landing"
    : impactNormal.y >= PHYSICS.minimumSupportUpDot
      ? "ceiling"
      : "wall";

export const resolveImpactDamage = (
  verticalSpeed: number,
  impactNormal: Vec2,
  motionScale: number,
  fallDamageSetting: number = PHYSICS.fallDamageSchemeValue,
): ImpactDamageResult => {
  const referenceSpeed = Math.max(0, verticalSpeed) /
    Math.max(0.01, motionScale);
  const speedPerTick = referenceSpeed / WA_REFERENCE.tickRate;
  const coefficient = (fallDamageSetting * 50) % 256;
  const surface = classifyImpactSurface(impactNormal);
  const damage =
    coefficient === 0 ||
    surface !== "landing" ||
    speedPerTick < WA_REFERENCE.fallImpactThresholdPerTick
      ? 0
      : Math.max(
          0,
          Math.trunc(
            ((speedPerTick - WA_REFERENCE.fallImpactThresholdPerTick +
              WA_REFERENCE.fallDamageFixedPointEpsilon) *
              coefficient +
              18) /
              18,
          ),
        );
  return {
    damage,
    referenceSpeed,
    surface,
  };
};
