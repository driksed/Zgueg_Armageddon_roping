import { describe, expect, it } from "vitest";
import { resolveZguegIndicatorLayout } from "./ZguegIndicator";

const layout = (
  changes: Partial<Parameters<typeof resolveZguegIndicatorLayout>[0]> = {},
) =>
  resolveZguegIndicatorLayout({
    position: { x: 200, y: 200 },
    parachuteDeployed: false,
    cameraScroll: { x: 100, y: 50 },
    cameraZoom: 1,
    viewportWidth: 960,
    viewportHeight: 540,
    indicatorWidth: 108,
    indicatorHeight: 28,
    topSafeArea: 74,
    bottomSafeArea: 58,
    ...changes,
  });

describe("resolveZguegIndicatorLayout", () => {
  it("places an on-screen zgueg indicator above the character", () => {
    expect(layout()).toMatchObject({ visible: true, placement: "above", x: 46 });
  });

  it("reserves additional clearance for a deployed parachute", () => {
    const position = { x: 200, y: 300 };
    expect(layout({ position, parachuteDeployed: true }).y).toBeLessThan(
      layout({ position }).y,
    );
  });

  it("clamps horizontally and moves below near the top HUD", () => {
    expect(layout({ position: { x: 95, y: 80 } })).toMatchObject({
      visible: true,
      placement: "below",
      x: 4,
    });
  });

  it("hides indicators for fully off-screen characters", () => {
    expect(layout({ position: { x: -200, y: 200 } }).visible).toBe(false);
    expect(layout({ position: { x: 200, y: 900 } }).visible).toBe(false);
  });
});
