import { describe, expect, it } from "vitest";
import { resolveExplosionDamage } from "./ExplosionDamage";

describe("resolveExplosionDamage", () => {
  it("matches the power-2 maximum on a direct projectile hit", () => {
    expect(resolveExplosionDamage(11, 8, 3, 45, 45)).toEqual({
      damage: 45,
      force: 1,
    });
  });

  it("decreases with distance and reaches zero outside the blast", () => {
    expect(resolveExplosionDamage(33.5, 8, 3, 45, 45).damage).toBe(23);
    expect(resolveExplosionDamage(56, 8, 3, 45, 45).damage).toBe(0);
    expect(resolveExplosionDamage(80, 8, 3, 45, 45).damage).toBe(0);
  });
});
