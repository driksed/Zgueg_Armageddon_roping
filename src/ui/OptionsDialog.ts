import {
  normalizeGameSettings,
  type GameSettings,
} from "../gameplay/GameSettings";

interface OptionsDialogCallbacks {
  onApply(settings: GameSettings): void | Promise<void>;
  onCancel(): void;
}

export class OptionsDialog {
  private readonly panel: HTMLDivElement;
  private readonly form: HTMLFormElement;
  private callbacks: OptionsDialogCallbacks | null = null;

  constructor() {
    const panel = document.createElement("div");
    panel.className = "options-overlay";
    panel.hidden = true;
    panel.innerHTML = `
      <form class="options-card">
        <p class="options-kicker">Configuration de la partie</p>
        <h2>Options</h2>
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
        <label>
          Vitesse des mouvements : <output data-motion-output>100 %</output>
          <input name="motionSpeed" type="range" min="60" max="110" step="1" />
        </label>
        <label class="options-check">
          <input name="destructibleTerrain" type="checkbox" />
          Terrain destructible
        </label>
        <p class="options-error" role="alert"></p>
        <div class="options-actions">
          <button type="button" data-options-cancel>Annuler</button>
          <button type="submit">Appliquer</button>
        </div>
      </form>
    `;
    const form = panel.querySelector<HTMLFormElement>("form");
    if (form === null) {
      throw new Error("Unable to create the options form");
    }

    this.panel = panel;
    this.form = form;
    document.body.append(panel);
    this.bindOutputs();
    form.addEventListener("submit", this.handleSubmit);
    panel
      .querySelector("[data-options-cancel]")
      ?.addEventListener("click", this.handleCancel);
    document.addEventListener("keydown", this.handleKeydown);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  open(settings: GameSettings, callbacks: OptionsDialogCallbacks): void {
    this.callbacks = callbacks;
    this.setValue("borderMode", settings.borderMode);
    this.setValue("turnDuration", String(settings.turnDuration));
    this.setValue("retreatDuration", String(settings.retreatDuration));
    this.setValue("waterRise", String(settings.waterRise));
    this.setValue("motionSpeed", String(settings.motionSpeed));
    const destructible = this.form.elements.namedItem("destructibleTerrain");
    if (destructible instanceof HTMLInputElement) {
      destructible.checked = settings.destructibleTerrain;
    }
    this.updateOutputs();
    this.setError("");
    this.panel.hidden = false;
    this.form.querySelector<HTMLElement>("select, input")?.focus();
  }

  close(): void {
    this.panel.hidden = true;
    this.callbacks = null;
  }

  setError(message: string): void {
    const error = this.form.querySelector<HTMLElement>(".options-error");
    if (error !== null) {
      error.textContent = message;
    }
  }

  destroy(): void {
    this.form.removeEventListener("submit", this.handleSubmit);
    this.panel
      .querySelector("[data-options-cancel]")
      ?.removeEventListener("click", this.handleCancel);
    document.removeEventListener("keydown", this.handleKeydown);
    this.panel.remove();
    this.callbacks = null;
  }

  private readonly handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const callbacks = this.callbacks;
    if (callbacks === null) {
      return;
    }
    const values = new FormData(this.form);
    const settings = normalizeGameSettings({
      borderMode: String(values.get("borderMode")) as GameSettings["borderMode"],
      turnDuration: Number(values.get("turnDuration")),
      retreatDuration: Number(values.get("retreatDuration")),
      waterRise: Number(values.get("waterRise")),
      destructibleTerrain: values.get("destructibleTerrain") === "on",
      motionSpeed: Number(values.get("motionSpeed")),
    });

    this.setError("");
    void Promise.resolve(callbacks.onApply(settings))
      .then(() => this.close())
      .catch((error: unknown) => {
        this.setError(
          error instanceof Error ? error.message : "Réglages impossibles.",
        );
      });
  };

  private readonly handleCancel = (): void => {
    const callbacks = this.callbacks;
    this.close();
    callbacks?.onCancel();
  };

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.isOpen) {
      event.preventDefault();
      this.handleCancel();
    }
  };

  private bindOutputs(): void {
    this.form
      .querySelector<HTMLInputElement>('input[name="waterRise"]')
      ?.addEventListener("input", () => this.updateOutputs());
    this.form
      .querySelector<HTMLInputElement>('input[name="motionSpeed"]')
      ?.addEventListener("input", () => this.updateOutputs());
  }

  private updateOutputs(): void {
    const water = this.form.elements.namedItem("waterRise");
    const motion = this.form.elements.namedItem("motionSpeed");
    const waterOutput = this.form.querySelector<HTMLOutputElement>(
      "[data-water-output]",
    );
    const motionOutput = this.form.querySelector<HTMLOutputElement>(
      "[data-motion-output]",
    );
    if (water instanceof HTMLInputElement && waterOutput !== null) {
      waterOutput.value = `${water.value} px`;
    }
    if (motion instanceof HTMLInputElement && motionOutput !== null) {
      motionOutput.value = `${motion.value} %`;
    }
  }

  private setValue(name: string, value: string): void {
    const control = this.form.elements.namedItem(name);
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
      control.value = value;
    }
  }
}
