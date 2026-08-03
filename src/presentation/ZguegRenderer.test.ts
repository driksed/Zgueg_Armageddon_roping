import { describe, expect, it } from "vitest";
import {
  resolveZguegPose,
  ZGUEG_VISUAL,
  type ZguegPresentationModel,
} from "./ZguegRenderer";

const model = (
  changes: Partial<ZguegPresentationModel> = {},
): ZguegPresentationModel => ({
  position: { x: 100, y: 100 },
  velocity: { x: 0, y: 0 },
  facing: 1,
  grounded: true,
  health: 100,
  airAction: "none",
  rotation: 0,
  mobility: "grounded",
  slideCause: "none",
  phase: "active",
  ropeAttached: false,
  selectedTool: "rope",
  chargeRatio: 0,
  timeMs: 1_000,
  bounceStrength: 0,
  bounceNormal: null,
  playerId: 0,
  parachuteDeployed: false,
  ...changes,
});

describe("resolveZguegPose", () => {
  it("prioritizes terminal and rope states", () => {
    expect(resolveZguegPose(model({ health: 0, phase: "failure" })).state).toBe(
      "dead",
    );
    expect(resolveZguegPose(model({ phase: "success" })).state).toBe(
      "celebrate",
    );
    expect(
      resolveZguegPose(
        model({ ropeAttached: true, mobility: "airborne", airAction: "jump" }),
      ).state,
    ).toBe("roping");
  });

  it("maps movement states and keeps poses finite", () => {
    const cases: Partial<ZguegPresentationModel>[] = [
      { mobility: "sliding" },
      { grounded: false, mobility: "airborne", airAction: "backflip" },
      { grounded: false, mobility: "airborne", airAction: "jump" },
      { grounded: false, mobility: "airborne" },
      { velocity: { x: 80, y: 0 } },
      {},
    ];
    for (const changes of cases) {
      const pose = resolveZguegPose(model(changes));
      expect(Number.isFinite(pose.bob)).toBe(true);
      expect(Number.isFinite(pose.scaleX)).toBe(true);
      expect(Number.isFinite(pose.scaleY)).toBe(true);
      expect(Number.isFinite(pose.lean)).toBe(true);
      expect(pose.scaleX).toBeGreaterThan(0.3);
      expect(pose.scaleY).toBeGreaterThan(0.3);
    }
  });

  it("uses the squat concept D with a darker, wider glans", () => {
    expect(ZGUEG_VISUAL.selectedConcept).toBe("D");
    expect(ZGUEG_VISUAL.shaftHalfWidth * 2).toBeLessThan(20);
    expect(ZGUEG_VISUAL.glansHalfWidth).toBeGreaterThan(
      ZGUEG_VISUAL.shaftHalfWidth,
    );
    expect(ZGUEG_VISUAL.healthyGlans).toBeLessThan(
      ZGUEG_VISUAL.healthyBody,
    );
    expect(ZGUEG_VISUAL.hurtGlans).toBeLessThan(ZGUEG_VISUAL.hurtBody);
  });

  it("uses a dedicated parachuting pose", () => {
    expect(resolveZguegPose(model({ parachuteDeployed: true })).state).toBe(
      "parachuting",
    );
  });

});
