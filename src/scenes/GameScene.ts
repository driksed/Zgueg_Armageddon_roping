import Phaser from "phaser";
import {
  FIXED_STEP,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAX_FRAME_TIME,
  PHYSICS,
  WATER_DEPTH,
} from "../config";
import { clamp } from "../core/math";
import {
  DEFAULT_GAME_SETTINGS,
  normalizeGameSettings,
  type GameSettings,
} from "../gameplay/GameSettings";
import {
  createPrototypeGameMap,
  type GameMap,
} from "../maps/GameMap";
import { loadGameMap, LocalFileMapSource } from "../maps/MapLoader";
import { createAutomaticLayout } from "../maps/MapPlacement";
import { Sfx } from "../presentation/Sfx";
import { GameSimulation } from "../simulation/GameSimulation";
import { TerrainMask } from "../simulation/TerrainMask";
import type { InputFrame } from "../simulation/types";

interface GameKeys {
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  space: Phaser.Input.Keyboard.Key;
  enter: Phaser.Input.Keyboard.Key;
  rope: Phaser.Input.Keyboard.Key;
  bazooka: Phaser.Input.Keyboard.Key;
  ropeFallback: Phaser.Input.Keyboard.Key;
  bazookaFallback: Phaser.Input.Keyboard.Key;
  restart: Phaser.Input.Keyboard.Key;
  debug: Phaser.Input.Keyboard.Key;
  options: Phaser.Input.Keyboard.Key;
}

interface PendingEdges {
  usePressed: boolean;
  useReleased: boolean;
  alternatePressed: boolean;
  alternateReleased: boolean;
  selectRopePressed: boolean;
  selectBazookaPressed: boolean;
  restartPressed: boolean;
}

const EMPTY_EDGES = (): PendingEdges => ({
  usePressed: false,
  useReleased: false,
  alternatePressed: false,
  alternateReleased: false,
  selectRopePressed: false,
  selectBazookaPressed: false,
  restartPressed: false,
});

export class GameScene extends Phaser.Scene {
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
  private statusText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;
  private resultText!: Phaser.GameObjects.Text;
  private importText!: Phaser.GameObjects.Text;
  private optionsText!: Phaser.GameObjects.Text;
  private optionsPanel: HTMLDivElement | null = null;
  private settings: GameSettings = DEFAULT_GAME_SETTINGS;
  private accumulator = 0;
  private pendingEdges = EMPTY_EDGES();
  private debugVisible = false;
  private loadingMap = false;
  private optionsOpen = false;
  private readonly sfx = new Sfx();

  constructor() {
    super("game");
  }

  create(): void {
    this.settings = this.loadSettings();
    this.activeMap = createPrototypeGameMap();
    this.terrain = this.activeMap.terrain;
    this.terrain.setBorderMode(this.settings.borderMode);
    this.activeMap.layout = createAutomaticLayout(
      this.terrain,
      this.activeMap.seed,
      this.terrain.height - this.settings.waterRise,
    );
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
    this.createMapImport();
    this.createOptionsPanel();
    this.configureCamera(true);
    this.renderFrame();
  }

