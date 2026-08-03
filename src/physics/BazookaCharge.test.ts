import { describe, expect, it } from "vitest";
import { resolveBazookaMuzzleSpeed } from "./BazookaCharge";

describe("resolveBazookaMuzzleSpeed", () => {
  it("keeps a short tap weak and full charge unchanged", () => {
    expect(resolveBazookaMuzzleSpeed(0)).toBe(60);
    expect(resolveBazookaMuzzleSpeed(0.5)).toBe(390);
    expect(resolveBazookaMuzzleSpeed(1)).toBe(720);
  });

  it("is smooth, monotonic and scales with motion speed", () => {
    let previous = resolveBazookaMuzzleSpeed(0);
    for (let step = 1; step <= 100; step += 1) {
      const speed = resolveBazookaMuzzleSpeed(step / 100);
      expect(speed).toBeGreaterThanOrEqual(previous);
      expect(speed - previous).toBeLessThanOrEqual(10.1);
      previous = speed;
    }
    expect(resolveBazookaMuzzleSpeed(0, 0.8)).toBe(48);
    expect(resolveBazookaMuzzleSpeed(1, 0.8)).toBe(576);
  });
});
