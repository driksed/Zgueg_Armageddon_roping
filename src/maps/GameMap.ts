import {
  DEFAULT_SEED,
  GAME_HEIGHT,
  GAME_WIDTH,
} from "../config";
import { PROTOTYPE_LAYOUT } from "../simulation/GameSimulation";
import { TerrainMask } from "../simulation/TerrainMask";
import type { SimulationLayout } from "../simulation/types";

export type MapSourceKind = "prototype" | "local";

export interface GameMap {
  name: string;
  source: MapSourceKind;
  terrain: TerrainMask;
  pixels: Uint8ClampedArray | null;
  layout: SimulationLayout;
  seed: number;
}

export const createPrototypeGameMap = (): GameMap => ({
  name: "Arène prototype",
  source: "prototype",
  terrain: TerrainMask.createPrototypeMap(GAME_WIDTH, GAME_HEIGHT),
  pixels: null,
  layout: PROTOTYPE_LAYOUT,
  seed: DEFAULT_SEED,
});