  update(_time: number, deltaMilliseconds: number): void {
    this.captureInputEdges();

    if (this.loadingMap || this.optionsOpen) {
      this.renderFrame();
      return;
    }

    this.accumulator += Math.min(
      deltaMilliseconds / 1000,
      MAX_FRAME_TIME,
    );

    let simulationSteps = 0;
    while (this.accumulator >= FIXED_STEP && simulationSteps < 16) {
      this.simulation.step(FIXED_STEP, this.createInputFrame());
      this.pendingEdges = EMPTY_EDGES();
      this.accumulator -= FIXED_STEP;
      simulationSteps += 1;
    }

    for (const event of this.simulation.drainEvents()) {
      this.sfx.play(event);
      if (event.type === "explosion" && event.destructive) {
        this.carveTerrainTexture(event.position.x, event.position.y, event.radius);
      }
    }

    this.updateCamera(deltaMilliseconds / 1000);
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
      ropeFallback: Phaser.Input.Keyboard.KeyCodes.ONE,
      bazookaFallback: Phaser.Input.Keyboard.KeyCodes.TWO,
      restart: Phaser.Input.Keyboard.KeyCodes.R,
      debug: Phaser.Input.Keyboard.KeyCodes.D,
      options: Phaser.Input.Keyboard.KeyCodes.O,
    }) as unknown as GameKeys;

    keyboard.addCapture([
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.ENTER,
      Phaser.Input.Keyboard.KeyCodes.F1,
      Phaser.Input.Keyboard.KeyCodes.F8,
    ]);
    keyboard.on("keydown", () => this.sfx.unlock());
    this.input.on("pointerdown", () => this.sfx.unlock());
  }

  private createMapImport(): void {
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/png,.png";
    fileInput.hidden = true;
    document.body.append(fileInput);

    this.importText = this.add
      .text(18, 43, "IMPORTER PNG", {
        fontFamily: '"Courier New", monospace',
        fontSize: "12px",
        color: "#75e4ff",
        backgroundColor: "#10091dcc",
        padding: { x: 7, y: 4 },
      })
      .setDepth(35)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    this.importText.on("pointerdown", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file !== undefined) {
        void this.importMap(file);
      }
      fileInput.value = "";
    });

    const preventDropNavigation = (event: DragEvent): void => {
      event.preventDefault();
      if (event.dataTransfer !== null) {
        event.dataTransfer.dropEffect = "copy";
      }
    };
    const importDroppedMap = (event: DragEvent): void => {
      event.preventDefault();
      const file = event.dataTransfer?.files[0];
      if (file !== undefined) {
        void this.importMap(file);
      }
    };

    this.game.canvas.addEventListener("dragover", preventDropNavigation);
    this.game.canvas.addEventListener("drop", importDroppedMap);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.canvas.removeEventListener("dragover", preventDropNavigation);
      this.game.canvas.removeEventListener("drop", importDroppedMap);
      fileInput.remove();
    });
  }

  private createOptionsPanel(): void {
    this.optionsText = this.add
      .text(18, 74, "OPTIONS", {
        fontFamily: '"Courier New", monospace',
        fontSize: "12px",
        color: "#ffd166",
        backgroundColor: "#10091dcc",
        padding: { x: 7, y: 4 },
      })
      .setDepth(35)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    this.optionsText.on("pointerdown", () => this.openOptions());

    const panel = document.createElement("div");
    panel.className = "options-overlay";
    panel.hidden = true;
    panel.innerHTML = `
      <form class="options-card">
        <p class="options-kicker">Configuration du terrain</p>
        <h2>Options de partie</h2>
        <label>
          Cadre
          <select name="borderMode">
            <option value="full">Cadre complet</option>
            <option value="none">Aucun cadre</option>
            <option value="top-and-sides">Haut et côtés</option>
          </select>
        </label>
        <div class="options-grid">
          <label>
            Temps du tour
            <input name="turnDuration" type="number" min="5" max="120" step="1" />
          </label>
          <label>
            Temps de repli
            <input name="retreatDuration" type="number" min="0" max="30" step="1" />
          </label>
        </div>
        <label>
          Montée de l'eau : <output data-water-output>0 px</output>
          <input name="waterRise" type="range" min="0" max="200" step="1" />
        </label>
        <label class="options-check">
          <input name="destructibleTerrain" type="checkbox" />
          Terrain destructible
        </label>
        <p class="options-error" role="alert"></p>
        <div class="options-actions">
          <button type="button" data-options-cancel>Annuler</button>
          <button type="submit">Appliquer et recommencer</button>
        </div>
      </form>
    `;
    document.body.append(panel);
    this.optionsPanel = panel;

    const form = panel.querySelector("form");
    const waterInput = panel.querySelector<HTMLInputElement>(
      'input[name="waterRise"]',
    );
    const waterOutput = panel.querySelector<HTMLOutputElement>(
      "[data-water-output]",
    );
    if (form === null || waterInput === null || waterOutput === null) {
      throw new Error("Unable to create the options form");
    }

    waterInput.addEventListener("input", () => {
      waterOutput.value = `${waterInput.value} px`;
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.applyOptions(form);
    });
    panel
      .querySelector("[data-options-cancel]")
      ?.addEventListener("click", () => this.closeOptions());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      panel.remove();
      this.optionsPanel = null;
    });
  }

  private openOptions(): void {
    const panel = this.optionsPanel;
    if (panel === null) {
      return;
    }

    const border = panel.querySelector<HTMLSelectElement>(
      'select[name="borderMode"]',
    );
    const turn = panel.querySelector<HTMLInputElement>(
      'input[name="turnDuration"]',
    );
    const retreat = panel.querySelector<HTMLInputElement>(
      'input[name="retreatDuration"]',
    );
    const water = panel.querySelector<HTMLInputElement>(
      'input[name="waterRise"]',
    );
    const destructible = panel.querySelector<HTMLInputElement>(
      'input[name="destructibleTerrain"]',
    );
    const waterOutput = panel.querySelector<HTMLOutputElement>(
      "[data-water-output]",
    );

    if (border !== null) border.value = this.settings.borderMode;
    if (turn !== null) turn.value = String(this.settings.turnDuration);
    if (retreat !== null) retreat.value = String(this.settings.retreatDuration);
    if (water !== null) water.value = String(this.settings.waterRise);
    if (destructible !== null) {
      destructible.checked = this.settings.destructibleTerrain;
    }
    if (waterOutput !== null) {
      waterOutput.value = `${this.settings.waterRise} px`;
    }

    panel.hidden = false;
    this.optionsOpen = true;
  }

  private closeOptions(): void {
    if (this.optionsPanel !== null) {
      this.optionsPanel.hidden = true;
    }
    this.optionsOpen = false;
  }

  private applyOptions(form: HTMLFormElement): void {
    const values = new FormData(form);
    const nextSettings = normalizeGameSettings({
      borderMode: String(values.get("borderMode")) as GameSettings["borderMode"],
      turnDuration: Number(values.get("turnDuration")),
      retreatDuration: Number(values.get("retreatDuration")),
      waterRise: Number(values.get("waterRise")),
      destructibleTerrain: values.get("destructibleTerrain") === "on",
    });
    const error = form.querySelector<HTMLElement>(".options-error");

    try {
      const layout = createAutomaticLayout(
        this.terrain,
        this.activeMap.seed,
        this.terrain.height - nextSettings.waterRise,
      );
      this.settings = nextSettings;
      this.activeMap.layout = layout;
      this.terrain.setBorderMode(nextSettings.borderMode);
      this.simulation = new GameSimulation(
        this.terrain,
        this.activeMap.seed,
        layout,
        nextSettings,
      );
      localStorage.setItem("zgueg-game-settings", JSON.stringify(nextSettings));
      this.accumulator = 0;
      this.pendingEdges = EMPTY_EDGES();
      this.configureCamera(true);
      this.closeOptions();
    } catch (caught) {
      if (error !== null) {
        error.textContent =
          caught instanceof Error ? caught.message : "Réglages impossibles.";
      }
    }
  }

  private loadSettings(): GameSettings {
    try {
      const stored = localStorage.getItem("zgueg-game-settings");
      return stored === null
        ? { ...DEFAULT_GAME_SETTINGS }
        : normalizeGameSettings(JSON.parse(stored) as Partial<GameSettings>);
    } catch {
      return { ...DEFAULT_GAME_SETTINGS };
    }
  }

  private async importMap(file: File): Promise<void> {
    if (this.loadingMap) {
      return;
    }

    this.loadingMap = true;
    this.simulation.message = `Analyse de ${file.name}...`;
    this.importText.setText("ANALYSE...");
    this.renderFrame();

    try {
      const map = await loadGameMap(new LocalFileMapSource(file));
      this.assertTextureSupported(map);
      this.applyGameMap(map);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Import impossible.";
      this.simulation.message = message;
      this.importText.setText("IMPORTER PNG");
    } finally {
      this.loadingMap = false;
    }
  }

  private assertTextureSupported(map: GameMap): void {
    const renderer = this.game.renderer as unknown as {
      gl?: WebGLRenderingContext;
    };
    const maximum = renderer.gl?.getParameter(renderer.gl.MAX_TEXTURE_SIZE) as
      | number
      | undefined;

    if (
      maximum !== undefined &&
      (map.terrain.width > maximum || map.terrain.height > maximum)
    ) {
      throw new Error(
        `Cette carte dépasse la texture maximale de ${maximum} px du navigateur.`,
      );
    }
  }

  private applyGameMap(map: GameMap): void {
    map.terrain.setBorderMode(this.settings.borderMode);
    map.layout = createAutomaticLayout(
      map.terrain,
      map.seed,
      map.terrain.height - this.settings.waterRise,
    );
    this.activeMap = map;
    this.terrain = map.terrain;
    this.simulation = new GameSimulation(
      map.terrain,
      map.seed,
      map.layout,
      this.settings,
    );
    this.mapBackground
      .setSize(map.terrain.width, map.terrain.height)
      .setDisplaySize(map.terrain.width, map.terrain.height)
      .setFillStyle(0x050508, map.source === "local" ? 1 : 0);
    this.createTerrainTexture(map);
    this.accumulator = 0;
    this.pendingEdges = EMPTY_EDGES();
    this.importText.setText(
      `${this.shortMapName(map.name)}  ${map.terrain.width}×${map.terrain.height}`,
    );
    this.configureCamera(true);
  }

  private shortMapName(name: string): string {
    const withoutExtension = name.replace(/\.png$/i, "");
    return withoutExtension.length <= 24
      ? withoutExtension.toUpperCase()
      : `${withoutExtension.slice(0, 21).toUpperCase()}...`;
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

  private captureInputEdges(): void {
    const justDown = Phaser.Input.Keyboard.JustDown;
    const justUp = Phaser.Input.Keyboard.JustUp;

    this.pendingEdges.usePressed ||= justDown(this.keys.space);
    this.pendingEdges.useReleased ||= justUp(this.keys.space);
    this.pendingEdges.alternatePressed ||= justDown(this.keys.enter);
    this.pendingEdges.alternateReleased ||= justUp(this.keys.enter);
    this.pendingEdges.selectRopePressed ||=
      justDown(this.keys.rope) || justDown(this.keys.ropeFallback);
    this.pendingEdges.selectBazookaPressed ||=
      justDown(this.keys.bazooka) || justDown(this.keys.bazookaFallback);
    this.pendingEdges.restartPressed ||= justDown(this.keys.restart);

    if (justDown(this.keys.debug)) {
      this.debugVisible = !this.debugVisible;
      this.debugText.setVisible(this.debugVisible);
    }
    if (justDown(this.keys.options)) {
      if (this.optionsOpen) {
        this.closeOptions();
      } else {
        this.openOptions();
      }
    }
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

    this.add
      .text(18, 14, "ZGUEG ARMAGEDDON", {
        ...commonStyle,
        fontSize: "18px",
        color: "#f5aac9",
        fontStyle: "bold",
      })
      .setDepth(30)
      .setScrollFactor(0);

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
      .text(GAME_WIDTH - 18, 14, "", {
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
        GAME_HEIGHT - 14,
        "F8/1 CORDE   F1/2 BAZOOKA   ESPACE ACTION/LÂCHER   ENTRÉE DROP   O OPTIONS   R REJOUER   D DEBUG",
        {
          ...commonStyle,
          fontSize: "11px",
          color: "#cdb7dd",
          align: "center",
        },
      )
      .setOrigin(0.5, 1)
      .setDepth(30)
      .setScrollFactor(0);

    this.debugText = this.add
      .text(14, 82, "", {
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
    this.drawEnvironment();
    this.worldGraphics.clear();
    this.uiGraphics.clear();

    this.drawAimGuide();
    this.drawRope();
    this.drawCrate();
    this.drawTarget();
    this.drawProjectiles();
    this.drawExplosions();
    this.drawPlayer();
    this.drawWindAndCharge();
    this.drawProjectileIndicator();
    this.updateText();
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

  private drawAimGuide(): void {
    if (
      this.simulation.phase !== "active" ||
      (this.simulation.rope.attached &&
        this.simulation.selectedTool === "bazooka")
    ) {
      return;
    }

    const player = this.simulation.player;
    const direction = this.simulation.getAimDirection();
    const length = this.simulation.selectedTool === "rope" ? 54 : 42;
    const color = this.simulation.selectedTool === "rope" ? 0x75e4ff : 0xffd36e;

    this.worldGraphics.lineStyle(1, color, 0.75);
    for (let step = 12; step < length; step += 8) {
      this.worldGraphics.lineBetween(
        player.position.x + direction.x * step,
        player.position.y + direction.y * step,
        player.position.x + direction.x * (step + 4),
        player.position.y + direction.y * (step + 4),
      );
    }
  }

  private drawRope(): void {
    if (!this.simulation.rope.attached) {
      return;
    }

    const rope = this.simulation.rope;
    const player = this.simulation.player;
    const points = [rope.anchor, ...rope.pivots, player.position];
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
    for (const projectile of this.simulation.projectiles) {
      this.worldGraphics.fillStyle(0xfff0a6);
      this.worldGraphics.fillCircle(projectile.position.x, projectile.position.y, 4);
      this.worldGraphics.fillStyle(0xff6c4f, 0.75);
      this.worldGraphics.fillCircle(
        projectile.position.x - projectile.velocity.x * 0.008,
        projectile.position.y - projectile.velocity.y * 0.008,
        3,
      );
    }
  }

  private drawExplosions(): void {
    for (const explosion of this.simulation.explosions) {
      const progress = clamp(explosion.age / explosion.duration, 0, 1);
      const radius = PHYSICS.explosionRadius * (0.15 + progress * 0.85);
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

  private drawPlayer(): void {
    const player = this.simulation.player;
    const x = Math.round(player.position.x);
    const y = Math.round(player.position.y);
    const skin = player.health > 35 ? 0xf39ab1 : 0xb96682;
    const highlight = player.health > 35 ? 0xffc1cc : 0xda8ca0;

    this.worldGraphics.fillStyle(0x110a19, 0.55);
    this.worldGraphics.fillEllipse(x, y + 14, 30, 7);

    this.worldGraphics.fillStyle(0x53233e);
    this.worldGraphics.fillCircle(x - 6, y + 7, 8);
    this.worldGraphics.fillCircle(x + 6, y + 7, 8);
    this.worldGraphics.fillStyle(skin);
    this.worldGraphics.fillCircle(x - 6, y + 5, 7);
    this.worldGraphics.fillCircle(x + 6, y + 5, 7);

    this.worldGraphics.fillStyle(0x6b2c4c);
    this.worldGraphics.fillRoundedRect(x - 7, y - 17, 14, 23, 6);
    this.worldGraphics.fillStyle(skin);
    this.worldGraphics.fillRoundedRect(x - 6, y - 18, 12, 23, 5);
    this.worldGraphics.fillStyle(highlight);
    this.worldGraphics.fillEllipse(x, y - 17, 15, 9);

    const eyeX = x + player.facing * 3;
    this.worldGraphics.fillStyle(0x23101d);
    this.worldGraphics.fillRect(eyeX - 1, y - 19, 2, 2);
    this.worldGraphics.fillRect(eyeX + player.facing * 3 - 1, y - 18, 2, 2);
    this.worldGraphics.fillStyle(0xffd8df, 0.8);
    this.worldGraphics.fillRect(x - 3, y - 14, 2, 5);
  }

  private drawWindAndCharge(): void {
    const centerX = GAME_WIDTH / 2;
    const wind = this.simulation.wind;
    const windWidth = clamp(Math.abs(wind) * 0.42, 12, 48);
    const direction = Math.sign(wind) || 1;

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
    const tool = simulation.selectedTool === "rope" ? "CORDE" : "BAZOOKA";
    const crate = simulation.crate.collected ? "OK" : "À PRENDRE";
    const rope = simulation.rope.attached
      ? `${simulation.rope.length.toFixed(0)} px`
      : "LIBRE";

    const displayedTime =
      simulation.phase === "retreat"
        ? simulation.retreatRemaining
        : simulation.timeRemaining;
    this.timerText.setText(
      simulation.phase === "retreat"
        ? `REPLI ${displayedTime.toFixed(2)}`
        : displayedTime.toFixed(2),
    );
    this.timerText.setColor(displayedTime <= 5 ? "#ff6d7f" : "#f9eaff");
    this.statusText.setText(
      `OUTIL ${tool}\nCAISSE ${crate}\nVIE ${simulation.player.health}\n${this.settings.destructibleTerrain ? "TERRAIN DESTRUCTIBLE" : "TERRAIN SOLIDE"}`,
    );
    this.messageText.setText(simulation.message);

    this.debugText.setText(
      [
        `POS ${simulation.player.position.x.toFixed(1)}, ${simulation.player.position.y.toFixed(1)}`,
        `VEL ${simulation.player.velocity.x.toFixed(1)}, ${simulation.player.velocity.y.toFixed(1)}`,
        `SOL ${simulation.player.grounded ? "OUI" : "NON"}`,
        `CORDE ${rope}`,
        `PIVOTS ${simulation.rope.pivots.length}`,
        `FIXE ${simulation.ropeFixedLength.toFixed(1)} px`,
        `ANGLE C ${simulation.rope.aimElevation.toFixed(1)}°`,
        `ANGLE B ${simulation.bazookaAimElevation.toFixed(1)}°`,
        `VENT ${simulation.wind.toFixed(1)} px/s²`,
        `EAU Y=${simulation.waterSurface.toFixed(0)}`,
      ].join("\n"),
    );

    const finished = simulation.phase === "success" || simulation.phase === "failure";
    this.resultText.setVisible(finished);
    this.resultText.setColor(
      simulation.phase === "success" ? "#8fffc1" : "#ff8192",
    );
    this.resultText.setText(
      finished
        ? `${simulation.phase === "success" ? "TOUR VALIDÉ" : "TOUR RATÉ"}\n${simulation.message}\n\nR pour recommencer`
        : "",
    );
    this.helpText.setAlpha(finished ? 0.35 : 1);
  }
}
