import Phaser from "phaser";
import { BUILD_VERSION } from "../buildInfo";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { MODES } from "../modes/ModeDefinition";
import { gameSession } from "../session/GameSession";
import { OptionsDialog } from "../ui/OptionsDialog";

interface LibraryItem {
  id: string;
  name: string;
  dimensions: string;
  thumbnail: Blob | null;
}

interface ThumbnailResource {
  image: HTMLImageElement;
  textureKey: string;
  url: string | null;
}

const LIBRARY_PAGE_SIZE = 3;
const WMDB_ROPER_URL = "https://www.wmdb.org/maps/?map[type]=roper";

const textStyle = (
  size: number,
  color = "#f7e9ff",
): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: '"Courier New", monospace',
  fontSize: `${size}px`,
  color,
});

export class HomeScene extends Phaser.Scene {
  private statusText!: Phaser.GameObjects.Text;
  private selectedText!: Phaser.GameObjects.Text;
  private libraryObjects: Phaser.GameObjects.GameObject[] = [];
  private modeObjects: Phaser.GameObjects.GameObject[] = [];
  private page = 0;
  private operation = 0;
  private busy = false;
  private fileInput: HTMLInputElement | null = null;
  private optionsDialog: OptionsDialog | null = null;
  private enterKey!: Phaser.Input.Keyboard.Key;
  private optionsKey!: Phaser.Input.Keyboard.Key;
  private libraryRenderGeneration = 0;
  private thumbnailResources: ThumbnailResource[] = [];
  private fullscreenButton: Phaser.GameObjects.Text | null = null;
  private fullscreenPending = false;
  private readonly fullscreenChangeHandler = (): void =>
    this.syncFullscreenControl();
  private readonly fullscreenErrorHandler = (): void => {
    this.fullscreenPending = false;
    this.game.canvas.dataset.fullscreenState = "error";
    this.statusText?.setText(
      "Le mode plein écran a été refusé par le navigateur.",
    );
  };

  constructor() {
    super("home");
  }

