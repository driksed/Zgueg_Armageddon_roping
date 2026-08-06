import { describe, expect, it } from "vitest";
import { FIXED_STEP, GAME_HEIGHT, GAME_WIDTH, PHYSICS } from "../config";
import {
  DEFAULT_GAME_SETTINGS,
  type GameSettings,
} from "../gameplay/GameSettings";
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

  it("keeps rope commands available while the parachute is selected", () => {
    const simulation = createSimulation();

    simulation.step(0, input({ selectToolPressed: "parachute" }));
    expect(simulation.player.parachuteArmed).toBe(true);

    simulation.step(0, input({ usePressed: true }));
    expect(simulation.rope.attached).toBe(true);
    expect(simulation.selectedTool).toBe("parachute");

    simulation.step(0, input({ usePressed: true }));
    expect(simulation.rope.attached).toBe(false);

    simulation.step(0, input({ usePressed: true }));
    expect(simulation.rope.attached).toBe(true);
    expect(simulation.player.parachuteArmed).toBe(true);
  });

  it("retracts an open parachute only after a rope successfully attaches", () => {
    const simulation = createSimulation();
    simulation.selectedTool = "parachute";
    simulation.player.parachuteArmed = true;
    simulation.player.parachuteDeployed = true;

    simulation.step(0, input({ usePressed: true }));

    expect(simulation.rope.attached).toBe(true);
    expect(simulation.player.parachuteDeployed).toBe(false);
    expect(simulation.player.parachuteArmed).toBe(true);
    expect(simulation.drainEvents()).toContainEqual({
      type: "parachute-closed",
      player: 0,
    });

    const emptyTerrain = new TerrainMask(320, 240);
    emptyTerrain.setBorderMode("none");
    const noAnchor = new GameSimulation(
      emptyTerrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 160, y: 120 }],
        targetPosition: { x: 280, y: 120 },
        cratePositions: [{ x: 240, y: 120 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none" },
    );
    noAnchor.selectedTool = "parachute";
    noAnchor.player.parachuteArmed = true;
    noAnchor.player.parachuteDeployed = true;

    noAnchor.step(0, input({ usePressed: true }));

    expect(noAnchor.rope.attached).toBe(false);
    expect(noAnchor.player.parachuteDeployed).toBe(true);
  });

  it("keeps the first rope angle and supports forward and backward reropes", () => {
    const width = 500;
    const terrain = new TerrainMask(width, 320);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 0, 21 * width);
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 250, y: 220 }],
        targetPosition: { x: 450, y: 200 },
        cratePositions: [{ x: 400, y: 200 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.player.facing = -1;
    simulation.rope.aimElevation = 60;

    simulation.step(0, input({ usePressed: true }));
    expect(simulation.rope.attached).toBe(true);
    expect(simulation.rope.anchor.x).toBeLessThan(simulation.player.position.x);

    simulation.step(0, input({ usePressed: true }));
    simulation.player.velocity = { x: 120, y: 0 };
    simulation.step(FIXED_STEP, input({ up: true }));
    expect(simulation.rope.aimElevation).toBe(60);

    simulation.step(0, input({ usePressed: true }));
    expect(simulation.rope.attached).toBe(true);
    expect(simulation.rope.anchor.x).toBeGreaterThan(simulation.player.position.x);
    expect(simulation.rope.aimElevation).toBe(60);

    simulation.step(0, input({ usePressed: true }));
    simulation.player.velocity = { x: -120, y: 0 };
    simulation.step(0, input({ alternatePressed: true }));
    expect(simulation.rope.attached).toBe(true);
    expect(simulation.rope.anchor.x).toBeGreaterThan(simulation.player.position.x);
    expect(simulation.rope.aimElevation).toBe(60);

    simulation.step(0, input({ usePressed: true }));
    simulation.player.grounded = true;
    simulation.step(0.1, input({ up: true }));
    expect(simulation.rope.aimElevation).toBeGreaterThan(60);
  });

  it("marks a shot as legal after a crate and from the rope", () => {
    const simulation = createSimulation();
    simulation.crate.collected = true;
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 150, y: 205 };
    simulation.rope.length = Math.hypot(
      simulation.player.position.x - simulation.rope.anchor.x,
      simulation.player.position.y - simulation.rope.anchor.y,
    );

    simulation.player.velocity = { x: 284, y: -117 };
    simulation.step(0, input({ selectToolPressed: "bazooka", alternatePressed: true }));

    const shot = simulation
      .drainEvents()
      .find((event) => event.type === "shot-fired");
    expect(shot).toMatchObject({ type: "shot-fired", legal: true, violations: [] });
    expect(simulation.projectiles).toHaveLength(1);
    expect(simulation.projectiles[0]?.velocity.x).toBeCloseTo(284, 3);
    expect(simulation.projectiles[0]?.velocity.y).toBeCloseTo(-117, 3);
    expect(simulation.projectiles[0]?.position.x).toBe(simulation.player.position.x);
    expect(simulation.projectiles[0]?.position.y).toBeGreaterThan(
      simulation.player.position.y,
    );
    expect(simulation.chargeRatio).toBe(0);
    expect(simulation.getWeaponAmmo("bazooka")).toBe(9);

    simulation.step(0, input({ alternatePressed: true }));
    expect(simulation.projectiles).toHaveLength(1);
    expect(simulation.getWeaponAmmo("bazooka")).toBe(9);
  });

  it("rejects a weapon shot at zero ammo without starting retreat", () => {
    const simulation = createSimulation();
    simulation.teamInventories[0]!.bazooka = 0;
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 150, y: 205 };
    simulation.rope.length = Math.hypot(
      simulation.player.position.x - simulation.rope.anchor.x,
      simulation.player.position.y - simulation.rope.anchor.y,
    );

    simulation.step(
      0,
      input({ selectToolPressed: "bazooka", alternatePressed: true }),
    );

    expect(simulation.projectiles).toHaveLength(0);
    expect(simulation.phase).toBe("active");
    expect(simulation.getWeaponAmmo("bazooka")).toBe(0);
    expect(simulation.message).toContain("Plus de munitions");
    expect(
      simulation.drainEvents().some((event) => event.type === "shot-fired"),
    ).toBe(false);
  });

  it("restores both team inventories on restart", () => {
    const simulation = createSimulation();
    simulation.teamInventories[0]!.bazooka = 2;
    simulation.teamInventories[0]!.grenade = 3;

    simulation.restart();

    expect(simulation.teamInventories).toEqual([
      { bazooka: 10, grenade: 10 },
    ]);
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

  it("keeps physical state on the W:A 16.16 lattice", () => {
    const simulation = createSimulation();
    simulation.player.velocity = { x: 123.456, y: -78.9 };

    simulation.step(FIXED_STEP, input());

    expect(simulation.player.position.x * 65_536).toBeCloseTo(
      Math.round(simulation.player.position.x * 65_536),
      8,
    );
    expect((simulation.player.velocity.x / 50) * 65_536).toBeCloseTo(
      Math.round((simulation.player.velocity.x / 50) * 65_536),
      8,
    );
    expect((simulation.player.velocity.y / 50) * 65_536).toBeCloseTo(
      Math.round((simulation.player.velocity.y / 50) * 65_536),
      8,
    );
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
      mode: "training-roper",
      playerSpawns: [{ x: 220, y: 150 }],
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
    simulation.rope.length = Math.hypot(
      simulation.player.position.x - simulation.rope.anchor.x,
      simulation.player.position.y - simulation.rope.anchor.y,
    );
    simulation.step(0, input({ selectToolPressed: "bazooka", alternatePressed: true }));

    for (let step = 0; step < Math.ceil(5.25 / FIXED_STEP); step += 1) {
      const projectile = simulation.projectiles[0];
      if (projectile !== undefined) {
        projectile.position = { x: 500, y: 100 };
        projectile.velocity = { x: 0, y: 0 };
      }
      simulation.step(FIXED_STEP, input());
    }

    expect(simulation.retreatRemaining).toBe(0);
    expect(simulation.phase).toBe("retreat");

    for (let step = 0; step < 250 && simulation.phase === "retreat"; step += 1) {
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
      motionSpeed: 100,
    };
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 40, y: 180 }],
        targetPosition: { x: 280, y: 180 },
        cratePositions: [{ x: 80, y: 180 }],
      },
      settings,
    );
    simulation.projectiles.push({
      kind: "bazooka",
      sourcePlayer: 0,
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
      motionSpeed: 100,
    };
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 80, y: 80 }],
        targetPosition: { x: 500, y: 80 },
        cratePositions: [{ x: 280, y: 80 }],
      },
      settings,
    );
    simulation.projectiles.push({
      kind: "bazooka",
      sourcePlayer: 0,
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

  it("jumps forward with Enter when grounded", () => {
    const simulation = createSimulation();
    simulation.player.grounded = true;
    simulation.player.facing = 1;

    simulation.step(FIXED_STEP, input({ alternatePressed: true }));

    expect(simulation.player.airAction).toBe("jump");
    expect(simulation.player.velocity.x).toBeGreaterThan(0);
    expect(simulation.player.velocity.y).toBeLessThan(0);
    expect(simulation.projectiles).toHaveLength(0);
  });

  it("upgrades an immediate backward jump to a backflip", () => {
    const simulation = createSimulation();
    simulation.player.grounded = true;
    simulation.player.facing = 1;

    simulation.step(FIXED_STEP, input({ backJumpPressed: true }));
    const firstVerticalSpeed = simulation.player.velocity.y;
    expect(simulation.player.airAction).toBe("back-jump");
    expect(simulation.player.velocity.x).toBeLessThan(0);

    simulation.step(FIXED_STEP, input({ backJumpPressed: true }));
    expect(simulation.player.airAction).toBe("backflip");
    expect(simulation.player.velocity.y).toBeLessThan(firstVerticalSpeed);
    expect(simulation.backflipWindowRemaining).toBe(0);
  });

  it("does not trigger a backflip after the 300 ms window", () => {
    const simulation = createSimulation();
    simulation.player.grounded = true;
    simulation.step(FIXED_STEP, input({ backJumpPressed: true }));

    for (let step = 0; step < 40; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    simulation.step(FIXED_STEP, input({ backJumpPressed: true }));

    expect(simulation.backflipWindowRemaining).toBe(0);
    expect(simulation.player.airAction).not.toBe("backflip");
  });

  it("preserves jump height while slowing its real-time motion", () => {
    const runJump = (motionSpeed: number): { height: number; steps: number } => {
      const terrain = TerrainMask.createPrototypeMap(GAME_WIDTH, GAME_HEIGHT);
      const simulation = new GameSimulation(
        terrain,
        1,
        {
          mode: "training-roper",
          playerSpawns: [{ x: 96, y: 373 }],
          targetPosition: { x: 842, y: 274 },
          cratePositions: [{ x: 402, y: 333 }],
        },
        { ...DEFAULT_GAME_SETTINGS, motionSpeed },
      );
      for (let step = 0; step < 30; step += 1) {
        simulation.step(FIXED_STEP, input());
      }
      const startY = simulation.player.position.y;
      simulation.step(FIXED_STEP, input({ alternatePressed: true }));
      let minimumY = simulation.player.position.y;
      let steps = 0;
      while (!simulation.player.grounded && steps < 300) {
        simulation.step(FIXED_STEP, input());
        minimumY = Math.min(minimumY, simulation.player.position.y);
        steps += 1;
      }
      return { height: startY - minimumY, steps };
    };

    const normal = runJump(100);
    const slow = runJump(60);

    expect(Math.abs(normal.height - slow.height)).toBeLessThan(3);
    expect(slow.steps).toBeGreaterThan(normal.steps * 1.5);
  });

  it("applies settings live while preserving elapsed time and motion geometry", () => {
    const simulation = createSimulation();
    simulation.applySettings({ ...DEFAULT_GAME_SETTINGS, motionSpeed: 80 });
    simulation.timeRemaining = 12;
    simulation.player.velocity = { x: 80, y: -40 };
    simulation.projectiles.push({
      kind: "bazooka",
      sourcePlayer: 0,
      position: { x: 400, y: 100 },
      velocity: { x: 160, y: -80 },
      age: 2,
      legal: true,
      violations: [],
    });
    const previousWind = simulation.wind;

    simulation.applySettings({
      ...DEFAULT_GAME_SETTINGS,
      turnDuration: 30,
      motionSpeed: 100,
      destructibleTerrain: true,
    });

    expect(simulation.timeRemaining).toBe(22);
    expect(simulation.player.velocity).toEqual({ x: 100, y: -50 });
    expect(simulation.projectiles[0]?.velocity).toEqual({ x: 200, y: -100 });
    expect(simulation.projectiles[0]?.age).toBeCloseTo(1.6);
    expect(simulation.wind).toBeCloseTo(previousWind * 1.5625);
    expect(simulation.settings.destructibleTerrain).toBe(true);
  });

  it("keeps an ordinary jump adhesive when it lands", () => {
    const simulation = createSimulation();
    for (let step = 0; step < 40; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    simulation.step(FIXED_STEP, input({ alternatePressed: true }));

    for (let step = 0; step < 360 && !simulation.player.grounded; step += 1) {
      simulation.step(FIXED_STEP, input());
    }

    expect(simulation.player.grounded).toBe(true);
    expect(simulation.player.mobility).toBe("grounded");
    expect(simulation.player.lastImpactSpeed).toBeLessThan(
      500 * simulation.motionScale,
    );
  });

  it("enters sliding after an excessive vertical impact", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    for (let y = 180; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 100, y: 150 }],
        targetPosition: { x: 250, y: 150 },
        cratePositions: [{ x: 220, y: 150 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.player.velocity = { x: 180, y: 620 };

    for (let step = 0; step < 30 && !simulation.player.grounded; step += 1) {
      simulation.step(FIXED_STEP, input());
    }

    expect(simulation.player.grounded).toBe(true);
    expect(simulation.player.mobility).toBe("sliding");
    expect(simulation.player.slideCause).toBe("impact");
    expect(simulation.player.lastImpactSpeed).toBeGreaterThanOrEqual(500);
    const events = simulation.drainEvents();
    const impact = events.find((event) => event.type === "impact-damage");
    expect(impact).toMatchObject({
      type: "impact-damage",
      player: 0,
      surface: "landing",
      projectedByExplosion: false,
    });
    if (impact?.type !== "impact-damage") throw new Error("Missing impact damage");
    expect(simulation.player.health).toBe(PHYSICS.initialHealth - impact.damage);
    expect(simulation.player.lastImpactDamage).toBe(impact.damage);
    expect(simulation.phase).toBe("settling");
    expect(events.some((event) => event.type === "landed")).toBe(false);
    expect(events.some((event) => event.type === "rope-bounced")).toBe(false);

    const healthAfterImpact = simulation.player.health;
    for (let step = 0; step < 360 && simulation.phase === "settling"; step += 1) {
      simulation.step(FIXED_STEP, input({ left: true, usePressed: true }));
    }
    expect(simulation.player.health).toBe(healthAfterImpact);
    expect(simulation.phase).toBe("failure");
  });

  it("walks along a raster slope without passive sliding", () => {
    const width = 360;
    const height = 260;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    const surfaceAt = (x: number): number => 205 - Math.floor(x * 0.22);
    for (let x = 0; x < width; x += 1) {
      for (let y = surfaceAt(x); y < height; y += 1) {
        terrain.cells[y * width + x] = 1;
      }
    }
    const startX = 70;
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: startX, y: surfaceAt(startX) - 13 }],
        targetPosition: { x: 300, y: 100 },
        cratePositions: [{ x: 250, y: 120 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    for (let step = 0; step < 40; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    const resting = { ...simulation.player.position };
    for (let step = 0; step < 60; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(Math.abs(simulation.player.position.x - resting.x)).toBeLessThan(0.5);
    expect(Math.abs(simulation.player.position.y - resting.y)).toBeLessThan(0.5);

    for (let step = 0; step < 75; step += 1) {
      simulation.step(FIXED_STEP, input({ right: true }));
    }

    expect(simulation.player.position.x).toBeGreaterThan(startX + 80);
    expect(simulation.player.position.y).toBeLessThan(resting.y - 12);
    expect(simulation.player.grounded).toBe(true);
    expect(simulation.player.mobility).toBe("grounded");
  });

  it("bounces proportionally from terrain while attached to the rope", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    for (let y = 180; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 100, y: 171 }],
        targetPosition: { x: 260, y: 130 },
        cratePositions: [{ x: 220, y: 130 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 50, y: 100 };
    simulation.rope.length = Math.hypot(50, 71);
    simulation.player.velocity = { x: -193, y: 144 };
    const configuredLength = simulation.rope.length;

    simulation.step(FIXED_STEP, input());

    const events = simulation.drainEvents();
    const bounce = events.find((event) => event.type === "rope-bounced");
    expect(bounce).toMatchObject({ type: "rope-bounced" });
    if (bounce?.type !== "rope-bounced") throw new Error("Missing rope bounce");
    expect(bounce.normal.y).toBeLessThan(-0.8);
    expect(simulation.player.velocity.x).toBeGreaterThan(0);
    expect(simulation.player.velocity.y).toBeLessThan(0);
    expect(Math.hypot(simulation.player.velocity.x, simulation.player.velocity.y))
      .toBeGreaterThan(bounce.speed * 1.2);
    expect(simulation.rope.length).toBeCloseTo(configuredLength, 4);
    expect(simulation.ropeActualLength).toBeCloseTo(configuredLength, 5);
    const floorRadial = {
      x: simulation.player.position.x - simulation.rope.anchor.x,
      y: simulation.player.position.y - simulation.rope.anchor.y,
    };
    expect(
      Math.abs(
        simulation.player.velocity.x * floorRadial.x +
          simulation.player.velocity.y * floorRadial.y,
      ),
    ).toBeLessThan(0.05);
    expect(simulation.player.grounded).toBe(false);
    expect(simulation.player.mobility).toBe("roping");
    expect(simulation.player.health).toBe(PHYSICS.initialHealth);
    expect(events.some((event) => event.type === "impact-damage")).toBe(false);
    expect(events.some((event) => event.type === "landed")).toBe(false);
  });

  it("reflects a roped terrain impact from a vertical wall", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    for (let y = 0; y < height; y += 1) {
      terrain.cells[y * width + 180] = 1;
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 175, y: 120 }],
        targetPosition: { x: 260, y: 120 },
        cratePositions: [{ x: 230, y: 120 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 100, y: 70 };
    simulation.rope.length = Math.hypot(75, 50);
    simulation.player.velocity = { x: 144, y: -193 };
    const configuredLength = simulation.rope.length;

    simulation.step(FIXED_STEP, input());

    const bounces = simulation
      .drainEvents()
      .filter((event) => event.type === "rope-bounced");
    expect(bounces).toHaveLength(1);
    expect(simulation.player.velocity.x).toBeLessThan(0);
    expect(simulation.player.velocity.y).toBeGreaterThan(0);
    expect(simulation.rope.length).toBeCloseTo(configuredLength, 4);
    expect(simulation.ropeActualLength).toBeCloseTo(configuredLength, 5);
    expect(simulation.player.grounded).toBe(false);
  });

  it("reflects a roped impact from a ceiling", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 0, 61 * width);
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 130, y: 69 }],
        targetPosition: { x: 260, y: 150 },
        cratePositions: [{ x: 220, y: 150 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 180, y: 130 };
    simulation.rope.length = Math.hypot(50, 61);
    simulation.player.velocity = { x: 181, y: -159 };
    const configuredLength = simulation.rope.length;

    simulation.step(FIXED_STEP, input());

    const bounce = simulation
      .drainEvents()
      .find((event) => event.type === "rope-bounced");
    expect(bounce).toMatchObject({ type: "rope-bounced" });
    if (bounce?.type !== "rope-bounced") throw new Error("Missing rope bounce");
    expect(bounce.normal.y).toBeGreaterThan(0.8);
    expect(simulation.player.velocity.y).toBeGreaterThan(0);
    expect(simulation.player.velocity.x).toBeLessThan(0);
    expect(simulation.rope.length).toBeCloseTo(configuredLength, 4);
    expect(simulation.ropeActualLength).toBeCloseTo(configuredLength, 5);
  });

  it("damps repeated rope bounces in a narrow corridor", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 0, 50 * width);
    for (let y = 190; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 160, y: 177 }],
        targetPosition: { x: 280, y: 120 },
        cratePositions: [{ x: 250, y: 120 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 100, y: 120 };
    simulation.rope.length = simulation.ropeActualLength;
    simulation.player.velocity = { x: -480, y: 505 };

    const bounces = [];
    for (let step = 0; step < 2_000 && bounces.length < 4; step += 1) {
      simulation.step(FIXED_STEP, input());
      for (const event of simulation.drainEvents()) {
        if (event.type === "rope-bounced") bounces.push(event);
      }
    }

    expect(bounces.length).toBeGreaterThanOrEqual(3);
    expect(bounces[0]!.strong).toBe(true);
    expect(bounces[0]!.outgoingSpeed).toBeGreaterThan(bounces[0]!.speed * 1.2);
    for (let index = 1; index < bounces.length; index += 1) {
      expect(bounces[index]!.strong).toBe(false);
      expect(bounces[index]!.outgoingSpeed).toBeLessThanOrEqual(
        bounces[index - 1]!.outgoingSpeed * 0.75 + 0.001,
      );
    }
    expect(simulation.player.health).toBe(PHYSICS.initialHealth);
  });

  it("rearms one strong rope bounce on a new direction, not while held", () => {
    const width = 320;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 0, 50 * width);
    for (let y = 190; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 160, y: 177 }],
        targetPosition: { x: 280, y: 120 },
        cratePositions: [{ x: 250, y: 120 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.rope.attached = true;
    simulation.rope.anchor = { x: 100, y: 120 };
    simulation.rope.length = simulation.ropeActualLength;
    simulation.player.velocity = { x: -480, y: 505 };

    const bounces = [];
    let holdDirection = false;
    for (let step = 0; step < 2_000 && bounces.length < 3; step += 1) {
      simulation.step(FIXED_STEP, input({ right: holdDirection }));
      for (const event of simulation.drainEvents()) {
        if (event.type === "rope-bounced") {
          bounces.push(event);
          if (bounces.length === 1) holdDirection = true;
        }
      }
    }

    expect(bounces).toHaveLength(3);
    expect(bounces.map((bounce) => bounce.strong)).toEqual([true, true, false]);
  });

  it("visibly extends the rope above, below and beside its support", () => {
    const orientations = [
      { x: 100, y: 70 },
      { x: 100, y: 170 },
      { x: 150, y: 120 },
    ];

    for (const position of orientations) {
      const terrain = new TerrainMask(320, 300);
      terrain.setBorderMode("none");
      const simulation = new GameSimulation(
        terrain,
        1,
        {
          mode: "training-roper",
          playerSpawns: [position],
          targetPosition: { x: 260, y: 100 },
          cratePositions: [{ x: 230, y: 100 }],
        },
        { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
      );
      simulation.rope.attached = true;
      simulation.rope.anchor = { x: 100, y: 120 };
      simulation.rope.length = simulation.ropeActualLength;
      const before = simulation.ropeActualLength;

      simulation.step(FIXED_STEP, input({ down: true }));

      expect(simulation.rope.length).toBeGreaterThan(before);
      expect(simulation.ropeActualLength).toBeGreaterThan(before);
      expect(simulation.ropeSlackLength).toBeLessThan(0.2);
    }
  });

  it("alternates persistent players after the countdown and a timeout", () => {
    const terrain = new TerrainMask(500, 320);
    terrain.setBorderMode("none");
    terrain.cells.fill(1, 260 * terrain.width);
    for (let y = 261; y < terrain.height; y += 1) {
      terrain.cells.fill(1, y * terrain.width, (y + 1) * terrain.width);
    }
    const simulation = new GameSimulation(
      terrain,
      7,
      {
        mode: "roper-2p",
        playerSpawns: [
          { x: 90, y: 247 },
          { x: 410, y: 247 },
        ],
        targetPosition: null,
        cratePositions: [
          { x: 250, y: 247 },
          { x: 180, y: 247 },
        ],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none" },
    );

    expect(simulation.players).toHaveLength(2);
    expect(simulation.phase).toBe("countdown");
    for (let step = 0; step < Math.ceil(3 / FIXED_STEP) + 1; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(simulation.phase).toBe("active");
    simulation.players[0]!.health = 73;
    simulation.teamInventories[0]!.bazooka = 9;
    const firstPosition = { ...simulation.players[0]!.position };
    simulation.timeRemaining = 0.001;

    simulation.step(FIXED_STEP, input());

    expect(simulation.phase).toBe("countdown");
    expect(simulation.activePlayerIndex).toBe(1);
    expect(simulation.turnNumber).toBe(2);
    expect(simulation.players[0]!.health).toBe(73);
    expect(simulation.players[0]!.position).toEqual(firstPosition);
    expect(simulation.getWeaponAmmo("bazooka", 0)).toBe(9);
    expect(simulation.getWeaponAmmo("bazooka", 1)).toBe(10);
    expect(simulation.crate.collected).toBe(false);
  });

  it("ends a duel turn after a damaging impact has settled", () => {
    const width = 400;
    const height = 240;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    for (let y = 180; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "roper-2p",
        playerSpawns: [
          { x: 100, y: 150 },
          { x: 300, y: 167 },
        ],
        targetPosition: null,
        cratePositions: [{ x: 200, y: 150 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.phase = "active";
    simulation.player.velocity = { x: 140, y: 620 };

    for (let step = 0; step < 30 && simulation.phase === "active"; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(simulation.phase).toBe("settling");
    expect(simulation.players[0]!.health).toBeLessThan(PHYSICS.initialHealth);
    simulation.drainEvents();

    const events = [];
    for (
      let step = 0;
      step < 600 && (simulation.phase as string) === "settling";
      step += 1
    ) {
      simulation.step(FIXED_STEP, input({ right: true, usePressed: true }));
      events.push(...simulation.drainEvents());
    }
    expect(simulation.phase).toBe("countdown");
    expect(simulation.activePlayerIndex).toBe(1);
    expect(events).toContainEqual({ type: "turn-ended", player: 0 });
  });

  it("bounces a windless grenade and detonates on its real-time fuse", () => {
    const terrain = new TerrainMask(400, 300);
    terrain.setBorderMode("none");
    for (let y = 220; y < terrain.height; y += 1) {
      terrain.cells.fill(1, y * terrain.width, (y + 1) * terrain.width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 40, y: 180 }],
        targetPosition: { x: 350, y: 120 },
        cratePositions: [{ x: 80, y: 180 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none" },
    );
    simulation.wind = 400;
    simulation.projectiles.push({
      kind: "grenade",
      sourcePlayer: 0,
      position: { x: 200, y: 205 },
      velocity: { x: 0, y: 180 },
      age: 0,
      fuseRemaining: 0.5,
      bounceCount: 0,
      legal: true,
      violations: [],
    });

    for (let step = 0; step < 20; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    const grenade = simulation.projectiles[0];
    expect(grenade?.kind).toBe("grenade");
    if (grenade?.kind !== "grenade") throw new Error("Grenade missing");
    expect(grenade.velocity.x).toBeCloseTo(0, 5);
    expect(grenade.bounceCount).toBeGreaterThan(0);

    for (let step = 0; step < 45; step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(simulation.projectiles).toHaveLength(0);
    expect(
      simulation.drainEvents().some((event) => event.type === "explosion"),
    ).toBe(true);
  });

  it("mirrors illegal duel damage onto the shooter", () => {
    const terrain = new TerrainMask(500, 320);
    terrain.setBorderMode("none");
    const simulation = new GameSimulation(terrain, 1, {
      mode: "roper-2p",
      playerSpawns: [
        { x: 80, y: 100 },
        { x: 300, y: 100 },
      ],
      targetPosition: null,
      cratePositions: [{ x: 200, y: 100 }],
    });
    simulation.phase = "active";
    simulation.projectiles.push({
      kind: "grenade",
      sourcePlayer: 0,
      position: { ...simulation.players[1]!.position },
      velocity: { x: 0, y: 0 },
      age: 0,
      fuseRemaining: 0,
      bounceCount: 0,
      legal: false,
      violations: ["CBA"],
    });

    simulation.step(0, input());

    expect(simulation.players[1]!.health).toBe(155);
    expect(simulation.players[0]!.health).toBe(155);
  });

  it("suppresses the first fall impact after an explosion projection", () => {
    const width = 320;
    const height = 300;
    const terrain = new TerrainMask(width, height);
    terrain.setBorderMode("none");
    for (let y = 250; y < height; y += 1) {
      terrain.cells.fill(1, y * width, (y + 1) * width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 160, y: 237 }],
        targetPosition: { x: 280, y: 100 },
        cratePositions: [{ x: 250, y: 100 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.player.grounded = true;
    simulation.player.health = 200;
    simulation.player.supportNormal = { x: 0, y: -1 };
    simulation.player.mobility = "grounded";
    simulation.projectiles.push({
      kind: "grenade",
      sourcePlayer: 0,
      position: { ...simulation.player.position },
      velocity: { x: 0, y: 0 },
      age: 1,
      fuseRemaining: 0,
      bounceCount: 0,
      legal: true,
      violations: [],
    });

    simulation.step(0, input());
    simulation.drainEvents();
    let impact = null;
    for (let step = 0; step < 600 && impact === null; step += 1) {
      simulation.step(FIXED_STEP, input());
      impact =
        simulation
          .drainEvents()
          .find((event) => event.type === "impact-damage") ?? null;
    }

    expect(impact).toBeNull();
    expect(simulation.player.health).toBe(155);
    expect(simulation.player.grounded).toBe(true);
  });

  it("opens the armed parachute after 0.4 seconds of descending", () => {
    const terrain = new TerrainMask(400, 400);
    terrain.setBorderMode("none");
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 150, y: 100 }],
        targetPosition: { x: 350, y: 100 },
        cratePositions: [{ x: 250, y: 100 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    simulation.player.velocity.y = 140;

    simulation.step(FIXED_STEP, input({ selectToolPressed: "parachute" }));
    expect(simulation.player.parachuteDeployed).toBe(false);
    for (let step = 1; step < Math.ceil(0.4 / FIXED_STEP); step += 1) {
      simulation.step(FIXED_STEP, input());
    }
    expect(simulation.player.parachuteDeployed).toBe(true);
    simulation.step(FIXED_STEP, input({ selectToolPressed: "grenade" }));
    expect(simulation.player.parachuteDeployed).toBe(true);
    expect(simulation.selectedTool).toBe("grenade");

    simulation.step(FIXED_STEP, input({ alternatePressed: true }));
    expect(simulation.projectiles[0]?.kind).toBe("grenade");
    expect(simulation.getWeaponAmmo("grenade")).toBe(9);
    expect(simulation.player.parachuteDeployed).toBe(true);

    simulation.step(FIXED_STEP, input({ usePressed: true }));
    expect(simulation.player.parachuteDeployed).toBe(false);
  });

  it("selects a grenade fuse from the number actions", () => {
    const simulation = createSimulation();

    simulation.step(
      0,
      input({ selectToolPressed: "grenade", grenadeFusePressed: 5 }),
    );

    expect(simulation.selectedTool).toBe("grenade");
    expect(simulation.grenadeFuse).toBe(5);
    expect(simulation.drainEvents()).toContainEqual({
      type: "grenade-fuse-changed",
      fuse: 5,
    });

    simulation.phase = "retreat";
    simulation.step(0, input({ grenadeFusePressed: 1 }));
    expect(simulation.grenadeFuse).toBe(5);
    expect(
      simulation
        .drainEvents()
        .some((event) => event.type === "grenade-fuse-changed"),
    ).toBe(false);
  });

  it("counts down a grenade fuse in real time at every motion speed", () => {
    const remaining = [60, 110].map((motionSpeed) => {
      const terrain = new TerrainMask(1_000, 2_000);
      terrain.setBorderMode("none");
      const simulation = new GameSimulation(
        terrain,
        1,
        {
          mode: "training-roper",
          playerSpawns: [{ x: 50, y: 50 }],
          targetPosition: { x: 900, y: 50 },
          cratePositions: [{ x: 100, y: 50 }],
        },
        { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed },
      );
      simulation.projectiles.push({
        kind: "grenade",
        sourcePlayer: 0,
        position: { x: 500, y: 100 },
        velocity: { x: 0, y: 0 },
        age: 0,
        fuseRemaining: 5,
        bounceCount: 0,
        legal: true,
        violations: [],
      });

      simulation.step(1, input());
      const grenade = simulation.projectiles[0];
      if (grenade?.kind !== "grenade") throw new Error("Grenade missing");
      return grenade.fuseRemaining;
    });

    expect(remaining[0]).toBeCloseTo(4, 10);
    expect(remaining[1]).toBeCloseTo(4, 10);
  });

  it("declares the surviving duel player as winner", () => {
    const terrain = new TerrainMask(500, 320);
    terrain.setBorderMode("none");
    const simulation = new GameSimulation(terrain, 1, {
      mode: "roper-2p",
      playerSpawns: [
        { x: 80, y: 100 },
        { x: 300, y: 100 },
      ],
      targetPosition: null,
      cratePositions: [{ x: 200, y: 100 }],
    });
    simulation.phase = "active";
    simulation.players[1]!.health = 0;

    simulation.step(0, input());

    expect(simulation.winner).toBe(0);
    expect(simulation.phase).toBe("success");
    expect(simulation.message).toContain("JOUEUR 1");
  });

  it("resolves both projectile kinds at the exact lower boundary", () => {
    const borderCases = [
      { borderMode: "full" as const, waterRise: 0, expected: "explosion" },
      { borderMode: "full" as const, waterRise: 40, expected: "splash" },
      { borderMode: "top-and-sides" as const, waterRise: 0, expected: "splash" },
      { borderMode: "top-and-sides" as const, waterRise: 40, expected: "splash" },
      { borderMode: "none" as const, waterRise: 0, expected: "splash" },
      { borderMode: "none" as const, waterRise: 40, expected: "splash" },
    ];

    for (const kind of ["bazooka", "grenade"] as const) {
      for (const scenario of borderCases) {
        const terrain = new TerrainMask(400, 200);
        const settings = {
          ...DEFAULT_GAME_SETTINGS,
          borderMode: scenario.borderMode,
          waterRise: scenario.waterRise,
          motionSpeed: 100,
        };
        const simulation = new GameSimulation(
          terrain,
          1,
          {
            mode: "training-roper",
            playerSpawns: [{ x: 40, y: 40 }],
            targetPosition: { x: 350, y: 40 },
            cratePositions: [{ x: 80, y: 40 }],
          },
          settings,
        );
        const radius =
          kind === "grenade" ? 5 : 3;
        const expectedY =
          (scenario.borderMode === "full" && scenario.waterRise === 0
            ? terrain.height
            : terrain.height - scenario.waterRise) - radius;
        simulation.projectiles.push(
          kind === "grenade"
            ? {
                kind,
                sourcePlayer: 0,
                position: { x: 200, y: expectedY - 12 },
                velocity: { x: 0, y: 1_200 },
                age: 0,
                fuseRemaining: 5,
                bounceCount: 0,
                legal: true,
                violations: [],
              }
            : {
                kind,
                sourcePlayer: 0,
                position: { x: 200, y: expectedY - 12 },
                velocity: { x: 0, y: 1_200 },
                age: 0,
                legal: true,
                violations: [],
              },
        );

        simulation.step(0.02, input());

        const events = simulation.drainEvents();
        const boundaryEvent = events.find(
          (event) => event.type === "explosion" || event.type === "splash",
        );
        expect(boundaryEvent?.type).toBe(scenario.expected);
        if (
          boundaryEvent?.type !== "explosion" &&
          boundaryEvent?.type !== "splash"
        ) {
          throw new Error("Lower-boundary event missing");
        }
        expect(boundaryEvent.position.y).toBeCloseTo(expectedY, 5);
        expect(simulation.projectiles).toHaveLength(0);
      }
    }
  });

  it("drops a minimum-power bazooka shot beside the player", () => {
    const terrain = new TerrainMask(500, 300);
    terrain.setBorderMode("none");
    for (let y = 220; y < terrain.height; y += 1) {
      terrain.cells.fill(1, y * terrain.width, (y + 1) * terrain.width);
    }
    const simulation = new GameSimulation(
      terrain,
      1,
      {
        mode: "training-roper",
        playerSpawns: [{ x: 100, y: 207 }],
        targetPosition: { x: 450, y: 100 },
        cratePositions: [{ x: 250, y: 207 }],
      },
      { ...DEFAULT_GAME_SETTINGS, borderMode: "none", motionSpeed: 100 },
    );
    const originX = simulation.player.position.x;
    simulation.step(
      FIXED_STEP,
      input({ selectToolPressed: "bazooka", usePressed: true }),
    );
    simulation.step(FIXED_STEP, input({ useReleased: true }));

    for (let step = 0; step < 240 && simulation.projectiles.length > 0; step += 1) {
      simulation.step(FIXED_STEP, input());
    }

    const explosion = simulation
      .drainEvents()
      .find((event) => event.type === "explosion");
    expect(explosion?.type).toBe("explosion");
    if (explosion?.type !== "explosion") throw new Error("Explosion missing");
    expect(Math.abs(explosion.position.x - originX)).toBeLessThan(50);
  });
});
