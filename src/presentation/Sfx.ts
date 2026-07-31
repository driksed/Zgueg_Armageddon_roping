import type { SimulationEvent } from "../simulation/types";

export class Sfx {
  private context: AudioContext | null = null;

  unlock(): void {
    if (this.context === null) {
      this.context = new AudioContext();
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  }

  play(event: SimulationEvent): void {
    if (this.context === null || this.context.state !== "running") {
      return;
    }

    switch (event.type) {
      case "rope-attached":
        this.tone(240, 390, 0.07, "square", 0.025);
        break;
      case "rope-detached":
        this.tone(250, 140, 0.06, "square", 0.02);
        break;
      case "crate-collected":
        this.tone(440, 760, 0.12, "square", 0.035);
        break;
      case "shot-fired":
        this.tone(130, 70, 0.15, "sawtooth", 0.045);
        break;
      case "explosion":
        this.tone(85, 32, 0.32, "sawtooth", 0.065);
        break;
      case "splash":
        this.tone(190, 75, 0.22, "triangle", 0.035);
        break;
      case "target-hit":
        this.tone(520, 860, 0.12, "square", 0.03, 0.06);
        break;
      case "result":
        this.tone(
          event.phase === "success" ? 620 : 180,
          event.phase === "success" ? 980 : 90,
          0.28,
          event.phase === "success" ? "square" : "triangle",
          0.035,
          0.04,
        );
        break;
      case "restart":
        this.tone(280, 420, 0.08, "triangle", 0.02);
        break;
    }
  }

  private tone(
    startFrequency: number,
    endFrequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.context === null) {
      return;
    }

    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFrequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(1, endFrequency),
      start + duration,
    );
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(this.context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}
