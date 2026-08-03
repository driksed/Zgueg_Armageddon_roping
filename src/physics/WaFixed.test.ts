import { describe, expect, it } from "vitest";
import { WA_REFERENCE } from "./WaReference";
import {
  fromWaFixed,
  quantizeWaAcceleration,
  quantizeWaPosition,
  quantizeWaVelocity,
  toWaFixed,
} from "./WaFixed";

describe("W:A 16.16 fixed point", () => {
  it("round-trips fixed-point positions", () => {
    expect(toWaFixed(0.239990234375)).toBe(15_728);
    expect(fromWaFixed(15_728)).toBe(0.239990234375);
    expect(quantizeWaPosition(1 / 3)).toBe(21_845 / 65_536);
  });

  it("quantizes velocity in pixels per W:A tick", () => {
    const velocity = 4.5 * WA_REFERENCE.tickRate;
    expect(quantizeWaVelocity(velocity)).toBe(velocity);
  });

  it("preserves the exact standard gravity", () => {
    const gravity =
      WA_REFERENCE.gravityPerTickSquared * WA_REFERENCE.tickRate ** 2;
    expect(quantizeWaAcceleration(gravity)).toBe(gravity);
  });
});
