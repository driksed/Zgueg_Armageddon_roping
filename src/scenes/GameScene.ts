import Phaser from "phaser";
import {
  FIXED_STEP,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAX_FRAME_TIME,
  PHYSICS,
  SIMULATION_HZ,
  WATER_DEPTH,
} from "../config";
import { clamp, type Vec2 } from "../core/math";
import {
  type GameSettings,
} from "../gameplay/GameSettings";
import {
  instantiateRound,
  type GameMap,
  type RoundBlueprint,
} from "../maps/GameMap";
import { Sfx } from "../presentation/Sfx";
import { drawZgueg } from "../presentation/ZguegRenderer";
import { resolveZguegIndicatorLayout } from "../presentation/ZguegIndicator";
import { gameSession } from "../session/GameSession";
import { GameSimulation } from "../simulation/GameSimulation";
import { TerrainMask } from "../simulation/TerrainMask";
import type {
  GrenadeFuse,
  InputFrame,
  Tool,
} from "../simulation/types";

interface GameKeys {
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  space: Phaser.Input.Keyboard.Key;
  enter: Phaser.Input.Keyboard.Key;
  rope: Phaser.Input.Keyboard.Key;
  bazooka: Phaser.Input.Keyboard.Key;
  grenade: Phaser.Input.Keyboard.Key;
  parachute: Phaser.Input.Keyboard.Key;
  fuseOne: Phaser.Input.Keyboard.Key;
  fuseTwo: Phaser.Input.Keyboard.Key;
  fuseThree: Phaser.Input.Keyboard.Key;
  fuseFour: Phaser.Input.Keyboard.Key;
  fuseFive: Phaser.Input.Keyboard.Key;
  restart: Phaser.Input.Keyboard.Key;
  debug: Phaser.Input.Keyboard.Key;
  options: Phaser.Input.Keyboard.Key;
  pause: Phaser.Input.Keyboard.Key;
  pauseFallback: Phaser.Input.Keyboard.Key;
  backspace: Phaser.Input.Keyboard.Key;
}

interface PendingEdges {
  usePressed: boolean;
  useReleased: boolean;
  alternatePressed: boolean;
  alternateReleased: boolean;
  selectToolPressed: Tool | null;
  grenadeFusePressed: GrenadeFuse | null;
  restartPressed: boolean;
  backJumpPressed: boolean;
}

interface PlayerIndicator {
  container: Phaser.GameObjects.Container;
  label: Phaser.GameObjects.Text;
}

const EMPTY_EDGES = (): PendingEdges => ({
  usePressed: false,
  useReleased: false,
  alternatePressed: false,
  alternateReleased: false,
  selectToolPressed: null,
  grenadeFusePressed: null,
  restartPressed: false,
  backJumpPressed: false,
});

export class GameScene extends Phaser.Scene {
  private blueprint!: RoundBlueprint;
  private activeMap!: GameMap;
  private terrain!: TerrainMask;
  private simulation!: GameSimulation;
  private keys!: GameKeys;
  private worldGraphics!: Phaser.GameObjects.Graphics;
  private environmentGraphics!: Phaser.GameObjects.Graphics;
  private uiGraphics!: Phaser.GameObjects.Graphics;
  private mapBackground!: Phaser.GameObjects.Rectangle;
  private terrainImage: Phaser.GameObjects.Image | null = null;
  private terrainTexture: Phaser.Textures.CanvasTexture | null = null;
  private timerText!: Phaser.GameObjects.Text;
  private playerOneText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;
  private resultText!: Phaser.GameObjects.Text;
  private grenadeFuseText!: Phaser.GameObjects.Text;
  private readonly toolButtons = new Map<Tool, Phaser.GameObjects.Text>();
  private readonly playerIndicators = new Map<0 | 1, PlayerIndicator>();
  private settings: GameSettings = gameSession.settings;
  private accumulator = 0;
  private previousPlayerPositions: Vec2[] = [];
  private previousProjectilePositions: Vec2[] = [];
  private pendingEdges = EMPTY_EDGES();
  private debugVisible = false;
  private ropeBounceVisual: {
    startedAt: number;
    normal: Vec2;
    speed: number;
  } | null = null;
  private readonly sfx = new Sfx();
  private readonly pauseHandler = (): void => {
    if (this.scene.isActive()) this.openPause(false);
  };
  private readonly optionsHandler = (): void => {
    if (this.scene.isActive()) this.openPause(true);
  };
  private readonly restartHandler = (): void => {
    if (this.scene.isActive()) this.restartRound();
  };
  private readonly unlockSfxHandler = (): void => this.sfx.unlock();

  constructor() {
    super("game");
  }

  init(data: { blueprint?: RoundBlueprint }): void {
    this.settings = gameSession.settings;
    this.blueprint = data.blueprint ?? gameSession.createRoundBlueprint();
    this.accumulator = 0;
    this.pendingEdges = EMPTY_EDGES();
    this.debugVisible = false;
    this.ropeBounceVisual = null;
    this.previousPlayerPositions = [];
    this.previousProjectilePositions = [];
  }

