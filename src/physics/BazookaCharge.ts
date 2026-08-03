import { PHYSICS } from "../config";
import { clamp } from "../core/math";

export const resolveBazookaMuzzleSpeed = (
  chargeRatio: number,
  motionScale = 1,
): number => {
  const ratio = clamp(chargeRatio, 0, 1);
  const curved = ratio * ratio * (3 - 2 * ratio);
  return (
    (PHYSICS.projectileMinSpeed +
      (PHYSICS.projectileMaxSpeed - PHYSICS.projectileMinSpeed) * curved) *
    motionScale
  );
};
