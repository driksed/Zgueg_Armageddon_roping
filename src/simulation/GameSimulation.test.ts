import { describe, expect, it } from "vitest";
import { FIXED_STEP, GAME_HEIGHT, GAME_WIDTH } from "../config";
import type { GameSettings } from "../gameplay/GameSettings";
import { GameSimulation } from "./GameSimulation";
import { TerrainMask } from "./TerrainMask";
import { EMPTY_INPUT, type InputFrame } from "./types";

const createSimulation = (): GameSimulation =>
  new GameSimulation(TerrainMask.createPrototypeMap(GAME_WIDTH, GAME_HEIGHT));

const input = (changes: Partial<InputFrame> = {}): InputFrame => ({
  ...EMPTY_INPUT,
  ...changes,
});

describe("GameSimulation", () => {
  it("attaches the rope to terrain in the selected direction", () => {
    const simulation = createSimulation();

    simulation.step(FIXED_STEP, input({ usePressed: true }));

    expect(simulation.rope.attached).toBe(true);
    expect(simulation.rope.anchor.y).toBeLessThan(simulation.player.position.y);
    expect(simulation.rope.length).toBeGreaterThan(40);
  });

  it("marks a shot as legal after a crate and from the rope", () => {
    const simulation = createSimulation();
    simulation.crate.collected = true;
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 150, y: 205 };
    simulation.rope.length = 190;

    simulation.player.velocity = { x: 284, y: -117 };
    simulation.step(0, input({ selectBazookaPressed: true, alternatePressed: true }));

    const shot = simulation
      .drainEvents()
      .find((event) => event.type === "shot-fired");
    expect(shot).toMatchObject({ type: "shot-fired", legal: true, violations: [] });
    expect(simulation.projectiles).toHaveLength(1);
    expect(simulation.projectiles[0]?.velocity).toEqual({ x: 284, y: -117 });
    expect(simulation.projectiles[0]?.position.x).toBe(simulation.player.position.x);
    expect(simulation.projectiles[0]?.position.y).toBeGreaterThan(
      simulation.player.position.y,
    );
    expect(simulation.chargeRatio).toBe(0);
  });

  it("replays identical commands deterministically", () => {
    const first = createSimulation();
    const second = createSimulation();

    for (let step = 0; step < 240; step += 1) {
      const command = input({
        right: step < 180,
        usePressed: step === 20,
        useReleased: step === 21,
      });
      first.step(FIXED_STEP, command);
      second.step(FIXED_STEP, command);
    }

    expect(second.player.position).toEqual(first.player.position);
    expect(second.player.velocity).toEqual(first.player.velocity);
    expect(second.timeRemaining).toBe(first.timeRemaining);
    expect(second.rope).toEqual(first.rope);
  });

  it("wraps the rope around terrain and releases a cleared pivot", () => {
    const width = 300;
    const height = 300;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 50; y <= 220; y += 1) {
      for (let x = 140; x <= 160; x += 1) {
        const offset = (y * width + x) * 4;
        pixels[offset] = 220;
        pixels[offset + 3] = 255;
      }
    }
    const terrain = TerrainMask.fromRgba(width, height, pixels);
    const simulation = new GameSimulation(terrain, 1, {
      playerSpawn: { x: 220, y: 150 },
      targetPosition: { x: 250, y: 40 },
      cratePositions: [{ x: 230, y: 40 }],
    });
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 80, y: 80 };
    simulation.rope.length = 250;

    simulation.step(0, input());
    expect(simulation.rope.pivots.length).toBeGreaterThan(0);

    terrain.carveCircle({ x: 150, y: 135 }, 120);
    simulation.step(0.1, input());
    expect(simulation.rope.pivots).toHaveLength(0);
  });

  it("keeps retreat control until both timer and projectile are finished", () => {
    const simulation = createSimulation();
    simulation.crate.collected = true;
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 150, y: 205 };
    simulation.rope.length = 190;
    simulation.step(0, input({ selectBazookaPressed: true, alternatePressed: true }));

    for (let step = 0; step < 630; step += 1) {
      const projectile = simulation.projectiles[0];
      if (projectile !== undefined) {
        projectile.position = { x: 500, y: 100 };
        projectile.velocity = { x: 0, y: 0 };
      }
      simulation.step(FIXED_STEP, input());
    }

    expect(simulation.retreatRemaining).toBe(0);
    expect(simulation.phase).toBe("retreat");

    for (let step = 0; step < 120; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(simulation.phase).toBe("failure");
  });

  it("carves terrain when destructive mode is enabled", () => {
    const width = 320;
    const height = 300;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 210; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        pixels[offset] = 180;
        pixels[offset + 3] = 255;
      }
    }
    const terrain = TerrainMask.fromRgba(width, height, pixels);
    const settings: GameSettings = {
      borderMode: "top-and-sides",
      turnDuration: 20,
      retreatDuration: 5,
      waterRise: 0,
      destructibleTerrain: true,
    };
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        playerSpawn: { x: 40, y: 180 },
        targetPosition: { x: 280, y: 180 },
        cratePositions: [{ x: 80, y: 180 }],
      },
      settings,
    );
    simulation.projectiles.push({
      position: { x: 180, y: 190 },
      velocity: { x: 0, y: 200 },
      age: 0,
      legal: true,
      violations: [],
    });

    simulation.step(0.15, input());

    expect(terrain.isSolid(180, 215)).toBe(false);
    expect(
      simulation
        .drainEvents()
        .some((event) => event.type === "explosion" && event.destructive),
    ).toBe(true);
  });

  it("absorbs projectiles and kills the player at the water surface", () => {
    const terrain = new TerrainMask(640, 400);
    const settings: GameSettings = {
      borderMode: "none",
      turnDuration: 20,
      retreatDuration: 5,
      waterRise: 50,
      destructibleTerrain: false,
    };
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        playerSpawn: { x: 80, y: 80 },
        targetPosition: { x: 500, y: 80 },
        cratePositions: [{ x: 280, y: 80 }],
      },
      settings,
    );
    simulation.projectiles.push({
      position: { x: 300, y: 340 },
      velocity: { x: 0, y: 100 },
      age: 0,
      legal: true,
      violations: [],
    });

    simulation.step(0.2, input());

    expect(simulation.projectiles).toHaveLength(0);
    expect(
      simulation.drainEvents().some((event) => event.type === "splash"),
    ).toBe(true);

    simulation.player.position.y = simulation.waterSurface;
    simulation.step(0, input());
    expect(simulation.phase).toBe("failure");
    expect(simulation.message).toContain("noyé");
  });
});