  create(): void {
    this.game.canvas.dataset.scene = "game";
    this.activeMap = instantiateRound(this.blueprint, this.settings);
    this.terrain = this.activeMap.terrain;
    this.simulation = new GameSimulation(
      this.terrain,
      this.activeMap.seed,
      this.activeMap.layout,
      this.settings,
    );

    this.createBackground();
    this.mapBackground = this.add
      .rectangle(0, 0, this.terrain.width, this.terrain.height, 0x050508, 0)
      .setOrigin(0)
      .setDepth(1);
    this.createTerrainTexture(this.activeMap);
    this.environmentGraphics = this.add.graphics().setDepth(4);
    this.worldGraphics = this.add.graphics().setDepth(10);
    this.uiGraphics = this.add.graphics().setDepth(20).setScrollFactor(0);
    this.createInterface();
    this.createKeyboard();
    this.configureCamera(true);
    this.renderFrame();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.textures.exists("active-terrain")) {
        this.textures.remove("active-terrain");
      }
      this.terrainTexture = null;
      this.terrainImage = null;
    });
  }

  update(_time: number, deltaMilliseconds: number): void {
    if (this.captureInputEdges()) {
      return;
    }

    this.accumulator += Math.min(
      deltaMilliseconds / 1000,
      MAX_FRAME_TIME,
    );

    let simulationSteps = 0;
    while (this.accumulator >= FIXED_STEP && simulationSteps < 16) {
      this.captureInterpolationState();
      this.simulation.step(FIXED_STEP, this.createInputFrame());
      this.pendingEdges = EMPTY_EDGES();
      this.accumulator -= FIXED_STEP;
      simulationSteps += 1;
    }

    for (const event of this.simulation.drainEvents()) {
      this.sfx.play(event);
      if (event.type === "explosion" && event.destructive) {
        this.carveTerrainTexture(
          event.position.x,
          event.position.y,
          event.craterRadius,
        );
      }
      if (event.type === "rope-bounced") {
        this.ropeBounceVisual = {
          startedAt: this.time.now,
          normal: { ...event.normal },
          speed: event.speed,
        };
      }
      if (event.type === "health-damaged") {
        this.showDamageFeedback(event.player, event.damage);
      }
    }

    this.updateCamera(deltaMilliseconds / 1000);
    this.renderFrame();
  }

  getSettings(): GameSettings {
    return this.settings;
  }

  restartRound(): void {
    this.activeMap = instantiateRound(this.blueprint, this.settings);
    this.terrain = this.activeMap.terrain;
    this.simulation = new GameSimulation(
      this.terrain,
      this.activeMap.seed,
      this.activeMap.layout,
      this.settings,
    );
    this.mapBackground
      .setSize(this.terrain.width, this.terrain.height)
      .setDisplaySize(this.terrain.width, this.terrain.height)
      .setFillStyle(0x050508, this.activeMap.source === "local" ? 1 : 0);
    this.createTerrainTexture(this.activeMap);
    this.accumulator = 0;
    this.pendingEdges = EMPTY_EDGES();
    this.ropeBounceVisual = null;
    this.previousPlayerPositions = [];
    this.previousProjectilePositions = [];
    this.configureCamera(true);
    this.sfx.play({ type: "restart" });
    this.renderFrame();
  }

  applySettings(settings: GameSettings): void {
    const closesSides = settings.borderMode !== "none";
    const closesBottom = settings.borderMode === "full";
    const outsideClosedBorder = this.simulation.players.some((player) =>
      (closesSides &&
        (player.position.x < player.radius ||
          player.position.x > this.terrain.width - player.radius ||
          player.position.y < player.radius)) ||
      (closesBottom &&
        player.position.y > this.terrain.height - player.radius),
    );
    if (outsideClosedBorder) {
      throw new Error(
        "Le cadre ne peut pas être fermé pendant que le zgueg est hors de l'arène.",
      );
    }

    gameSession.saveSettings(settings);
    this.settings = gameSession.settings;
    this.simulation.applySettings(this.settings);
    this.pendingEdges = EMPTY_EDGES();
    this.renderFrame();
  }

  private createKeyboard(): void {
    const keyboard = this.input.keyboard;
    if (keyboard === null) {
      throw new Error("Keyboard input is required for this prototype");
    }

    this.keys = keyboard.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      enter: Phaser.Input.Keyboard.KeyCodes.ENTER,
      rope: Phaser.Input.Keyboard.KeyCodes.F8,
      bazooka: Phaser.Input.Keyboard.KeyCodes.F1,
      grenade: Phaser.Input.Keyboard.KeyCodes.F2,
      parachute: Phaser.Input.Keyboard.KeyCodes.F7,
      fuseOne: Phaser.Input.Keyboard.KeyCodes.ONE,
      fuseTwo: Phaser.Input.Keyboard.KeyCodes.TWO,
      fuseThree: Phaser.Input.Keyboard.KeyCodes.THREE,
      fuseFour: Phaser.Input.Keyboard.KeyCodes.FOUR,
      fuseFive: Phaser.Input.Keyboard.KeyCodes.FIVE,
      restart: Phaser.Input.Keyboard.KeyCodes.R,
      debug: Phaser.Input.Keyboard.KeyCodes.D,
      options: Phaser.Input.Keyboard.KeyCodes.O,
      pause: Phaser.Input.Keyboard.KeyCodes.ESC,
      pauseFallback: Phaser.Input.Keyboard.KeyCodes.P,
      backspace: Phaser.Input.Keyboard.KeyCodes.BACKSPACE,
    }) as unknown as GameKeys;

    keyboard.addCapture([
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.ENTER,
      Phaser.Input.Keyboard.KeyCodes.F1,
      Phaser.Input.Keyboard.KeyCodes.F2,
      Phaser.Input.Keyboard.KeyCodes.F7,
      Phaser.Input.Keyboard.KeyCodes.F8,
      Phaser.Input.Keyboard.KeyCodes.ONE,
      Phaser.Input.Keyboard.KeyCodes.TWO,
      Phaser.Input.Keyboard.KeyCodes.THREE,
      Phaser.Input.Keyboard.KeyCodes.FOUR,
      Phaser.Input.Keyboard.KeyCodes.FIVE,
      Phaser.Input.Keyboard.KeyCodes.BACKSPACE,
      Phaser.Input.Keyboard.KeyCodes.ESC,
    ]);
    keyboard.on("keydown", this.unlockSfxHandler);
    this.input.on("pointerdown", this.unlockSfxHandler);
    this.keys.pause.on("down", this.pauseHandler);
    this.keys.pauseFallback.on("down", this.pauseHandler);
    this.keys.options.on("down", this.optionsHandler);
    this.keys.restart.on("down", this.restartHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.keys.pause.off("down", this.pauseHandler);
      this.keys.pauseFallback.off("down", this.pauseHandler);
      this.keys.options.off("down", this.optionsHandler);
      this.keys.restart.off("down", this.restartHandler);
      keyboard.off("keydown", this.unlockSfxHandler);
      this.input.off("pointerdown", this.unlockSfxHandler);
    });
  }

  private configureCamera(snap: boolean): void {
    const camera = this.cameras.main;
    camera.setBounds(
      0,
      0,
      this.terrain.width,
      this.terrain.height + WATER_DEPTH,
    );
    camera.setBackgroundColor(0x050508);
    if (snap) {
      const maximumX = Math.max(0, this.terrain.width - GAME_WIDTH);
      const maximumY = Math.max(
        0,
        this.terrain.height + WATER_DEPTH - GAME_HEIGHT,
      );
      camera.setScroll(
        clamp(this.simulation.player.position.x - GAME_WIDTH / 2, 0, maximumX),
        clamp(this.simulation.player.position.y - GAME_HEIGHT / 2, 0, maximumY),
      );
    }
  }

  private updateCamera(delta: number): void {
    const camera = this.cameras.main;
    const projectile = this.simulation.projectiles[0];
    const focus =
      this.simulation.phase === "retreat"
        ? this.simulation.player.position
        : (projectile?.position ?? this.simulation.player.position);
    const maximumX = Math.max(0, this.terrain.width - GAME_WIDTH);
    const maximumY = Math.max(
      0,
      this.terrain.height + WATER_DEPTH - GAME_HEIGHT,
    );
    const desiredX = clamp(focus.x - GAME_WIDTH / 2, 0, maximumX);
    const desiredY = clamp(focus.y - GAME_HEIGHT / 2, 0, maximumY);
    const smoothing = 1 - Math.exp(-7 * Math.min(delta, 0.1));

    camera.scrollX += (desiredX - camera.scrollX) * smoothing;
    camera.scrollY += (desiredY - camera.scrollY) * smoothing;
  }

  private captureInputEdges(): boolean {
    const justDown = Phaser.Input.Keyboard.JustDown;
    const justUp = Phaser.Input.Keyboard.JustUp;

    this.pendingEdges.usePressed ||= justDown(this.keys.space);
    this.pendingEdges.useReleased ||= justUp(this.keys.space);
    this.pendingEdges.alternatePressed ||= justDown(this.keys.enter);
    this.pendingEdges.alternateReleased ||= justUp(this.keys.enter);
    if (justDown(this.keys.rope)) this.pendingEdges.selectToolPressed = "rope";
    if (justDown(this.keys.bazooka)) {
      this.pendingEdges.selectToolPressed = "bazooka";
    }
    if (justDown(this.keys.grenade)) {
      this.pendingEdges.selectToolPressed = "grenade";
    }
    if (justDown(this.keys.parachute)) {
      this.pendingEdges.selectToolPressed = "parachute";
    }
    const fuseKeys: readonly [Phaser.Input.Keyboard.Key, GrenadeFuse][] = [
      [this.keys.fuseOne, 1],
      [this.keys.fuseTwo, 2],
      [this.keys.fuseThree, 3],
      [this.keys.fuseFour, 4],
      [this.keys.fuseFive, 5],
    ];
    for (const [key, fuse] of fuseKeys) {
      if (justDown(key)) this.pendingEdges.grenadeFusePressed = fuse;
    }
    this.pendingEdges.backJumpPressed ||= justDown(this.keys.backspace);

    if (justDown(this.keys.debug)) {
      this.debugVisible = !this.debugVisible;
      this.debugText.setVisible(this.debugVisible);
    }
    return false;
  }

  private openPause(openOptions: boolean): void {
    this.pendingEdges = EMPTY_EDGES();
    this.scene.launch("pause", { openOptions });
    this.scene.pause();
  }

  private createInputFrame(): InputFrame {
    return {
      left: this.keys.left.isDown,
      right: this.keys.right.isDown,
      up: this.keys.up.isDown,
      down: this.keys.down.isDown,
      ...this.pendingEdges,
    };
  }

  private createBackground(): void {
    const background = this.add.graphics();
    background.fillStyle(0x0c0818);
    background.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    background.fillStyle(0x17102b);
    background.fillRect(0, 95, GAME_WIDTH, GAME_HEIGHT - 95);
    background.fillStyle(0x21143b, 0.7);
    background.fillRect(0, 260, GAME_WIDTH, GAME_HEIGHT - 260);

    for (let index = 0; index < 85; index += 1) {
      const x = (index * 149 + 37) % GAME_WIDTH;
      const y = (index * 71 + 53) % 470;
      const bright = index % 7 === 0;
      background.fillStyle(bright ? 0xe9c8ff : 0x76588f, bright ? 0.8 : 0.45);
      background.fillRect(x, y, bright ? 2 : 1, bright ? 2 : 1);
    }

    background.fillStyle(0x4d295d, 0.35);
    background.fillCircle(790, 86, 56);
    background.fillStyle(0xf1c6da, 0.12);
    background.fillCircle(776, 72, 42);
  }

  private createTerrainTexture(map: GameMap): void {
    this.terrainImage?.destroy();
    this.terrainImage = null;
    this.terrainTexture = null;
    if (this.textures.exists("active-terrain")) {
      this.textures.remove("active-terrain");
    }

    const texture = this.textures.createCanvas(
      "active-terrain",
      this.terrain.width,
      this.terrain.height,
    );
    if (texture === null) {
      throw new Error("Unable to create the terrain canvas texture");
    }

    const context = texture.getContext();
    const image = context.createImageData(this.terrain.width, this.terrain.height);

    if (map.pixels !== null) {
      image.data.set(map.pixels);
    } else {
      for (let y = 0; y < this.terrain.height; y += 1) {
        for (let x = 0; x < this.terrain.width; x += 1) {
          if (!this.terrain.isSolid(x, y)) {
            continue;
          }

          const index = (y * this.terrain.width + x) * 4;
          const edge =
            !this.terrain.isSolid(x - 1, y) ||
            !this.terrain.isSolid(x + 1, y) ||
            !this.terrain.isSolid(x, y - 1) ||
            !this.terrain.isSolid(x, y + 1);
          const speckle = ((x * 13 + y * 29) & 31) === 0;

          image.data[index] = edge ? 126 : speckle ? 78 : 54;
          image.data[index + 1] = edge ? 83 : speckle ? 50 : 33;
          image.data[index + 2] = edge ? 159 : speckle ? 102 : 77;
          image.data[index + 3] = 255;
        }
      }
    }

    context.putImageData(image, 0, 0);
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.terrainTexture = texture;
    this.terrainImage = this.add
      .image(0, 0, "active-terrain")
      .setOrigin(0)
      .setDepth(2);
  }

  private carveTerrainTexture(x: number, y: number, radius: number): void {
    if (this.terrainTexture === null) {
      return;
    }

    const context = this.terrainTexture.getContext();
    context.save();
    context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.restore();
    this.terrainTexture.refresh();
  }

  private createInterface(): void {
    const commonStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: '"Courier New", monospace',
      color: "#f9eaff",
      stroke: "#10091d",
      strokeThickness: 4,
    };

    this.playerOneText = this.add
      .text(26, 18, "", {
        ...commonStyle,
        fontSize: "14px",
        color: "#f5aac9",
        fontStyle: "bold",
      })
      .setDepth(30)
      .setScrollFactor(0);

    this.add
      .text(26, 76, "ÉCHAP / P  PAUSE", {
        ...commonStyle,
        fontSize: "11px",
        color: "#75e4ff",
        backgroundColor: "#10091dcc",
        padding: { x: 6, y: 3 },
      })
      .setDepth(30)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", () => this.openPause(false));

    this.timerText = this.add
      .text(GAME_WIDTH / 2, 12, "15.00", {
        ...commonStyle,
        fontSize: "28px",
        fontStyle: "bold",
      })
      .setOrigin(0.5, 0)
      .setDepth(30)
      .setScrollFactor(0);

    this.statusText = this.add
      .text(GAME_WIDTH - 26, 18, "", {
        ...commonStyle,
        fontSize: "14px",
        align: "right",
      })
      .setOrigin(1, 0)
      .setDepth(30)
      .setScrollFactor(0);

    this.messageText = this.add
      .text(GAME_WIDTH / 2, 52, "", {
        ...commonStyle,
        fontSize: "15px",
        align: "center",
        wordWrap: { width: 620 },
      })
      .setOrigin(0.5, 0)
      .setDepth(30)
      .setScrollFactor(0);

    this.helpText = this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT - 58,
        "",
        {
          ...commonStyle,
          fontSize: "10px",
          color: "#cdb7dd",
          align: "center",
        },
      )
      .setOrigin(0.5, 1)
      .setDepth(30)
      .setScrollFactor(0);

    this.toolButtons.clear();
    const tools: readonly [Tool, string][] = [
      ["rope", "F8  CORDE"],
      ["bazooka", "F1  BAZOOKA"],
      ["grenade", "F2  GRENADE"],
      ["parachute", "F7  PARACHUTE"],
    ];
    tools.forEach(([tool, label], index) => {
      const button = this.add
        .text(196 + index * 144, GAME_HEIGHT - 42, label, {
          ...commonStyle,
          fontSize: "11px",
          align: "center",
          fixedWidth: 136,
          backgroundColor: "#17102bdd",
          padding: { x: 8, y: 9 },
        })
        .setDepth(31)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true })
        .on("pointerup", () => {
          this.pendingEdges.selectToolPressed = tool;
        });
      this.toolButtons.set(tool, button);
    });

    this.grenadeFuseText = this.add
      .text(0, 0, "", {
        ...commonStyle,
        fontSize: "11px",
        fontStyle: "bold",
        color: "#ffd166",
        backgroundColor: "#10091ddd",
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5, 1)
      .setDepth(16)
      .setVisible(false);

    this.createPlayerIndicators();

    this.debugText = this.add
      .text(16, 114, "", {
        ...commonStyle,
        fontSize: "11px",
        color: "#8fffd2",
      })
      .setDepth(30)
      .setScrollFactor(0)
      .setVisible(false);

    this.resultText = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, "", {
        ...commonStyle,
        fontSize: "26px",
        fontStyle: "bold",
        align: "center",
        wordWrap: { width: 650 },
      })
      .setOrigin(0.5)
      .setDepth(40)
      .setScrollFactor(0)
      .setVisible(false);
  }

  private renderFrame(): void {
    this.game.canvas.dataset.scene = "game";
    this.game.canvas.dataset.timeRemaining = this.simulation.timeRemaining.toFixed(3);
    this.game.canvas.dataset.waterRise = String(this.settings.waterRise);
    this.game.canvas.dataset.mode = this.simulation.mode;
    this.game.canvas.dataset.activePlayer = String(
      this.simulation.activePlayerIndex + 1,
    );
    this.game.canvas.dataset.turnPhase = this.simulation.phase;
    this.game.canvas.dataset.simulationHz = String(SIMULATION_HZ);
    this.game.canvas.dataset.selectedTool = this.simulation.selectedTool;
    this.game.canvas.dataset.grenadeFuse = String(this.simulation.grenadeFuse);
    this.game.canvas.dataset.bazookaAmmo = String(
      this.simulation.getWeaponAmmo("bazooka"),
    );
    this.game.canvas.dataset.grenadeAmmo = String(
      this.simulation.getWeaponAmmo("grenade"),
    );
    this.game.canvas.dataset.ropeAmmo = "infinity";
    this.game.canvas.dataset.parachuteAmmo = "infinity";
    const liveGrenade = this.simulation.projectiles.find(
      (projectile) => projectile.kind === "grenade",
    );
    this.game.canvas.dataset.grenadeFuseRemaining =
      liveGrenade?.kind === "grenade"
        ? liveGrenade.fuseRemaining.toFixed(3)
        : "";
    this.game.canvas.dataset.projectileCount = String(
      this.simulation.projectiles.length,
    );
    this.game.canvas.dataset.playerOneHealth = String(
      this.simulation.players[0]?.health ?? 0,
    );
    this.game.canvas.dataset.playerTwoHealth = String(
      this.simulation.players[1]?.health ?? 0,
    );
    this.game.canvas.dataset.lastImpactSpeed =
      this.simulation.player.lastImpactSpeed.toFixed(3);
    this.game.canvas.dataset.lastImpactDamage = String(
      this.simulation.player.lastImpactDamage,
    );
    this.game.canvas.dataset.playerOneName =
      this.simulation.players[0]?.name ?? "";
    this.game.canvas.dataset.playerTwoName =
      this.simulation.players[1]?.name ?? "";
    this.game.canvas.dataset.parachute = this.simulation.player.parachuteDeployed
      ? "open"
      : this.simulation.player.parachuteArmed
        ? "armed"
        : "closed";
    this.drawEnvironment();
    this.worldGraphics.clear();
    this.uiGraphics.clear();

    this.drawAimGuide();
    this.drawRope();
    this.drawCrate();
    this.drawTarget();
    this.drawProjectiles();
    this.updateGrenadeFuseText();
    this.drawExplosions();
    this.drawPlayers();
    this.updatePlayerIndicators();
    this.drawWindAndCharge();
    this.drawProjectileIndicator();
    this.updateText();
  }

  private captureInterpolationState(): void {
    this.previousPlayerPositions = this.simulation.players.map((player) => ({
      ...player.position,
    }));
    this.previousProjectilePositions = this.simulation.projectiles.map(
      (projectile) => ({ ...projectile.position }),
    );
  }

  private interpolatePosition(current: Vec2, previous?: Vec2): Vec2 {
    if (previous === undefined) return current;
    const alpha = clamp(this.accumulator / FIXED_STEP, 0, 1);
    return {
      x: previous.x + (current.x - previous.x) * alpha,
      y: previous.y + (current.y - previous.y) * alpha,
    };
  }

  private getPlayerRenderPosition(player: 0 | 1): Vec2 {
    return this.interpolatePosition(
      this.simulation.players[player]!.position,
      this.previousPlayerPositions[player],
    );
  }

  private getProjectileRenderPosition(index: number): Vec2 {
    return this.interpolatePosition(
      this.simulation.projectiles[index]!.position,
      this.previousProjectilePositions[index],
    );
  }

  private drawEnvironment(): void {
    const graphics = this.environmentGraphics;
    const waterY = this.simulation.waterSurface;
    const worldBottom = this.terrain.height + WATER_DEPTH;
    graphics.clear();

    graphics.fillStyle(0x176c91, 0.72);
    graphics.fillRect(0, waterY, this.terrain.width, worldBottom - waterY);
    graphics.fillStyle(0x46d7db, 0.2);
    graphics.fillRect(0, waterY + 5, this.terrain.width, 12);
    graphics.lineStyle(2, 0x8dfff4, 0.9);
    const waveOffset = (this.time.now * 0.025) % 20;
    for (let x = -20; x < this.terrain.width + 20; x += 20) {
      graphics.lineBetween(
        x + waveOffset,
        waterY,
        x + 10 + waveOffset,
        waterY - 3,
      );
      graphics.lineBetween(
        x + 10 + waveOffset,
        waterY - 3,
        x + 20 + waveOffset,
        waterY,
      );
    }

    if (this.settings.borderMode !== "none") {
      graphics.lineStyle(7, 0xb48bcb, 0.9);
      graphics.lineBetween(1, 0, this.terrain.width - 1, 0);
      graphics.lineBetween(1, 0, 1, this.terrain.height);
      graphics.lineBetween(
        this.terrain.width - 1,
        0,
        this.terrain.width - 1,
        this.terrain.height,
      );
      graphics.lineStyle(2, 0xf3d7ff, 0.9);
      graphics.lineBetween(2, 2, this.terrain.width - 2, 2);

      if (this.settings.borderMode === "full") {
        graphics.lineStyle(7, 0xb48bcb, 0.9);
        graphics.lineBetween(
          0,
          this.terrain.height - 1,
          this.terrain.width,
          this.terrain.height - 1,
        );
      }
    }
  }

  private showDamageFeedback(playerId: 0 | 1, damage: number): void {
    const player = this.simulation.players[playerId];
    if (player === undefined) return;
    const text = this.add
      .text(player.position.x, player.position.y - 34, `-${damage}`, {
        fontFamily: '"Courier New", monospace',
        fontSize: "18px",
        color: "#ffec6e",
        fontStyle: "bold",
        stroke: "#54152d",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(35);
    this.tweens.add({
      targets: text,
      y: text.y - 36,
      alpha: 0,
      scale: 1.35,
      duration: 850,
      ease: "Cubic.easeOut",
      onComplete: () => text.destroy(),
    });
  }

  private drawAimGuide(): void {
    if (
      this.simulation.phase !== "active" ||
      (this.simulation.rope.attached &&
        !this.simulation.ropeCommandsAvailable)
    ) {
      return;
    }

    const player = this.simulation.player;
    const position = this.getPlayerRenderPosition(player.id);
    const direction = this.simulation.getAimDirection();
    const length = this.simulation.ropeCommandsAvailable ? 54 : 42;
    const color = this.simulation.ropeCommandsAvailable ? 0x75e4ff : 0xffd36e;

    this.worldGraphics.lineStyle(1, color, 0.75);
    for (let step = 12; step < length; step += 8) {
      this.worldGraphics.lineBetween(
        position.x + direction.x * step,
        position.y + direction.y * step,
        position.x + direction.x * (step + 4),
        position.y + direction.y * (step + 4),
      );
    }
  }

  private drawRope(): void {
    if (!this.simulation.rope.attached) {
      return;
    }

    const rope = this.simulation.rope;
    const points = [
      rope.anchor,
      ...rope.pivots,
      this.getPlayerRenderPosition(this.simulation.activePlayerIndex),
    ];
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1]!;
      const end = points[index]!;
      this.worldGraphics.lineStyle(3, 0x1c1026, 0.9);
      this.worldGraphics.lineBetween(start.x + 1, start.y + 1, end.x + 1, end.y + 1);
      this.worldGraphics.lineStyle(1, 0xf3d7ff, 1);
      this.worldGraphics.lineBetween(start.x, start.y, end.x, end.y);
    }
    this.worldGraphics.fillStyle(0x75e4ff);
    this.worldGraphics.fillCircle(rope.anchor.x, rope.anchor.y, 3);
    this.worldGraphics.fillStyle(0xffd166);
    for (const pivot of rope.pivots) {
      this.worldGraphics.fillCircle(pivot.x, pivot.y, 2);
    }
  }

  private drawCrate(): void {
    if (this.simulation.crate.collected) {
      return;
    }

    const { x, y } = this.simulation.crate.position;
    const bob = Math.sin(this.time.now * 0.005) * 2;
    this.worldGraphics.fillStyle(0x140b20, 0.5);
    this.worldGraphics.fillEllipse(x, y + 12, 27, 7);
    this.worldGraphics.fillStyle(0x3b1c2c);
    this.worldGraphics.fillRect(x - 11, y - 10 + bob, 22, 20);
    this.worldGraphics.fillStyle(0xf0a65a);
    this.worldGraphics.fillRect(x - 9, y - 8 + bob, 18, 16);
    this.worldGraphics.fillStyle(0x7b3b45);
    this.worldGraphics.fillRect(x - 2, y - 8 + bob, 4, 16);
    this.worldGraphics.fillRect(x - 9, y - 2 + bob, 18, 4);
    this.worldGraphics.fillStyle(0xffdf7d);
    this.worldGraphics.fillRect(x - 1, y - 1 + bob, 3, 3);
  }

  private drawTarget(): void {
    if (this.simulation.mode !== "training-roper") return;
    const { x, y } = this.simulation.target.position;
    const alpha = this.simulation.target.hit ? 0.35 : 1;
    this.worldGraphics.fillStyle(0x170c22, 0.6);
    this.worldGraphics.fillEllipse(x, y + 16, 34, 8);
    this.worldGraphics.fillStyle(0xf5e7ff, alpha);
    this.worldGraphics.fillCircle(x, y, 15);
    this.worldGraphics.fillStyle(0xe84f7a, alpha);
    this.worldGraphics.fillCircle(x, y, 11);
    this.worldGraphics.fillStyle(0xffd363, alpha);
    this.worldGraphics.fillCircle(x, y, 6);
    this.worldGraphics.fillStyle(0x4a204f, alpha);
    this.worldGraphics.fillCircle(x, y, 2);
  }

  private drawProjectiles(): void {
    this.simulation.projectiles.forEach((projectile, index) => {
      const position = this.getProjectileRenderPosition(index);
      if (projectile.kind === "grenade") {
        this.worldGraphics.fillStyle(0x14241f);
        this.worldGraphics.fillCircle(
          position.x,
          position.y,
          PHYSICS.grenadeRadius + 2,
        );
        this.worldGraphics.fillStyle(0x8fd36b);
        this.worldGraphics.fillCircle(
          position.x,
          position.y,
          PHYSICS.grenadeRadius,
        );
        this.worldGraphics.fillStyle(0xffd166);
        this.worldGraphics.fillRect(
          position.x - 1,
          position.y - PHYSICS.grenadeRadius - 4,
          3,
          4,
        );
      } else {
        this.worldGraphics.fillStyle(0xfff0a6);
        this.worldGraphics.fillCircle(position.x, position.y, 4);
        this.worldGraphics.fillStyle(0xff6c4f, 0.75);
        this.worldGraphics.fillCircle(
          position.x - projectile.velocity.x * 0.008,
          position.y - projectile.velocity.y * 0.008,
          3,
        );
      }
    });
  }

  private drawExplosions(): void {
    for (const explosion of this.simulation.explosions) {
      const progress = clamp(explosion.age / explosion.duration, 0, 1);
      const radius = explosion.radius * (0.15 + progress * 0.85);
      this.worldGraphics.fillStyle(0xff4f63, (1 - progress) * 0.35);
      this.worldGraphics.fillCircle(explosion.position.x, explosion.position.y, radius);
      this.worldGraphics.fillStyle(0xffd166, (1 - progress) * 0.8);
      this.worldGraphics.fillCircle(
        explosion.position.x,
        explosion.position.y,
        radius * 0.48,
      );
      this.worldGraphics.fillStyle(0xfff1bb, 1 - progress);
      this.worldGraphics.fillCircle(
        explosion.position.x,
        explosion.position.y,
        radius * 0.18,
      );
    }
  }

  private updateGrenadeFuseText(): void {
    const grenade = this.simulation.projectiles.find(
      (projectile) => projectile.kind === "grenade",
    );
    if (grenade?.kind !== "grenade") {
      this.grenadeFuseText.setVisible(false);
      return;
    }
    const displayed = Math.max(
      0.1,
      Math.ceil(grenade.fuseRemaining * 10) / 10,
    );
    const position = this.getProjectileRenderPosition(
      this.simulation.projectiles.indexOf(grenade),
    );
    this.grenadeFuseText
      .setText(`${displayed.toFixed(1)} s`)
      .setPosition(position.x, position.y - 12)
      .setVisible(true);
  }

  private drawPlayers(): void {
    const bounceAge =
      this.ropeBounceVisual === null
        ? Number.POSITIVE_INFINITY
        : (this.time.now - this.ropeBounceVisual.startedAt) / 180;
    const bounceStrength =
      this.ropeBounceVisual === null
        ? 0
        : clamp(1 - bounceAge, 0, 1) *
          clamp(
            this.ropeBounceVisual.speed /
              (PHYSICS.ropeMaxSpeed * this.simulation.motionScale),
            0.25,
            1,
          );
    for (const player of this.simulation.players) {
      const position = this.getPlayerRenderPosition(player.id);
      if (player.parachuteDeployed) this.drawParachute(position, player.id);
      const active = player.id === this.simulation.activePlayerIndex;
      drawZgueg(this.worldGraphics, {
        position,
        velocity: player.velocity,
        facing: player.facing,
        grounded: player.grounded,
        health: player.health,
        airAction: player.airAction,
        rotation: player.rotation,
        mobility: player.mobility,
        slideCause: player.slideCause,
        phase: this.simulation.phase,
        ropeAttached: active && this.simulation.rope.attached,
        selectedTool: active ? this.simulation.selectedTool : "rope",
        chargeRatio: active ? this.simulation.chargeRatio : 0,
        timeMs: this.time.now,
        bounceStrength: active ? bounceStrength : 0,
        bounceNormal: active ? (this.ropeBounceVisual?.normal ?? null) : null,
        playerId: player.id,
        parachuteDeployed: player.parachuteDeployed,
      });
    }
  }

  private drawParachute(position: Vec2, player: 0 | 1): void {
    const color = player === 0 ? 0xf5aac9 : 0x75e4ff;
    const canopyX = position.x + Math.sin(this.time.now * 0.006 + player) * 2;
    const canopyY = position.y - 50;
    this.worldGraphics.lineStyle(1.5, 0xf9eaff, 0.8);
    for (const [canopyOffset, harnessOffset] of [
      [-25, -5],
      [-9, -3],
      [9, 3],
      [25, 5],
    ] as const) {
      this.worldGraphics.lineBetween(
        canopyX + canopyOffset,
        canopyY + 6,
        position.x + harnessOffset,
        position.y - 17,
      );
    }
    this.worldGraphics.fillStyle(0x10091d, 0.95);
    this.worldGraphics.fillEllipse(canopyX, canopyY + 2, 62, 28);
    this.worldGraphics.fillStyle(color);
    this.worldGraphics.fillEllipse(canopyX, canopyY - 1, 57, 23);
    this.worldGraphics.fillStyle(0xf9eaff, 0.8);
    this.worldGraphics.fillTriangle(
      canopyX,
      canopyY - 12,
      canopyX - 7,
      canopyY + 8,
      canopyX + 7,
      canopyY + 8,
    );
    this.worldGraphics.lineStyle(1, 0x10091d, 0.75);
    this.worldGraphics.lineBetween(canopyX, canopyY - 12, canopyX, canopyY + 9);
    this.worldGraphics.lineBetween(canopyX - 16, canopyY - 8, canopyX - 7, canopyY + 8);
    this.worldGraphics.lineBetween(canopyX + 16, canopyY - 8, canopyX + 7, canopyY + 8);
    for (const offset of [-21, -7, 7, 21]) {
      this.worldGraphics.fillStyle(0x10091d, 0.95);
      this.worldGraphics.fillCircle(canopyX + offset, canopyY + 8, 3);
    }
  }

  private createPlayerIndicators(): void {
    this.playerIndicators.clear();
    for (const id of [0, 1] as const) {
      const label = this.add.text(54, 2, "", {
        fontFamily: '"Courier New", monospace',
        fontSize: "10px",
        color: "#fff2ff",
        fontStyle: "bold",
        stroke: "#10091d",
        strokeThickness: 3,
        align: "center",
      }).setOrigin(0.5, 0);
      const container = this.add
        .container(0, 0, [label])
        .setDepth(25)
        .setScrollFactor(0)
        .setVisible(false);
      this.playerIndicators.set(id, {
        container,
        label,
      });
    }
  }

  private updatePlayerIndicators(): void {
    const camera = this.cameras.main;
    let visibleCount = 0;
    for (const id of [0, 1] as const) {
      const indicator = this.playerIndicators.get(id);
      const player = this.simulation.players[id];
      if (indicator === undefined || player === undefined || player.health <= 0) {
        indicator?.container.setVisible(false);
        continue;
      }

      const layout = resolveZguegIndicatorLayout({
        position: this.getPlayerRenderPosition(id),
        parachuteDeployed: player.parachuteDeployed,
        cameraScroll: { x: camera.scrollX, y: camera.scrollY },
        cameraZoom: camera.zoom,
        viewportWidth: GAME_WIDTH,
        viewportHeight: GAME_HEIGHT,
        indicatorWidth: 108,
        indicatorHeight: 28,
        topSafeArea: 74,
        bottomSafeArea: 58,
      });
      indicator.container
        .setPosition(layout.x, layout.y)
        .setVisible(layout.visible);
      if (!layout.visible) continue;

      visibleCount += 1;
      indicator.label.setText(`${player.name}\n${player.health} PV`);
    }
    this.game.canvas.dataset.playerIndicatorCount = String(visibleCount);
  }

  private drawWindAndCharge(): void {
    const centerX = GAME_WIDTH / 2;
    const wind = this.simulation.wind;
    const windWidth = clamp(Math.abs(wind) * 0.42, 12, 48);
    const direction = Math.sign(wind) || 1;

    this.uiGraphics.fillStyle(0x10091d, 0.88);
    this.uiGraphics.fillRoundedRect(14, 10, 196, 58, 8);
    this.uiGraphics.fillRoundedRect(GAME_WIDTH - 210, 10, 196, 58, 8);
    this.uiGraphics.lineStyle(
      this.simulation.activePlayerIndex === 0 ? 3 : 1,
      0xf5aac9,
      0.95,
    );
    this.uiGraphics.strokeRoundedRect(14, 10, 196, 58, 8);
    this.uiGraphics.lineStyle(
      this.simulation.activePlayerIndex === 1 ? 3 : 1,
      0x75e4ff,
      0.95,
    );
    this.uiGraphics.strokeRoundedRect(GAME_WIDTH - 210, 10, 196, 58, 8);
    const firstHealth = this.simulation.players[0]?.health ?? 0;
    const secondHealth = this.simulation.players[1]?.health ?? 0;
    this.uiGraphics.fillStyle(0x2a1839);
    this.uiGraphics.fillRect(26, 53, 170, 7);
    this.uiGraphics.fillRect(GAME_WIDTH - 196, 53, 170, 7);
    this.uiGraphics.fillStyle(0xf5aac9);
    this.uiGraphics.fillRect(26, 53, 1.7 * firstHealth, 7);
    this.uiGraphics.fillStyle(0x75e4ff);
    this.uiGraphics.fillRect(GAME_WIDTH - 196, 53, 1.7 * secondHealth, 7);

    this.uiGraphics.fillStyle(0x090612, 0.9);
    this.uiGraphics.fillRoundedRect(184, GAME_HEIGHT - 52, 592, 46, 9);

    this.uiGraphics.fillStyle(0x10091d, 0.75);
    this.uiGraphics.fillRoundedRect(centerX - 66, 88, 132, 27, 7);
    this.uiGraphics.lineStyle(3, 0x82d8ff, 1);
    this.uiGraphics.lineBetween(
      centerX - direction * 3,
      101,
      centerX + direction * windWidth,
      101,
    );
    this.uiGraphics.fillStyle(0x82d8ff);
    this.uiGraphics.fillTriangle(
      centerX + direction * (windWidth + 6),
      101,
      centerX + direction * windWidth,
      96,
      centerX + direction * windWidth,
      106,
    );

    if (this.simulation.chargeRatio > 0) {
      this.uiGraphics.fillStyle(0x10091d, 0.9);
      this.uiGraphics.fillRect(centerX - 92, GAME_HEIGHT - 48, 184, 14);
      this.uiGraphics.fillStyle(0xffc857);
      this.uiGraphics.fillRect(
        centerX - 89,
        GAME_HEIGHT - 45,
        178 * this.simulation.chargeRatio,
        8,
      );
    }

    if (this.debugVisible) {
      this.uiGraphics.fillStyle(0x050208, 0.82);
      this.uiGraphics.fillRoundedRect(8, 108, 330, 350, 8);
      this.uiGraphics.lineStyle(1, 0x8fffd2, 0.45);
      this.uiGraphics.strokeRoundedRect(8, 108, 330, 350, 8);
    }
  }

  private drawProjectileIndicator(): void {
    if (this.simulation.phase !== "retreat") {
      return;
    }

    const projectile = this.simulation.projectiles[0];
    if (projectile === undefined) {
      return;
    }

    const camera = this.cameras.main;
    const screenX = projectile.position.x - camera.scrollX;
    const screenY = projectile.position.y - camera.scrollY;
    const margin = 34;
    if (
      screenX >= margin &&
      screenX <= GAME_WIDTH - margin &&
      screenY >= margin &&
      screenY <= GAME_HEIGHT - margin
    ) {
      return;
    }

    const centerX = GAME_WIDTH / 2;
    const centerY = GAME_HEIGHT / 2;
    const angle = Math.atan2(screenY - centerY, screenX - centerX);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const horizontalScale = (GAME_WIDTH / 2 - margin) / Math.max(Math.abs(cosine), 1e-5);
    const verticalScale = (GAME_HEIGHT / 2 - margin) / Math.max(Math.abs(sine), 1e-5);
    const distance = Math.min(horizontalScale, verticalScale);
    const x = centerX + cosine * distance;
    const y = centerY + sine * distance;
    const perpendicularX = -sine;
    const perpendicularY = cosine;

    this.uiGraphics.fillStyle(0xffd166, 0.95);
    this.uiGraphics.fillTriangle(
      x + cosine * 11,
      y + sine * 11,
      x - cosine * 8 + perpendicularX * 7,
      y - sine * 8 + perpendicularY * 7,
      x - cosine * 8 - perpendicularX * 7,
      y - sine * 8 - perpendicularY * 7,
    );
  }

  private updateText(): void {
    const simulation = this.simulation;
    const toolNames: Record<Tool, string> = {
      rope: "CORDE",
      bazooka: "BAZOOKA",
      grenade: "GRENADE",
      parachute: "PARACHUTE",
    };
    const tool = toolNames[simulation.selectedTool];
    const crate = simulation.crate.collected ? "OK" : "À PRENDRE";
    const rope = simulation.rope.attached
      ? `${simulation.rope.length.toFixed(0)} px`
      : "LIBRE";

    const displayedTime = simulation.phase === "retreat"
      ? simulation.retreatRemaining
      : simulation.timeRemaining;
    this.timerText.setText(
      simulation.phase === "countdown"
        ? `J${simulation.activePlayerIndex + 1}`
        : simulation.phase === "retreat"
          ? `REPLI ${displayedTime.toFixed(1)}`
          : simulation.phase === "settling"
            ? "STABILISATION"
            : `TOUR ${simulation.turnNumber}  ${displayedTime.toFixed(1)}`,
    );
    this.timerText.setColor(displayedTime <= 5 ? "#ff6d7f" : "#f9eaff");
    const first = simulation.players[0];
    const second = simulation.players[1];
    this.playerOneText.setText(
      first === undefined ? "" : `JOUEUR 1\n${first.health} PV`,
    );
    this.statusText.setText(
      second === undefined ? "" : `JOUEUR 2\n${second.health} PV`,
    );
    this.messageText.setText(simulation.message);

    const parachute = simulation.player.parachuteDeployed
      ? simulation.ropeCommandsAvailable
        ? "VOILE OUVERTE — ESPACE TIR CORDE — ENTRÉE REROPE ARRIÈRE"
        : "VOILE OUVERTE — ESPACE POUR LARGUER — ENTRÉE POUR ATTAQUER"
      : simulation.player.parachuteArmed
        ? "PARACHUTE ARMÉ — CORDE DISPONIBLE — OUVERTURE AUTOMATIQUE EN CHUTE"
        : "";
    const liveGrenade = simulation.projectiles.find(
      (projectile) => projectile.kind === "grenade",
    );
    const hint = parachute ||
      (simulation.selectedTool === "grenade"
        ? liveGrenade?.kind === "grenade"
          ? `GRENADE EN VOL — MÈCHE ${Math.max(0.1, Math.ceil(liveGrenade.fuseRemaining * 10) / 10).toFixed(1)} s`
          : `MÈCHE ${simulation.grenadeFuse} s — 1 À 5 POUR RÉGLER — ESPACE CHARGE — ENTRÉE DROP`
        : simulation.selectedTool === "parachute"
          ? "PARACHUTE ARMÉ — ESPACE TIR/LÂCHER CORDE — ENTRÉE REROPE ARRIÈRE"
          : simulation.selectedTool === "rope"
            ? "ESPACE TIR/LÂCHER — ENTRÉE REROPE ARRIÈRE — FLÈCHES PILOTAGE"
            : "ESPACE CHARGE — ENTRÉE DROP DEPUIS CORDE OU PARACHUTE");
    this.helpText.setText(`${tool}  •  CAISSE ${crate}  •  ${hint}`);
    for (const [candidate, button] of this.toolButtons) {
      const selected = candidate === simulation.selectedTool;
      const ammo =
        candidate === "bazooka" || candidate === "grenade"
          ? simulation.getWeaponAmmo(candidate)
          : null;
      button
        .setText(
          candidate === "grenade"
            ? `F2  GRENADE ${ammo}  ${simulation.grenadeFuse} s`
            : candidate === "rope"
              ? "F8  CORDE  ∞"
              : candidate === "bazooka"
                ? `F1  BAZOOKA  ${ammo}`
                : "F7  PARACHUTE  ∞",
        )
        .setColor(selected ? "#10091d" : "#d8c3e6")
        .setBackgroundColor(selected ? "#75e4ff" : "#17102b")
        .setAlpha(ammo === 0 ? 0.45 : 1);
    }

    this.debugText.setText(
      [
        `POS ${simulation.player.position.x.toFixed(1)}, ${simulation.player.position.y.toFixed(1)}`,
        `VEL ${simulation.player.velocity.x.toFixed(1)}, ${simulation.player.velocity.y.toFixed(1)}`,
        `SOL ${simulation.player.grounded ? "OUI" : "NON"}`,
        `MOBILITÉ ${simulation.player.mobility}`,
        `GLISSE ${simulation.player.slideCause}`,
        `NORMALE ${simulation.player.supportNormal === null ? "-" : `${simulation.player.supportNormal.x.toFixed(2)}, ${simulation.player.supportNormal.y.toFixed(2)}`}`,
        `IMPACT ${simulation.player.lastImpactSpeed.toFixed(1)} / DÉGÂTS ${simulation.player.lastImpactDamage}`,
        `NORMALE I ${simulation.player.lastImpactNormal === null ? "-" : `${simulation.player.lastImpactNormal.x.toFixed(2)}, ${simulation.player.lastImpactNormal.y.toFixed(2)}`}`,
        `SEUILS ${(PHYSICS.impactDamageSafeSpeed * simulation.motionScale).toFixed(0)}-${(PHYSICS.impactDamageFullSpeed * simulation.motionScale).toFixed(0)}`,
        `REBOND C ${simulation.isRopeStrongBounceArmed ? "FORT" : "AMORTI"} / ${this.ropeBounceVisual?.speed.toFixed(1) ?? "-"}`,
        `BUDGET C ${simulation.ropeBounceEnergyBudget?.toFixed(1) ?? "LIBRE"}`,
        `AIR ${simulation.player.airAction}`,
        `DOUBLE ${simulation.backflipWindowRemaining.toFixed(2)} s`,
        `VITESSE ${this.settings.motionSpeed} %`,
        `MOTEUR ${SIMULATION_HZ} Hz / 16.16`,
        `ROT ${simulation.player.rotation.toFixed(2)} rad`,
        `CORDE ${rope}`,
        `PIVOTS ${simulation.rope.pivots.length}`,
        `FIXE ${simulation.ropeFixedLength.toFixed(1)} px`,
        `ANGLE C ${simulation.rope.aimElevation.toFixed(1)}°`,
        `ANGLE B ${simulation.bazookaAimElevation.toFixed(1)}°`,
        `VENT ${simulation.wind.toFixed(1)} px/s²`,
        `EAU Y=${simulation.waterSurface.toFixed(0)}`,
        `MODE ${simulation.mode}`,
        `JOUEUR ${simulation.activePlayerIndex + 1} / TOUR ${simulation.turnNumber}`,
        `OUTIL ${tool} / MÈCHE ${simulation.grenadeFuse}`,
        `MUNITIONS B${simulation.getWeaponAmmo("bazooka")} / G${simulation.getWeaponAmmo("grenade")} / C∞ / P∞`,
        `PARACHUTE ${simulation.player.parachuteDeployed ? "OUVERT" : simulation.player.parachuteArmed ? "ARMÉ" : "FERMÉ"}`,
      ].join("\n"),
    );

    const finished = simulation.phase === "success" || simulation.phase === "failure";
    const countingDown = simulation.phase === "countdown";
    this.resultText.setVisible(finished || countingDown);
    this.resultText.setColor(
      simulation.phase === "success" ? "#8fffc1" : "#ff8192",
    );
    this.resultText.setText(
      countingDown
        ? `JOUEUR ${simulation.activePlayerIndex + 1}\n${Math.max(1, Math.ceil(simulation.countdownRemaining))}`
        : finished
          ? `${simulation.mode === "roper-2p" ? "MATCH TERMINÉ" : simulation.phase === "success" ? "TOUR VALIDÉ" : "TOUR RATÉ"}\n${simulation.message}\n\nR pour recommencer`
          : "",
    );
    this.helpText.setAlpha(finished ? 0.35 : 1);
  }
}
