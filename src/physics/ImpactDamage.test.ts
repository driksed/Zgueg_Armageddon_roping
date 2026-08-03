import { describe, expect, it } from "vitest";
import { resolveImpactDamage } from "./ImpactDamage";

describe("resolveImpactDamage", () => {
  it("uses the exact W:A fall-damage formula", () => {
    const normal = { x: 0, y: -1 };
    expect(resolveImpactDamage(399, normal, 1).damage).toBe(0);
    expect(resolveImpactDamage(400, normal, 1).damage).toBe(1);
    expect(resolveImpactDamage(450, normal, 1).damage).toBe(3);
    expect(resolveImpactDamage(800, normal, 1).damage).toBe(23);
    expect(resolveImpactDamage(1_200, normal, 1).damage).toBe(45);
    expect(resolveImpactDamage(1_600, normal, 1).damage).toBe(67);
  });

  it("normalizes impact speed with the motion setting", () => {
    for (const [speed, scale] of [
      [480, 0.6],
      [640, 0.8],
      [800, 1],
      [880, 1.1],
    ] as const) {
      expect(resolveImpactDamage(speed, { x: 0, y: -1 }, scale).damage).toBe(23);
    }
  });

  it("classifies floor, wall and ceiling impacts", () => {
    expect(resolveImpactDamage(500, { x: 0, y: -1 }, 1).surface).toBe(
      "landing",
    );
    expect(resolveImpactDamage(800, { x: 1, y: 0 }, 1)).toMatchObject({
      surface: "wall",
      damage: 0,
    });
    expect(resolveImpactDamage(500, { x: 0, y: 1 }, 1).surface).toBe(
      "ceiling",
    );
  });

  it("disables fall damage when the scheme value is zero", () => {
    expect(resolveImpactDamage(1_600, { x: 0, y: -1 }, 1, 0).damage).toBe(0);
  });
});
