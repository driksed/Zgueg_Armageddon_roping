import { TerrainMask } from "../simulation/TerrainMask";
import type { GameMap } from "./GameMap";
import { createAutomaticLayout } from "./MapPlacement";

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;
const MAX_FILE_SIZE = 16 * 1024 * 1024;
const MAX_MAP_PIXELS = 16_000_000;
const MAX_MAP_DIMENSION = 8_192;
const MIN_MAP_WIDTH = 640;
const MIN_MAP_HEIGHT = 360;

export interface MapBinarySource {
  read(): Promise<{ name: string; blob: Blob }>;
}

export class LocalFileMapSource implements MapBinarySource {
  constructor(private readonly file: File) {}

  async read(): Promise<{ name: string; blob: Blob }> {
    return { name: this.file.name, blob: this.file };
  }
}

export class BlobMapSource implements MapBinarySource {
  constructor(
    private readonly name: string,
    private readonly blob: Blob,
  ) {}

  async read(): Promise<{ name: string; blob: Blob }> {
    return { name: this.name, blob: this.blob };
  }
}

export const loadGameMap = async (
  source: MapBinarySource,
  requestedSeed?: number,
): Promise<GameMap> => {
  const { name, blob } = await source.read();
  if (blob.size > MAX_FILE_SIZE) {
    throw new Error("Le PNG dépasse la limite de 16 Mo.");
  }

  const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (
    signature.length !== PNG_SIGNATURE.length ||
    PNG_SIGNATURE.some((byte, index) => signature[index] !== byte)
  ) {
    throw new Error("Le fichier sélectionné n'est pas un PNG valide.");
  }

  const bitmap = await createImageBitmap(blob);
  try {
    validateDimensions(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) {
      throw new Error("Impossible de lire les pixels de la carte.");
    }

    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const pixels = new Uint8ClampedArray(image.data);
    const terrain = TerrainMask.fromRgba(bitmap.width, bitmap.height, pixels);
    const solidPixels = terrain.cells.reduce((total, cell) => total + cell, 0);
    if (solidPixels < 100) {
      throw new Error("La carte ne contient pas assez de terrain solide.");
    }

    const seed = normalizeSeed(requestedSeed);
    return {
      name,
      source: "local",
      terrain,
      pixels,
      layout: createAutomaticLayout(terrain, seed),
      seed,
    };
  } finally {
    bitmap.close();
  }
};

const validateDimensions = (width: number, height: number): void => {
  if (width < MIN_MAP_WIDTH || height < MIN_MAP_HEIGHT) {
    throw new Error(
      `La carte doit mesurer au moins ${MIN_MAP_WIDTH} x ${MIN_MAP_HEIGHT} pixels.`,
    );
  }
  if (
    width > MAX_MAP_DIMENSION ||
    height > MAX_MAP_DIMENSION ||
    width * height > MAX_MAP_PIXELS
  ) {
    throw new Error(
      "Cette carte est trop grande pour l'importeur Roper/Shopper actuel.",
    );
  }
};

const createSessionSeed = (): number => {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] || 1;
};

const normalizeSeed = (seed: number | undefined): number => {
  if (seed === undefined) {
    return createSessionSeed();
  }
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffff_ffff) {
    throw new Error("Le seed de la carte est invalide.");
  }
  return seed;
};
