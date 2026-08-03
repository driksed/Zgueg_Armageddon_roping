import {
  DEFAULT_SEED,
  GAME_HEIGHT,
  GAME_WIDTH,
} from "../config";
import { PROTOTYPE_LAYOUT } from "../simulation/GameSimulation";
import { TerrainMask } from "../simulation/TerrainMask";
import type { SimulationLayout } from "../simulation/types";
import type { GameSettings } from "../gameplay/GameSettings";
import { createAutomaticLayout } from "./MapPlacement";
import type { PlayableGameModeId } from "../modes/ModeDefinition";

export type MapSourceKind = "prototype" | "local";

export interface GameMap {
  name: string;
  source: MapSourceKind;
  terrain: TerrainMask;
  pixels: Uint8ClampedArray | null;
  layout: SimulationLayout;
  seed: number;
}

export interface GameMapTemplate {
  id: string;
  name: string;
  source: MapSourceKind;
  width: number;
  height: number;
  cells: Uint8Array;
  pixels: Uint8ClampedArray | null;
  seed: number;
}

export interface RoundBlueprint {
  template: GameMapTemplate;
  mode: PlayableGameModeId;
  layout: SimulationLayout;
}

export const createPrototypeGameMap = (): GameMap => ({
  name: "Arène prototype",
  source: "prototype",
  terrain: TerrainMask.createPrototypeMap(GAME_WIDTH, GAME_HEIGHT),
  pixels: null,
  layout: PROTOTYPE_LAYOUT,
  seed: DEFAULT_SEED,
});

export const createMapTemplate = (
  map: GameMap,
  id: string,
): GameMapTemplate => ({
  id,
  name: map.name,
  source: map.source,
  width: map.terrain.width,
  height: map.terrain.height,
  cells: map.terrain.cells.slice(),
  pixels: map.pixels?.slice() ?? null,
  seed: map.seed,
});

export const createPrototypeMapTemplate = (): GameMapTemplate =>
  createMapTemplate(createPrototypeGameMap(), "prototype");

export const createRoundBlueprint = (
  template: GameMapTemplate,
  settings: GameSettings,
  mode: PlayableGameModeId = "training-roper",
): RoundBlueprint => {
  const terrain = TerrainMask.fromCells(
    template.width,
    template.height,
    template.cells,
  );
  terrain.setBorderMode(settings.borderMode);

  return {
    template,
    mode,
    layout: createAutomaticLayout(
      terrain,
      template.seed,
      terrain.height - settings.waterRise,
      mode,
    ),
  };
};

export const instantiateRound = (
  blueprint: RoundBlueprint,
  settings: GameSettings,
): GameMap => {
  const terrain = TerrainMask.fromCells(
    blueprint.template.width,
    blueprint.template.height,
    blueprint.template.cells,
  );
  terrain.setBorderMode(settings.borderMode);

  return {
    name: blueprint.template.name,
    source: blueprint.template.source,
    terrain,
    pixels: blueprint.template.pixels,
    layout: {
      mode: blueprint.layout.mode,
      playerSpawns: blueprint.layout.playerSpawns.map((position) => ({
        ...position,
      })),
      targetPosition:
        blueprint.layout.targetPosition === null
          ? null
          : { ...blueprint.layout.targetPosition },
      cratePositions: blueprint.layout.cratePositions.map((position) => ({
        ...position,
      })),
    },
    seed: blueprint.template.seed,
  };
};
