import { describe, expect, it } from "vitest";
import { evaluateRoperShot } from "./rules";

describe("evaluateRoperShot", () => {
  it("accepts a shot after the crate and from the rope", () => {
    expect(evaluateRoperShot(true, true)).toEqual({
      legal: true,
      violations: [],
    });
  });

  it("reports every broken rule", () => {
    expect(evaluateRoperShot(false, false)).toEqual({
      legal: false,
      violations: ["CBA", "AFR"],
    });
  });
});
