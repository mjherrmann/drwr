import { describe, expect, it } from "vitest";

import { localStrokeDashPattern, strokeDashPattern, strokeDashSvgAttr } from "./strokeDash";

describe("strokeDashPattern", () => {
  it("maps solid / dashed / dotted tokens", () => {
    expect(strokeDashPattern("solid")).toEqual([]);
    expect(strokeDashPattern("dashed")).toEqual([6, 4]);
    expect(strokeDashPattern("dotted")).toEqual([1.5, 3.5]);
  });

  it("parses raw space- or comma-separated patterns", () => {
    expect(strokeDashPattern("8 4")).toEqual([8, 4]);
    expect(strokeDashPattern("8,4,2")).toEqual([8, 4, 2]);
  });

  it("treats invalid raw patterns as solid", () => {
    expect(strokeDashPattern("")).toEqual([]);
    expect(strokeDashPattern("nope")).toEqual([]);
  });
});

describe("localStrokeDashPattern", () => {
  it("leaves the pattern unchanged at unit scale", () => {
    expect(localStrokeDashPattern("dashed", 1, 1)).toEqual([6, 4]);
  });

  it("divides dash lengths by average scale", () => {
    expect(localStrokeDashPattern("dashed", 2, 2)).toEqual([3, 2]);
    expect(localStrokeDashPattern("dashed", 2, 4)).toEqual([2, 4 / 3]);
  });

  it("returns solid unchanged", () => {
    expect(localStrokeDashPattern("solid", 3, 3)).toEqual([]);
  });
});

describe("strokeDashSvgAttr", () => {
  it("returns null for solid and joined lengths otherwise", () => {
    expect(strokeDashSvgAttr("solid")).toBeNull();
    expect(strokeDashSvgAttr("dashed")).toBe("6 4");
    expect(strokeDashSvgAttr("dotted")).toBe("1.5 3.5");
    expect(strokeDashSvgAttr("8,4")).toBe("8 4");
  });
});
