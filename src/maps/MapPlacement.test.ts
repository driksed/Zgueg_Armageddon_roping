import { describe, expect, it } from "vitest";
import { distanceSquared } from "../core/math";
import { TerrainMask } from "../simulation/TerrainMask";
import { createAutomaticLayout } from "./MapPlacement";

const createFlatMap = (): TerrainMask => {
  const width = 800;
  const height = 300;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 250; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      pixels[offset] = 200;
      pixels[offset + 1] = 80;
      pixels[offset + 3] = 255;
    }
  }
  return TerrainMask.fromRgba(width, height, pixels);
};

describe("createAutomaticLayout", () => {
  it("creates reproducible and separated positions", () => {
    const terrain = createFlatMap();
    const first = createAutomaticLayout(terrain, 1234);
    const second = createAutomaticLayout(terrain, 1234);

    expect(second).toEqual(first);
    expect(distanceSquared(first.playerSpawn, first.targetPosition)).toBeGreaterThan(
      180 * 180,
    );
    expect(first.cratePositions).toHaveLength(1);
    expect(terrain.isSolid(first.playerSpawn.x, first.playerSpawn.y)).toBe(false);
  });
});
