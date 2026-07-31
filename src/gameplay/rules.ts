export type RoperViolation = "CBA" | "AFR";

export interface ShotRuleEvaluation {
  legal: boolean;
  violations: RoperViolation[];
}

export const evaluateRoperShot = (
  crateCollected: boolean,
  attachedToRope: boolean,
): ShotRuleEvaluation => {
  const violations: RoperViolation[] = [];

  if (!crateCollected) {
    violations.push("CBA");
  }
  if (!attachedToRope) {
    violations.push("AFR");
  }

  return {
    legal: violations.length === 0,
    violations,
  };
};
