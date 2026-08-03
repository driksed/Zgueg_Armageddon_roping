import { PHYSICS } from "../config";
import { distanceSquared, type Vec2 } from "../core/math";
import { Random } from "../core/Random";
import { TerrainMask } from "../simulation/TerrainMask";
import type { SimulationLayout } from "../simulation/types";
import type { PlayableGameModeId } from "../modes/ModeDefinition";

const farthestFrom = (origin: Vec2, positions: readonly Vec2[]): Vec2 => {
  let farthest = positions[0]!;
  let farthestDistance = distanceSquared(origin, farthest);

  for (const position of positions.slice(1)) {
    const candidateDistance = distanceSquared(origin, position);
    if (candidateDistance > farthestDistance) {
      farthest = position;
      farthestDistance = candidateDistance;
    }
  }

  return farthest;
};

export const createAutomaticLayout = (
  terrain: TerrainMask,
  seed: number,
  maximumY = terrain.height,
  mode: PlayableGameModeId = "training-roper",
): SimulationLayout => {
  const random = new Random(seed);
  const positions = terrain
    .findStandablePositions(PHYSICS.playerRadius + 2, 8)
    .filter(
      (position) =>
        position.y + PHYSICS.playerRadius + 2 < maximumY,
    );

  if (positions.length < 3) {
    throw new Error("La carte ne contient pas assez de surfaces praticables.");
  }

  const playerSpawn = random.pick(positions);
  const targetMinimumDistance = Math.min(
    430,
    Math.max(180, terrain.width * 0.24),
  );
  const distantTargets = positions.filter(
    (position) =>
      distanceSquared(position, playerSpawn) >=
      targetMinimumDistance * targetMinimumDistance,
  );
  const distantPosition =
    distantTargets.length > 0
      ? random.pick(distantTargets)
      : farthestFrom(playerSpawn, positions);
  const playerSpawns =
    mode === "roper-2p"
      ? [{ ...playerSpawn }, { ...distantPosition }]
      : [{ ...playerSpawn }];
  const targetPosition = mode === "training-roper" ? distantPosition : null;

  const crateMinimumDistance = Math.min(180, Math.max(85, terrain.width * 0.08));
  const cratePositions = positions.filter(
    (position) =>
      distanceSquared(position, playerSpawn) >=
        crateMinimumDistance * crateMinimumDistance &&
      playerSpawns.every(
        (spawn) =>
          distanceSquared(position, spawn) >=
          crateMinimumDistance * crateMinimumDistance,
      ),
  );
  const fallbackOrigin = targetPosition ?? playerSpawns[1] ?? playerSpawn;
  const usableCrates =
    cratePositions.length > 0
      ? cratePositions
      : [farthestFrom(fallbackOrigin, positions)];
  const crateOffset = Math.floor(random.next() * usableCrates.length);
  const orderedCrates = Array.from(
    { length: Math.min(8, usableCrates.length) },
    (_, index) =>
      usableCrates[
        (crateOffset + index * Math.max(1, Math.floor(usableCrates.length / 8))) %
          usableCrates.length
      ]!,
  );

  return {
    mode,
    playerSpawns,
    targetPosition: targetPosition === null ? null : { ...targetPosition },
    cratePositions: orderedCrates.map((position) => ({ ...position })),
  };
};
