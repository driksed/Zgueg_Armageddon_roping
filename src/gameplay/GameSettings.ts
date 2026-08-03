import { clamp } from "../core/math";

export type BorderMode = "full" | "none" | "top-and-sides";

export interface GameSettings {
  borderMode: BorderMode;
  turnDuration: number;
  retreatDuration: number;
  waterRise: number;
  destructibleTerrain: boolean;
  motionSpeed: number;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  borderMode: "top-and-sides",
  turnDuration: 20,
  retreatDuration: 5,
  waterRise: 0,
  destructibleTerrain: false,
  motionSpeed: 100,
};

export const normalizeGameSettings = (
  settings: Partial<GameSettings>,
): GameSettings => {
  const finiteOr = (value: number | undefined, fallback: number): number =>
    value !== undefined && Number.isFinite(value) ? value : fallback;

  return ({
  borderMode:
    settings.borderMode === "full" ||
    settings.borderMode === "none" ||
    settings.borderMode === "top-and-sides"
      ? settings.borderMode
      : DEFAULT_GAME_SETTINGS.borderMode,
  turnDuration: clamp(
    Math.round(finiteOr(settings.turnDuration, DEFAULT_GAME_SETTINGS.turnDuration)),
    5,
    120,
  ),
  retreatDuration: clamp(
    Math.round(finiteOr(settings.retreatDuration, DEFAULT_GAME_SETTINGS.retreatDuration)),
    0,
    30,
  ),
  waterRise: clamp(
    Math.round(finiteOr(settings.waterRise, DEFAULT_GAME_SETTINGS.waterRise)),
    0,
    200,
  ),
  destructibleTerrain:
    settings.destructibleTerrain ?? DEFAULT_GAME_SETTINGS.destructibleTerrain,
  motionSpeed: clamp(
    Math.round(finiteOr(settings.motionSpeed, DEFAULT_GAME_SETTINGS.motionSpeed)),
    60,
    110,
  ),
  });
};
