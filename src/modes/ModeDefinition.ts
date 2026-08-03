export type GameModeId =
  | "training-roper"
  | "roper-2p"
  | "shopper"
  | "rope-race";

export type PlayableGameModeId = "training-roper" | "roper-2p";

export interface ModeDefinition {
  id: GameModeId;
  name: string;
  description: string;
  available: boolean;
}

export const MODES: readonly ModeDefinition[] = [
  {
    id: "training-roper",
    name: "Entraînement Roper",
    description: "Caisse, arsenal et repli contre la montre.",
    available: true,
  },
  {
    id: "roper-2p",
    name: "Roper 2 joueurs",
    description: "Duel local alterné, CBA, AFR et élimination.",
    available: true,
  },
  {
    id: "shopper",
    name: "Shopper",
    description: "Achats tactiques et arsenal renouvelé.",
    available: false,
  },
  {
    id: "rope-race",
    name: "RopeRace",
    description: "Course pure à la corde.",
    available: false,
  },
];

export const isPlayableMode = (
  mode: GameModeId,
): mode is PlayableGameModeId =>
  mode === "training-roper" || mode === "roper-2p";
