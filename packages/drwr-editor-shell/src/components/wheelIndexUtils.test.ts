import { describe, expect, it } from "vitest";

import { nextIndexFromWheel } from "./wheelIndexUtils";

describe("nextIndexFromWheel", () => {
  it("moves forward on scroll up and backward on scroll down", () => {
    expect(nextIndexFromWheel(1, -1, 4)).toBe(2);
    expect(nextIndexFromWheel(1, 1, 4)).toBe(0);
  });

  it("clamps at the ends", () => {
    expect(nextIndexFromWheel(0, 1, 3)).toBe(0);
    expect(nextIndexFromWheel(2, -1, 3)).toBe(2);
  });

  it("ignores zero delta and empty lists", () => {
    expect(nextIndexFromWheel(1, 0, 3)).toBe(1);
    expect(nextIndexFromWheel(0, -1, 0)).toBe(0);
  });
});
