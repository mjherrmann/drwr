/**
 * Unit tests for context menu integration.
 *
 * Tests that "Copy Style" and "Paste Style" are registered on the `shape` menu,
 * and that "Paste Style" is disabled/enabled based on clipboard state.
 *
 * **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
 */

import { describe, it, expect } from "vitest";
import { asNodeId, type ContextMenuHostContext, type IDiagramEngine } from "@drwr/core";
import { createFormatPainterMenuContribution, type ClipboardHolder } from "../contextMenu";
import type { StyleClipboard } from "../types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockEngine = {} as IDiagramEngine;

function makeShapeCtx(): ContextMenuHostContext {
  return {
    menu: "shape",
    engine: mockEngine,
    target: {
      kind: "node",
      nodeId: asNodeId("n1"),
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [] },
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Context Menu Integration", () => {
  it("registers on the 'shape' menu", () => {
    const holder: ClipboardHolder = { current: null };
    const contribution = createFormatPainterMenuContribution(holder);
    expect(contribution.menus).toContain("shape");
  });

  it("resolves two items: format-painter-copy and format-painter-paste", () => {
    const holder: ClipboardHolder = { current: null };
    const contribution = createFormatPainterMenuContribution(holder);
    const items = contribution.resolve(makeShapeCtx());

    const ids = items.map((i) => i.id);
    expect(ids).toContain("format-painter-copy");
    expect(ids).toContain("format-painter-paste");
    expect(items).toHaveLength(2);
  });

  it("'Paste Style' is disabled when clipboard is empty", () => {
    const holder: ClipboardHolder = { current: null };
    const contribution = createFormatPainterMenuContribution(holder);
    const items = contribution.resolve(makeShapeCtx());

    const pasteItem = items.find((i) => i.id === "format-painter-paste")!;
    expect(pasteItem.disabled).toBe(true);
  });

  it("'Paste Style' is enabled when clipboard is populated", () => {
    const clipboard: StyleClipboard = {
      sourceKind: "node",
      shapeStyle: {
        fill: "#ff0000",
        stroke: "#000000",
        strokeWidth: 2,
        strokeDasharray: "solid",
        fillOpacity: 1,
        strokeOpacity: 1,
      },
    };
    const holder: ClipboardHolder = { current: clipboard };
    const contribution = createFormatPainterMenuContribution(holder);
    const items = contribution.resolve(makeShapeCtx());

    const pasteItem = items.find((i) => i.id === "format-painter-paste")!;
    expect(pasteItem.disabled).not.toBe(true);
  });
});
