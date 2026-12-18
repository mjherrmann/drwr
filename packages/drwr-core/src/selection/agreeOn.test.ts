import { describe, expect, it } from "vitest";

import { agreeOn } from "./agreeOn";

describe("agreeOn", () => {
  it("returns common when all values are equal", () => {
    expect(agreeOn(["red", "red", "red"])).toEqual({ kind: "common", value: "red" });
  });

  it("returns mixed when any value differs", () => {
    expect(agreeOn(["red", "blue"])).toEqual({ kind: "mixed" });
    expect(agreeOn([1, 1, 2])).toEqual({ kind: "mixed" });
  });

  it("returns empty for an empty list", () => {
    expect(agreeOn([])).toEqual({ kind: "empty" });
  });

  it("uses a custom equals comparator", () => {
    expect(
      agreeOn([{ x: 1 }, { x: 1 }], (a, b) => a.x === b.x),
    ).toEqual({ kind: "common", value: { x: 1 } });
    expect(
      agreeOn([{ x: 1 }, { x: 2 }], (a, b) => a.x === b.x),
    ).toEqual({ kind: "mixed" });
  });
});
