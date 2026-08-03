import { clamp } from "../core/math";

export const resolveExplosionDamage = (
  centerDistance: number,
  targetRadius: number,
  projectileRadius: number,
  explosionRadius: number,
  maximumDamage: number,
): { damage: number; force: number } => {
  const distance = Math.max(
    0,
    centerDistance - targetRadius - projectileRadius,
  );
  const force = clamp(1 - distance / explosionRadius, 0, 1);
  return {
    damage: Math.round(maximumDamage * force),
    force,
  };
};
