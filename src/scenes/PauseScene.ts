import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { OptionsDialog } from "../ui/OptionsDialog";
import type { GameScene } from "./GameScene";

interface PauseData {
  openOptions?: boolean;
}

export class PauseScene extends Phaser.Scene {
  private gameScene!: GameScene;
  private escapeKey!: Phaser.Input.Keyboard.Key;
  private pauseKey!: Phaser.Input.Keyboard.Key;
  private optionsKey!: Phaser.Input.Keyboard.Key;
  private optionsDialog: OptionsDialog | null = null;
  private optionsOpen = false;
  private openOptionsOnCreate = false;
  private suppressResumeUntil = 0;
  private readonly togglePauseHandler = (): void => {
    if (!this.optionsOpen && this.time.now >= this.suppressResumeUntil) {
      this.resumeGame();
    }
  };

  constructor() {
    super("pause");
  }

  init(data: PauseData): void {
    this.openOptionsOnCreate = data.openOptions === true;
  }

  create(): void {
    this.game.canvas.dataset.scene = "pause";
    this.suppressResumeUntil = this.time.now + 120;
    this.gameScene = this.scene.get("game") as GameScene;
    const graphics = this.add.graphics();
    graphics.fillStyle(0x050208, 0.82);
    graphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    graphics.fillStyle(0x160b21, 0.98);
    graphics.fillRoundedRect(285, 76, 390, 390, 12);
    graphics.lineStyle(2, 0x8b5eb0, 1);
    graphics.strokeRoundedRect(285, 76, 390, 390, 12);
    graphics.fillStyle(0xef779f, 1);
    graphics.fillRect(285, 76, 390, 7);

    this.add
      .text(GAME_WIDTH / 2, 111, "PAUSE", {
        fontFamily: '"Courier New", monospace',
        fontSize: "32px",
        color: "#f5aac9",
        fontStyle: "bold",
      })
      .setOrigin(0.5, 0);
    this.add
      .text(GAME_WIDTH / 2, 153, "LA PHYSIQUE ATTEND. LE ZGUEG AUSSI.", {
        fontFamily: '"Courier New", monospace',
        fontSize: "10px",
        color: "#75e4ff",
      })
      .setOrigin(0.5, 0);

    this.createButton(342, 200, "REPRENDRE", () => this.resumeGame(), true);
    this.createButton(342, 255, "RECOMMENCER", () => {
      this.gameScene.restartRound();
      this.resumeGame();
    });
    this.createButton(342, 310, "OPTIONS", () => this.openOptions());
    this.createButton(342, 365, "ACCUEIL", () => this.returnHome());

    const keyboard = this.input.keyboard;
    if (keyboard === null) throw new Error("Keyboard input is required");
    this.escapeKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.pauseKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.optionsKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.O);
    this.escapeKey.on("down", this.togglePauseHandler);
    this.pauseKey.on("down", this.togglePauseHandler);
    this.optionsKey.on("down", this.openOptions, this);
    this.optionsDialog = new OptionsDialog();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.optionsDialog?.destroy();
      this.optionsDialog = null;
      this.escapeKey.off("down", this.togglePauseHandler);
      this.pauseKey.off("down", this.togglePauseHandler);
      this.optionsKey.off("down", this.openOptions, this);
    });

    if (this.openOptionsOnCreate) this.openOptions();
  }

  private createButton(
    x: number,
    y: number,
    label: string,
    action: () => void,
    primary = false,
  ): void {
    this.add
      .text(x, y, label, {
        fontFamily: '"Courier New", monospace',
        fontSize: "17px",
        color: primary ? "#170914" : "#fff2ff",
        backgroundColor: primary ? "#f5aac9" : "#281638",
        padding: { x: 24, y: 12 },
        fixedWidth: 276,
        align: "center",
      })
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", action);
  }

  private openOptions(): void {
    if (this.optionsOpen) return;
    this.optionsOpen = true;
    this.optionsDialog?.open(this.gameScene.getSettings(), {
      onApply: (settings) => {
        this.gameScene.applySettings(settings);
        this.optionsOpen = false;
      },
      onCancel: () => {
        this.optionsOpen = false;
        this.suppressResumeUntil = this.time.now + 100;
      },
    });
  }

  private resumeGame(): void {
    this.game.canvas.dataset.scene = "game";
    this.scene.stop();
    this.scene.resume("game");
  }

  private returnHome(): void {
    this.scene.stop("game");
    this.scene.start("home");
  }
}