  create(): void {
    this.game.canvas.dataset.scene = "home";
    this.drawBackground();
    this.createHeader();
    this.createModeCards();
    this.createLibraryPanel();
    this.createActions();
    this.createFileImport();
    this.optionsDialog = new OptionsDialog();
    const keyboard = this.input.keyboard;
    if (keyboard !== null) {
      this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
      this.optionsKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.O);
      this.enterKey.on("down", this.startGame, this);
      this.optionsKey.on("down", this.openOptions, this);
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.operation += 1;
      this.fileInput?.remove();
      this.fileInput = null;
      this.optionsDialog?.destroy();
      this.optionsDialog = null;
      this.clearLibraryRender();
      this.modeObjects = [];
      this.enterKey?.off("down", this.startGame, this);
      this.optionsKey?.off("down", this.openOptions, this);
      document.removeEventListener(
        "fullscreenchange",
        this.fullscreenChangeHandler,
      );
      document.removeEventListener("fullscreenerror", this.fullscreenErrorHandler);
      this.fullscreenButton = null;
      this.fullscreenPending = false;
    });

    void this.initializeLibrary();
  }

  private async initializeLibrary(): Promise<void> {
    const operation = ++this.operation;
    this.setBusy(true, "Ouverture de la bibliothèque locale...");
    try {
      await gameSession.initialize();
      if (operation !== this.operation) return;
      this.statusText.setText(gameSession.storageWarning);
      this.renderLibrary();
    } finally {
      if (operation === this.operation) this.setBusy(false);
    }
  }

  private drawBackground(): void {
    const graphics = this.add.graphics();
    graphics.fillGradientStyle(0x0a0612, 0x0a0612, 0x241237, 0x12091d, 1);
    graphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    graphics.lineStyle(1, 0x624076, 0.28);
    for (let x = -200; x < GAME_WIDTH + 200; x += 42) {
      graphics.lineBetween(x, GAME_HEIGHT, x + 340, 0);
    }
    graphics.fillStyle(0xef779f, 0.12);
    graphics.fillCircle(830, 62, 132);
    graphics.lineStyle(3, 0x75e4ff, 0.45);
    graphics.beginPath();
    graphics.moveTo(734, 0);
    graphics.lineTo(760, 104);
    graphics.lineTo(825, 154);
    graphics.strokePath();
  }

  private createHeader(): void {
    this.game.canvas.dataset.buildVersion = BUILD_VERSION;
    this.add.text(42, 29, "ZGUEG", textStyle(16, "#75e4ff")).setAlpha(0.9);
    this.add
      .text(40, 48, "ARMAGEDDON", {
        ...textStyle(42, "#f5aac9"),
        fontStyle: "bold",
      })
      .setShadow(5, 5, "#050208", 0, false, true);
    this.add.text(
      43,
      100,
      "ROPER LAB // CHOISIS TON TERRAIN, PUIS ACCROCHE-TOI",
      textStyle(11, "#cdb7dd"),
    );
    this.add
      .text(GAME_WIDTH - 40, 31, `BUILD v${BUILD_VERSION}`, textStyle(11, "#75e4ff"))
      .setOrigin(1, 0)
      .setAlpha(0.78);
  }

  private createModeCards(): void {
    for (const object of this.modeObjects) object.destroy();
    this.modeObjects = [];
    const startX = 42;
    const width = 210;
    MODES.forEach((mode, index) => {
      const x = startX + index * 225;
      const selected = mode.id === gameSession.selectedMode;
      const card = this.add
        .rectangle(
          x,
          134,
          width,
          92,
          mode.available ? (selected ? 0x3a1845 : 0x281333) : 0x14101b,
          0.96,
        )
        .setOrigin(0)
        .setStrokeStyle(
          selected ? 4 : mode.available ? 2 : 1,
          selected ? 0x75e4ff : mode.available ? 0xef779f : 0x4a3b52,
        );
      if (mode.available) {
        card.setInteractive({ useHandCursor: true }).on("pointerup", () => {
          gameSession.selectMode(mode.id);
          this.createModeCards();
        });
      }
      const title = this.add.text(
        x + 13,
        147,
        `${selected ? "● " : ""}${mode.name.toUpperCase()}`,
        textStyle(
          13,
          selected ? "#75e4ff" : mode.available ? "#fff2ff" : "#766b7e",
        ),
      );
      const description = this.add.text(
        x + 13,
        174,
        mode.available ? mode.description : "BIENTÔT DISPONIBLE",
        {
          ...textStyle(10, mode.available ? "#d6bfdc" : "#62586a"),
          wordWrap: { width: width - 26 },
        },
      );
      this.modeObjects.push(card, title, description);
    });
    this.game.canvas.dataset.selectedMode = gameSession.selectedMode;
  }

  private createLibraryPanel(): void {
    this.add.rectangle(42, 252, 598, 232, 0x10091d, 0.95).setOrigin(0);
    this.add.rectangle(42, 252, 6, 232, 0x75e4ff, 1).setOrigin(0);
    this.add.text(62, 268, "BIBLIOTHÈQUE DE TERRAINS", textStyle(14, "#75e4ff"));
    this.selectedText = this.add.text(62, 453, "", textStyle(11, "#f5aac9"));
    this.statusText = this.add.text(42, 508, "", {
      ...textStyle(11, "#ff9caf"),
      wordWrap: { width: 875 },
    });
  }

  private createActions(): void {
    const button = (
      x: number,
      y: number,
      label: string,
      color: string,
      action: () => void,
    ): Phaser.GameObjects.Text =>
      this.add
        .text(x, y, label, {
          ...textStyle(12, color),
          backgroundColor: "#241434",
          padding: { x: 12, y: 9 },
        })
        .setInteractive({ useHandCursor: true })
        .on("pointerup", action);

    this.createFullscreenControl();
    button(708, 124, "CONCEPT D ACTIF  ↗", "#ffd166", () =>
      this.openConceptGallery(),
    );
    button(666, 263, "CARTES ROPER WMDB  ↗", "#75e4ff", () =>
      this.openWmdbRoper(),
    );
    button(666, 307, "IMPORTER PNG", "#75e4ff", () => this.fileInput?.click());
    button(666, 351, "RENOMMER", "#d8c3e6", () => void this.renameSelected());
    button(794, 351, "SUPPRIMER", "#ff9caf", () => void this.deleteSelected());
    button(666, 395, "OPTIONS", "#ffd166", () => this.openOptions());
    button(666, 439, "JOUER  →", "#fff2ff", () => this.startGame())
      .setFontSize(20)
      .setBackgroundColor("#a43e69");
  }

  private createFullscreenControl(): void {
    this.game.canvas.dataset.wmdbRoperUrl = WMDB_ROPER_URL;
    this.fullscreenButton = this.add
      .text(708, 78, "PASSER EN PLEIN ÉCRAN", {
        ...textStyle(12, "#10091d"),
        fontStyle: "bold",
        backgroundColor: "#75e4ff",
        padding: { x: 12, y: 9 },
        fixedWidth: 210,
        align: "center",
      })
      .setInteractive({ useHandCursor: true })
      .on("pointerup", () => void this.toggleFullscreen());
    document.addEventListener("fullscreenchange", this.fullscreenChangeHandler);
    document.addEventListener("fullscreenerror", this.fullscreenErrorHandler);
    this.syncFullscreenControl();
  }

  private syncFullscreenControl(): void {
    const button = this.fullscreenButton;
    if (button === null) return;
    const supported =
      document.fullscreenEnabled &&
      typeof document.documentElement.requestFullscreen === "function";
    const active = document.fullscreenElement !== null;
    this.game.canvas.dataset.fullscreenSupported = String(supported);
    this.game.canvas.dataset.fullscreenActive = String(active);

    if (!supported) {
      this.game.canvas.dataset.fullscreenState = "unsupported";
      button
        .setText("PLEIN ÉCRAN INDISPONIBLE")
        .setColor("#766b7e")
        .setBackgroundColor("#18111f")
        .disableInteractive();
      return;
    }

    this.game.canvas.dataset.fullscreenState = active
      ? "fullscreen"
      : "windowed";
    button
      .setText(active ? "QUITTER LE PLEIN ÉCRAN" : "PASSER EN PLEIN ÉCRAN")
      .setColor(active ? "#fff2ff" : "#10091d")
      .setBackgroundColor(active ? "#a43e69" : "#75e4ff");
    if (button.input === null) {
      button.setInteractive({ useHandCursor: true });
    }
  }

  private async toggleFullscreen(): Promise<void> {
    if (this.fullscreenPending) return;
    const supported =
      document.fullscreenEnabled &&
      typeof document.documentElement.requestFullscreen === "function";
    if (!supported) return;

    this.fullscreenPending = true;
    const leaving = document.fullscreenElement !== null;
    this.game.canvas.dataset.fullscreenState = leaving ? "leaving" : "entering";
    try {
      if (leaving) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
      this.statusText.setText("");
    } catch {
      this.fullscreenErrorHandler();
      return;
    } finally {
      this.fullscreenPending = false;
    }
    this.syncFullscreenControl();
  }

  private openWmdbRoper(): void {
    const popup = window.open(WMDB_ROPER_URL, "_blank", "noopener,noreferrer");
    if (popup !== null) {
      popup.opener = null;
    }
  }

  private openConceptGallery(): void {
    const url = new URL("./concepts/index.html", window.location.href).href;
    this.game.canvas.dataset.conceptGalleryUrl = url;
    const popup = window.open(url, "_blank", "noopener,noreferrer");
    if (popup !== null) {
      popup.opener = null;
    }
  }

  private createFileImport(): void {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,.png";
    input.multiple = true;
    input.hidden = true;
    input.dataset.homeMapInput = "true";
    document.body.append(input);
    this.fileInput = input;
    input.addEventListener("change", () => {
      const files = [...(input.files ?? [])];
      input.value = "";
      void this.importFiles(files);
    });

    const dragOver = (event: DragEvent): void => {
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
    };
    const drop = (event: DragEvent): void => {
      event.preventDefault();
      void this.importFiles([...(event.dataTransfer?.files ?? [])]);
    };
    this.game.canvas.addEventListener("dragover", dragOver);
    this.game.canvas.addEventListener("drop", drop);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.canvas.removeEventListener("dragover", dragOver);
      this.game.canvas.removeEventListener("drop", drop);
    });
  }

  private async importFiles(files: File[]): Promise<void> {
    if (this.busy || files.length === 0) return;
    const operation = ++this.operation;
    this.setBusy(true, `Import de ${files.length} carte(s)...`);
    try {
      for (const file of files) {
        if (operation !== this.operation) return;
        await gameSession.importMap(file, (template) => {
          this.assertTextureSupported(template.width, template.height);
        });
        if (operation !== this.operation) return;
      }
      this.page = 0;
      this.statusText.setText(`${files.length} carte(s) enregistrée(s).`);
      this.renderLibrary();
    } catch (error) {
      this.statusText.setText(
        error instanceof Error ? error.message : "Import impossible.",
      );
    } finally {
      if (operation === this.operation) this.setBusy(false);
    }
  }

  private renderLibrary(): void {
    this.clearLibraryRender();
    const generation = this.libraryRenderGeneration;
    const items: LibraryItem[] = [
      {
        id: "prototype",
        name: "Arène prototype",
        dimensions: "960 × 540",
        thumbnail: null,
      },
      ...gameSession.maps.map((map) => ({
        id: map.id,
        name: map.name,
        dimensions: `${map.width} × ${map.height}`,
        thumbnail: map.thumbnail ?? null,
      })),
    ];
    const pageCount = Math.max(1, Math.ceil(items.length / LIBRARY_PAGE_SIZE));
    this.page = Phaser.Math.Clamp(this.page, 0, pageCount - 1);
    const visible = items.slice(
      this.page * LIBRARY_PAGE_SIZE,
      this.page * LIBRARY_PAGE_SIZE + LIBRARY_PAGE_SIZE,
    );

    visible.forEach((item, index) => {
      const selected = item.id === gameSession.selectedMap.id;
      const x = 62 + index * 185;
      const background = this.add
        .rectangle(x, 305, 168, 116, selected ? 0x3b1d45 : 0x1a1028, 1)
        .setOrigin(0)
        .setStrokeStyle(selected ? 2 : 1, selected ? 0xf5aac9 : 0x523761)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => void this.selectMap(item.id));
      const preview = this.add.graphics();
      preview.fillStyle(item.id === "prototype" ? 0x231238 : 0x0a0710, 1);
      preview.fillRect(x + 9, 313, 150, 63);
      preview.lineStyle(1, selected ? 0xf5aac9 : 0x50365e, 0.8);
      preview.strokeRect(x + 9, 313, 150, 63);
      if (item.id === "prototype") {
        preview.fillStyle(0x704c8c, 1);
        preview.fillTriangle(x + 9, 376, x + 55, 339, x + 95, 376);
        preview.fillTriangle(x + 75, 376, x + 125, 331, x + 159, 376);
        preview.lineStyle(2, 0x75e4ff, 0.75);
        preview.lineBetween(x + 28, 325, x + 54, 344);
      }
      const displayName = item.name.replace(/\.png$/i, "").toUpperCase();
      const name = this.add.text(
        x + 11,
        383,
        displayName.length > 19 ? `${displayName.slice(0, 17)}...` : displayName,
        textStyle(10, selected ? "#fff2ff" : "#d8c3e6"),
      );
      const dimensions = this.add.text(
        x + 11,
        404,
        item.dimensions,
        textStyle(10, "#75e4ff"),
      );
      this.libraryObjects.push(background, preview, name, dimensions);
      if (item.thumbnail !== null) {
        this.loadLibraryThumbnail(item, x, generation);
      }
    });

    if (pageCount > 1) {
      const previous = this.add
        .text(55, 431, "←", textStyle(18, "#75e4ff"))
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => {
          this.page = (this.page - 1 + pageCount) % pageCount;
          this.renderLibrary();
        });
      const next = this.add
        .text(604, 431, "→", textStyle(18, "#75e4ff"))
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => {
          this.page = (this.page + 1) % pageCount;
          this.renderLibrary();
        });
      this.libraryObjects.push(previous, next);
    }
    this.selectedText.setText(`SÉLECTION : ${gameSession.selectedMap.name.toUpperCase()}`);
    this.game.canvas.dataset.mapCount = String(gameSession.maps.length);
    this.game.canvas.dataset.selectedMap = gameSession.selectedMap.name;
    this.game.canvas.dataset.libraryPage = String(this.page);
    this.game.canvas.dataset.libraryPageCount = String(pageCount);
    this.game.canvas.dataset.thumbnailCount = "0";
  }

  private loadLibraryThumbnail(
    item: LibraryItem,
    cardX: number,
    generation: number,
  ): void {
    if (item.thumbnail === null) return;
    const url = URL.createObjectURL(item.thumbnail);
    const image = new Image();
    const textureKey = `home-thumbnail:${generation}:${item.id}`;
    const resource: ThumbnailResource = { image, textureKey, url };
    this.thumbnailResources.push(resource);

    image.onload = () => {
      this.revokeThumbnailUrl(resource);
      if (
        generation !== this.libraryRenderGeneration ||
        !this.scene.isActive()
      ) {
        return;
      }
      const texture = this.textures.addImage(textureKey, image);
      if (texture === null) {
        return;
      }
      texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const maximumWidth = 146;
      const maximumHeight = 59;
      const scale = Math.min(
        maximumWidth / image.naturalWidth,
        maximumHeight / image.naturalHeight,
      );
      const preview = this.add
        .image(cardX + 84, 344.5, textureKey)
        .setDisplaySize(
          Math.max(1, image.naturalWidth * scale),
          Math.max(1, image.naturalHeight * scale),
        );
      this.libraryObjects.push(preview);
      const count = Number(this.game.canvas.dataset.thumbnailCount ?? "0");
      this.game.canvas.dataset.thumbnailCount = String(count + 1);
    };
    image.onerror = () => this.revokeThumbnailUrl(resource);
    image.src = url;
  }

  private clearLibraryRender(): void {
    this.libraryRenderGeneration += 1;
    for (const object of this.libraryObjects) object.destroy();
    this.libraryObjects = [];
    for (const resource of this.thumbnailResources) {
      resource.image.onload = null;
      resource.image.onerror = null;
      this.revokeThumbnailUrl(resource);
      if (this.textures.exists(resource.textureKey)) {
        this.textures.remove(resource.textureKey);
      }
    }
    this.thumbnailResources = [];
    this.game.canvas.dataset.thumbnailCount = "0";
  }

  private revokeThumbnailUrl(resource: ThumbnailResource): void {
    if (resource.url === null) return;
    URL.revokeObjectURL(resource.url);
    resource.url = null;
  }

  private async selectMap(id: string): Promise<void> {
    if (this.busy || id === gameSession.selectedMap.id) return;
    this.setBusy(true, "Chargement du terrain...");
    try {
      await gameSession.selectMap(id);
      this.statusText.setText("");
      this.renderLibrary();
    } catch (error) {
      this.statusText.setText(
        error instanceof Error ? error.message : "Sélection impossible.",
      );
    } finally {
      this.setBusy(false);
    }
  }

  private async renameSelected(): Promise<void> {
    const id = gameSession.selectedMap.id;
    if (id === "prototype" || this.busy) {
      this.statusText.setText("La carte prototype ne peut pas être renommée.");
      return;
    }
    const name = window.prompt("Nouveau nom de la carte", gameSession.selectedMap.name);
    if (name === null) return;
    this.setBusy(true, "Renommage...");
    try {
      await gameSession.renameMap(id, name);
      this.renderLibrary();
      this.statusText.setText("Carte renommée.");
    } catch (error) {
      this.statusText.setText(error instanceof Error ? error.message : "Échec du renommage.");
    } finally {
      this.setBusy(false);
    }
  }

  private async deleteSelected(): Promise<void> {
    const id = gameSession.selectedMap.id;
    if (id === "prototype" || this.busy) {
      this.statusText.setText("La carte prototype ne peut pas être supprimée.");
      return;
    }
    if (!window.confirm(`Supprimer définitivement « ${gameSession.selectedMap.name} » ?`)) {
      return;
    }
    this.setBusy(true, "Suppression...");
    try {
      await gameSession.deleteMap(id);
      this.page = 0;
      this.renderLibrary();
      this.statusText.setText("Carte supprimée.");
    } catch (error) {
      this.statusText.setText(error instanceof Error ? error.message : "Échec de la suppression.");
    } finally {
      this.setBusy(false);
    }
  }

  private openOptions(): void {
    if (this.busy || !this.scene.isActive()) return;
    this.optionsDialog?.open(gameSession.settings, {
      onApply: (settings) => {
        gameSession.saveSettings(settings);
        this.statusText.setText("Réglages enregistrés.");
      },
      onCancel: () => undefined,
    });
  }

  private startGame(): void {
    if (this.busy || this.optionsDialog?.isOpen || !this.scene.isActive()) return;
    try {
      const blueprint = gameSession.createRoundBlueprint();
      this.scene.start("game", { blueprint });
    } catch (error) {
      this.statusText.setText(
        error instanceof Error ? error.message : "Impossible de lancer cette carte.",
      );
    }
  }

  private setBusy(busy: boolean, message?: string): void {
    this.busy = busy;
    this.game.canvas.dataset.homeBusy = String(busy);
    if (message !== undefined) this.statusText?.setText(message);
  }

  private assertTextureSupported(width: number, height: number): void {
    const renderer = this.game.renderer as unknown as {
      gl?: WebGLRenderingContext;
    };
    const maximum = renderer.gl?.getParameter(renderer.gl.MAX_TEXTURE_SIZE) as
      | number
      | undefined;
    if (maximum !== undefined && (width > maximum || height > maximum)) {
      throw new Error(
        `Cette carte dépasse la texture maximale de ${maximum} px du navigateur.`,
      );
    }
  }
}
