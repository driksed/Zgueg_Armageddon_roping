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
      }),
    ).toEqual({
      borderMode: "full",
      turnDuration: 120,
      retreatDuration: 0,
      waterRise: 200,
      destructibleTerrain: true,
    });
  });
});
