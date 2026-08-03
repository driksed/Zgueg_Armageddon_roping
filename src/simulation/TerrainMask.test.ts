import { describe, expect, it } from "vitest";
import { TerrainMask } from "./TerrainMask";

describe("TerrainMask", () => {
  it("finds the first solid pixel along a ray", () => {
    const terrain = TerrainMask.createPrototypeMap(960, 540);
    const hit = terrain.raycast({ x: 100, y: 100 }, { x: 0, y: -1 }, 200);

    expect(hit).not.toBeNull();
    expect(hit?.solidPoint.y).toBeLessThanOrEqual(23);
    expect(hit?.point.y).toBeGreaterThanOrEqual(23);
  });

  it("keeps pixels below the central pit empty", () => {
    const terrain = TerrainMask.createPrototypeMap(960, 540);

    expect(terrain.isSolid(460, 520)).toBe(false);
    expect(terrain.isSolid(200, 520)).toBe(true);
  });

  it("pushes a circle out of a platform", () => {
    const terrain = TerrainMask.createPrototypeMap(960, 540);
    const position = { x: 150, y: 392 };
    const velocity = { x: 0, y: 100 };

    const result = terrain.resolveCircle(position, velocity, 12);

    expect(result.collided).toBe(true);
    expect(result.grounded).toBe(true);
    expect(position.y).toBeLessThan(392);
    expect(velocity.y).toBeLessThanOrEqual(0);
    expect(result.supportNormal?.y).toBeLessThan(-0.8);
    expect(result.impactSpeed).toBeGreaterThan(0);
    expect(result.impactNormal?.y).toBeLessThan(-0.8);
  });

  it("does not treat a vertical wall as support", () => {
    const terrain = new TerrainMask(120, 100);
    terrain.setBorderMode("none");
    for (let y = 0; y < terrain.height; y += 1) {
      terrain.cells[y * terrain.width + 70] = 1;
    }
    const position = { x: 60, y: 50 };
    const velocity = { x: 120, y: 0 };

    const result = terrain.resolveCircle(position, velocity, 12);

    expect(result.collided).toBe(true);
    expect(result.grounded).toBe(false);
    expect(result.supportNormal).toBeNull();
    expect(result.impactNormal?.x).toBeLessThan(-0.8);
    expect(velocity.x).toBeLessThanOrEqual(0);
  });

  it("grounds the 9x16 W:A worm mask on a flat surface", () => {
    const terrain = new TerrainMask(120, 100);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 60 * terrain.width);
    const position = { x: 40, y: 52 };
    const velocity = { x: 0, y: 20 };

    const result = terrain.resolveWorm(position, velocity);

    expect(result.grounded).toBe(true);
    expect(result.supportNormal?.y).toBeLessThan(-0.9);
    expect(position).toEqual({ x: 40, y: 52 });
  });

  it("walks up a 14-pixel raster step but rejects 15 pixels", () => {
    const makeStep = (rise: number): TerrainMask => {
      const terrain = new TerrainMask(120, 100);
      terrain.setBorderMode("none");
      for (let x = 0; x < terrain.width; x += 1) {
        const top = x < 60 ? 70 : 70 - rise;
        for (let y = top; y < terrain.height; y += 1) {
          terrain.cells[y * terrain.width + x] = 1;
        }
      }
      return terrain;
    };

    const allowedPosition = { x: 55, y: 62 };
    const allowed = makeStep(14).moveWormAlongTerrain(allowedPosition, 6);
    expect(allowed).toEqual({ moved: true, grounded: true });
    expect(allowedPosition).toEqual({ x: 61, y: 48 });

    const blockedPosition = { x: 55, y: 62 };
    const blocked = makeStep(15).moveWormAlongTerrain(blockedPosition, 6);
    expect(blocked).toEqual({ moved: false, grounded: true });
    expect(blockedPosition).toEqual({ x: 55, y: 62 });
  });

  it("clones cells without sharing crater mutations", () => {
    const terrain = TerrainMask.createPrototypeMap(960, 540);
    const clone = terrain.clone();

    clone.carveCircle({ x: 150, y: 392 }, 20);

    expect(clone.isSolid(150, 392)).toBe(false);
    expect(terrain.isSolid(150, 392)).toBe(true);
  });

  it("treats transparent and pure black pixels as empty", () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      240, 80, 120, 255,
      80, 120, 240, 0,
      1, 1, 1, 255,
    ]);

    const terrain = TerrainMask.fromRgba(2, 2, pixels);

    expect(terrain.isSolid(0, 0)).toBe(false);
    expect(terrain.isSolid(1, 0)).toBe(true);
    expect(terrain.isSolid(0, 1)).toBe(false);
    expect(terrain.isSolid(1, 1)).toBe(true);
  });

  it("finds clear positions above imported terrain", () => {
    const pixels = new Uint8ClampedArray(120 * 80 * 4);
    for (let y = 60; y < 80; y += 1) {
      for (let x = 0; x < 120; x += 1) {
        const offset = (y * 120 + x) * 4;
        pixels[offset] = 180;
        pixels[offset + 3] = 255;
      }
    }

    const terrain = TerrainMask.fromRgba(120, 80, pixels);
    const positions = terrain.findStandablePositions(12, 12);

    expect(positions.length).toBeGreaterThan(3);
    expect(positions.every((position) => position.y === 47)).toBe(true);
  });

  it("applies the selected world border", () => {
    const terrain = new TerrainMask(100, 80);

    terrain.setBorderMode("full");
    expect(terrain.isSolid(-1, 40)).toBe(true);
    expect(terrain.isSolid(50, 80)).toBe(true);

    terrain.setBorderMode("top-and-sides");
    expect(terrain.isSolid(-1, 40)).toBe(true);
    expect(terrain.isSolid(50, 80)).toBe(false);

    terrain.setBorderMode("none");
    expect(terrain.isSolid(-1, 40)).toBe(false);
    expect(terrain.isSolid(50, -1)).toBe(false);
  });

  it("removes solid pixels inside a crater", () => {
    const pixels = new Uint8ClampedArray(80 * 80 * 4).fill(255);
    const terrain = TerrainMask.fromRgba(80, 80, pixels);

    terrain.carveCircle({ x: 40, y: 40 }, 12);

    expect(terrain.isSolid(40, 40)).toBe(false);
    expect(terrain.isSolid(10, 10)).toBe(true);
  });
});
