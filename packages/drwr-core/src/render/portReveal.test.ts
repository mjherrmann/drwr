import { describe, expect, it } from "vitest";

import type { ConnectPreviewState } from "../events/eventMap";
import { asNodeId } from "../types";
import { resolvePortRevealNodeId, shouldShowConnectOverlay } from "./portReveal";

const draggingPreview = { phase: "dragging" } as ConnectPreviewState;

describe("resolvePortRevealNodeId (Touch_Port_Reveal)", () => {
  const n1 = asNodeId("n1");
  const n2 = asNodeId("n2");

  it("returns hovered node when hover is present", () => {
    expect(
      resolvePortRevealNodeId(n2, { nodeIds: [n1], connectorIds: [], groupIds: [] }),
    ).toBe(n2);
  });

  it("returns the single selected node when hover is null", () => {
    expect(
      resolvePortRevealNodeId(null, { nodeIds: [n1], connectorIds: [], groupIds: [] }),
    ).toBe(n1);
  });

  it("returns null when selection is cleared", () => {
    expect(
      resolvePortRevealNodeId(null, { nodeIds: [], connectorIds: [], groupIds: [] }),
    ).toBeNull();
  });

  it("returns null when selection is undefined or multi-node", () => {
    expect(resolvePortRevealNodeId(null, undefined)).toBeNull();
    expect(
      resolvePortRevealNodeId(null, { nodeIds: [n1, n2], connectorIds: [], groupIds: [] }),
    ).toBeNull();
  });
});

describe("shouldShowConnectOverlay", () => {
  const n1 = asNodeId("n1");

  it("is true for hover, single selection, or dragging preview", () => {
    expect(shouldShowConnectOverlay(n1, null, null)).toBe(true);
    expect(
      shouldShowConnectOverlay(null, { nodeIds: [n1], connectorIds: [], groupIds: [] }, null),
    ).toBe(true);
    expect(shouldShowConnectOverlay(null, null, draggingPreview)).toBe(true);
  });

  it("is false when idle with no hover and no single selection", () => {
    expect(shouldShowConnectOverlay(null, null, null)).toBe(false);
    expect(
      shouldShowConnectOverlay(null, { nodeIds: [], connectorIds: [], groupIds: [] }, null),
    ).toBe(false);
  });
});
