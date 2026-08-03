import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_SETTINGS } from "../gameplay/GameSettings";
import { createRoundBlueprint, instantiateRound, type GameMapTemplate } from "./GameMap";

describe("round blueprints", () => {
  it("restores pristine terrain and the same layout", () => {
    const width = 320;
    const height = 200;
    const cells = new Uint8Array(width * height);
    for (let y = 145; y < height; y += 1) {
      cells.fill(1, y * width, (y + 1) * width);
    }
    const template: GameMapTemplate = {
      id: "test",
      name: "Test",
      source: "prototype",
      width,
      height,
      cells,
      pixels: null,
      seed: 1,
    };
    const blueprint = createRoundBlueprint(template, DEFAULT_GAME_SETTINGS);
    const first = instantiateRound(blueprint, DEFAULT_GAME_SETTINGS);
    first.terrain.carveCircle(blueprint.layout.playerSpawns[0]!, 30);

    const restarted = instantiateRound(blueprint, DEFAULT_GAME_SETTINGS);

    expect(restarted.terrain.cells).toEqual(template.cells);
    expect(restarted.layout).toEqual(first.layout);
    expect(restarted.terrain).not.toBe(first.terrain);
  });
});
