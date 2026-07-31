import { describe, expect, it } from "vitest";
import { Random } from "./Random";

describe("Random", () => {
  it("repeats a sequence when the seed is identical", () => {
    const first = new Random(1234);
    const second = new Random(1234);

    expect([first.next(), first.next(), first.next()]).toEqual([
      second.next(),
      second.next(),
      second.next(),
    ]);
  });

  it("returns values inside the requested range", () => {
    const random = new Random(42);

    for (let index = 0; index < 20; index += 1) {
      const value = random.range(-5, 8);
      expect(value).toBeGreaterThanOrEqual(-5);
      expect(value).toBeLessThan(8);
    }
  });
});
