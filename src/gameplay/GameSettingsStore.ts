import {
  DEFAULT_GAME_SETTINGS,
  normalizeGameSettings,
  type GameSettings,
} from "./GameSettings";

const SETTINGS_KEY = "zgueg-game-settings";

export class GameSettingsStore {
  load(): GameSettings {
    try {
      const stored = localStorage.getItem(SETTINGS_KEY);
      return stored === null
        ? { ...DEFAULT_GAME_SETTINGS }
        : normalizeGameSettings(JSON.parse(stored) as Partial<GameSettings>);
    } catch {
      return { ...DEFAULT_GAME_SETTINGS };
    }
  }

  save(settings: GameSettings): GameSettings {
    const normalized = normalizeGameSettings(settings);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
    return normalized;
  }
}
