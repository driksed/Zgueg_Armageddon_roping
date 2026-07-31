import { clamp } from "../core/math";

export type BorderMode = "full" | "none" | "top-and-sides";

export interface GameSettings {
  borderMode: BorderMode;
  turnDuration: number;
  retreatDuration: number;
  waterRise: number;
  destructibleTerrain: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  borderMode: "top-and-sides",
  turnDuration: 20,
  retreatDuration: 5,
  waterRise: 0,
  destructibleTerrain: false,
};

export const normalizeGameSettings = (
  settings: Partial<GameSettings>,
): GameSettings => ({
  borderMode:
    settings.borderMode === "full" ||
    settings.borderMode === "none" ||
    settings.borderMode === "top-and-sides"
      ? settings.borderMode
      : DEFAULT_GAME_SETTINGS.borderMode,
  turnDuration: clamp(
    Math.round(settings.turnDuration ?? DEFAULT_GAME_SETTINGS.turnDuration),
    5,
    120,
  ),
  retreatDuration: clamp(
    Math.round(settings.retreatDuration ?? DEFAULT_GAME_SETTINGS.retreatDuration),
    0,
    30,
  ),
  waterRise: clamp(
    Math.round(settings.waterRise ?? DEFAULT_GAME_SETTINGS.waterRise),
    0,
    200,
  ),
  destructibleTerrain:
    settings.destructibleTerrain ?? DEFAULT_GAME_SETTINGS.destructibleTerrain,
});
