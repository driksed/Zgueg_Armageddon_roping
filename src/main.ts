import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "./config";
import { GameScene } from "./scenes/GameScene";
import { HomeScene } from "./scenes/HomeScene";
import { PauseScene } from "./scenes/PauseScene";
import "./style.css";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#0c0818",
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
  },
  scene: [HomeScene, GameScene, PauseScene],
});

window.addEventListener("beforeunload", () => game.destroy(true));
