import { describe, expect, it } from "vitest";
import { normalizeGameSettings } from "./GameSettings";

describe("normalizeGameSettings", () => {
  it("clamps user controlled values", () => {
    expect(
      normalizeGameSettings({
        borderMode: "full",
        turnDuration: 999,
        retreatDuration: -4,
        waterRise: 250,
        destructibleTerrain: true,
        motionSpeed: 20,
      }),
    ).toEqual({
      borderMode: "full",
      turnDuration: 120,
      retreatDuration: 0,
      waterRise: 200,
      destructibleTerrain: true,
      motionSpeed: 60,
    });
  });

  it("replaces non-finite values with defaults", () => {
    const settings = normalizeGameSettings({
      turnDuration: Number.NaN,
      retreatDuration: Number.POSITIVE_INFINITY,
      waterRise: Number.NEGATIVE_INFINITY,
      motionSpeed: Number.NaN,
    });

    expect(settings.turnDuration).toBe(20);
    expect(settings.retreatDuration).toBe(5);
    expect(settings.waterRise).toBe(0);
    expect(settings.motionSpeed).toBe(100);
  });
});
