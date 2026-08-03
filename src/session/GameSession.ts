import {
  createMapTemplate,
  createPrototypeMapTemplate,
  createRoundBlueprint,
  type GameMapTemplate,
  type RoundBlueprint,
} from "../maps/GameMap";
import {
  MapRepository,
  type StoredMapMetadata,
} from "../maps/MapRepository";
import { BlobMapSource, loadGameMap, LocalFileMapSource } from "../maps/MapLoader";
import { GameSettingsStore } from "../gameplay/GameSettingsStore";
import type { GameSettings } from "../gameplay/GameSettings";
import {
  isPlayableMode,
  type GameModeId,
  type PlayableGameModeId,
} from "../modes/ModeDefinition";

const cleanMapName = (name: string): string => {
  const trimmed = name.trim().slice(0, 80);
  return trimmed.length > 0 ? trimmed : "Carte sans nom";
};

const createThumbnail = async (blob: Blob): Promise<Blob | null> => {
  const bitmap = await createImageBitmap(blob);
  try {
    const maximumWidth = 280;
    const maximumHeight = 150;
    const ratio = Math.min(
      maximumWidth / bitmap.width,
      maximumHeight / bitmap.height,
      1,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    if (context === null) {
      return null;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const webp = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/webp", 0.78);
    });
    if (webp !== null) {
      return webp;
    }
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
  } finally {
    bitmap.close();
  }
};

export class GameSession {
  readonly repository = new MapRepository();
  readonly settingsStore = new GameSettingsStore();
  settings: GameSettings = this.settingsStore.load();
  selectedMode: PlayableGameModeId = "training-roper";
  selectedMap: GameMapTemplate = createPrototypeMapTemplate();
  maps: StoredMapMetadata[] = [];
  storageWarning = "";
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    try {
      this.maps = await this.repository.list();
      const selectedId = await this.repository.getSelectedMapId();
      if (selectedId !== null) {
        await this.selectMap(selectedId, false);
      }
    } catch (error) {
      this.storageWarning = this.messageFor(error, "Bibliothèque locale indisponible.");
      this.selectedMap = createPrototypeMapTemplate();
    }
  }

  createRoundBlueprint(): RoundBlueprint {
    return createRoundBlueprint(this.selectedMap, this.settings, this.selectedMode);
  }

  selectMode(mode: GameModeId): void {
    if (!isPlayableMode(mode)) {
      throw new Error("Ce mode n'est pas encore disponible.");
    }
    this.selectedMode = mode;
  }

  saveSettings(settings: GameSettings): void {
    this.settings = this.settingsStore.save(settings);
  }

  async importMap(
    file: File,
    validate?: (template: GameMapTemplate) => void,
  ): Promise<GameMapTemplate> {
    const map = await loadGameMap(new LocalFileMapSource(file));
    const id = crypto.randomUUID();
    const template = createMapTemplate(map, id);
    validate?.(template);
    const now = Date.now();
    const metadata: StoredMapMetadata = {
      id,
      name: cleanMapName(file.name.replace(/\.png$/i, "")),
      width: map.terrain.width,
      height: map.terrain.height,
      seed: map.seed,
      thumbnail: await createThumbnail(file),
      createdAt: now,
      updatedAt: now,
    };

    template.name = metadata.name;
    await this.repository.saveMap(metadata, file);
    this.maps = [metadata, ...this.maps];
    this.selectedMap = template;
    this.storageWarning = "";
    return template;
  }

  async selectMap(id: string, persist = true): Promise<void> {
    if (id === "prototype") {
      this.selectedMap = createPrototypeMapTemplate();
      if (persist) {
        await this.repository.selectMap(null);
      }
      return;
    }

    const metadata = this.maps.find((candidate) => candidate.id === id);
    if (metadata === undefined) {
      throw new Error("Cette carte n'existe plus dans la bibliothèque.");
    }
    const blob = await this.repository.getFile(id);
    if (blob === null) {
      throw new Error("Le fichier PNG de cette carte est introuvable.");
    }
    const map = await loadGameMap(
      new BlobMapSource(`${metadata.name}.png`, blob),
      metadata.seed,
    );
    map.name = metadata.name;
    this.selectedMap = createMapTemplate(map, metadata.id);
    if (persist) {
      await this.repository.selectMap(id);
    }
  }

  async renameMap(id: string, name: string): Promise<void> {
    const renamed = await this.repository.renameMap(id, cleanMapName(name));
    this.maps = this.maps.map((map) => (map.id === id ? renamed : map));
    if (this.selectedMap.id === id) {
      this.selectedMap.name = renamed.name;
    }
  }

  async deleteMap(id: string): Promise<void> {
    await this.repository.deleteMap(id);
    this.maps = this.maps.filter((map) => map.id !== id);
    if (this.selectedMap.id === id) {
      this.selectedMap = createPrototypeMapTemplate();
    }
  }

  private messageFor(error: unknown, fallback: string): string {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      return "Stockage local saturé : supprime une carte avant de réessayer.";
    }
    return error instanceof Error ? error.message : fallback;
  }
}

export const gameSession = new GameSession();
