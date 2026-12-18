/**
 * Label Align UI gate for lockLabelAlignment types.
 */

import { describe, expect, it } from "vitest";

import { shouldShowLabelAlignmentGrid } from "./helpers";

describe("shouldShowLabelAlignmentGrid", () => {
  const registry = {
    get: (typeId: string) =>
      typeId === "frame"
        ? { lockLabelAlignment: { align: "left", verticalAlign: "above" } }
        : undefined,
  } as never;

  it("shows Align when eligible nodes are unlocked", () => {
    expect(shouldShowLabelAlignmentGrid([{ type: "rectangle" }], registry)).toBe(true);
  });

  it("hides Align when any eligible node is label-locked", () => {
    expect(shouldShowLabelAlignmentGrid([{ type: "frame" }], registry)).toBe(false);
    expect(
      shouldShowLabelAlignmentGrid([{ type: "rectangle" }, { type: "frame" }], registry),
    ).toBe(false);
  });

  it("hides Align for empty node list", () => {
    expect(shouldShowLabelAlignmentGrid([], registry)).toBe(false);
  });
});
