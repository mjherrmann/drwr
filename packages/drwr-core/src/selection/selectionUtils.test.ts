import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { SELECTION_BOX_PADDING } from "../config";
import {
  computeGroupBounds,
  isPointInMultiNodeSelectionBounds,
  mergeSelection,
  promoteLeafHitsToTopLayerUnits,
  replaceSelectionFromHit,
  toggleInSelection,
} from "./selectionUtils";
import { createNodeRecord, createEmptyDocument } from "../store";
import { asConnectorId, asGroupId, asNodeId, type DiagramDocument } from "../types";

describe("replaceSelectionFromHit", () => {
  it("replaces with a single node", () => {
    const nodeId = asNodeId("n1");
    expect(replaceSelectionFromHit({ kind: "node", nodeId })).toEqual({
      nodeIds: [nodeId],
      connectorIds: [], groupIds: []
    });
  });

  it("replaces with a single connector", () => {
    const connectorId = asConnectorId("c1");
    expect(replaceSelectionFromHit({ kind: "connector", connectorId })).toEqual({
      nodeIds: [],
      connectorIds: [connectorId], groupIds: []
    });
  });

  it("clears on null hit", () => {
    expect(replaceSelectionFromHit(null)).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
  });
});

describe("toggleInSelection", () => {
  const nodeA = asNodeId("a");
  const nodeB = asNodeId("b");
  const connector = asConnectorId("c1");

  it("adds and removes node ids", () => {
    const base = { nodeIds: [nodeA], connectorIds: [] as const, groupIds: [] };
    expect(toggleInSelection(base, { kind: "node", nodeId: nodeB })).toEqual({
      nodeIds: [nodeA, nodeB],
      connectorIds: [], groupIds: []
    });
    expect(toggleInSelection(base, { kind: "node", nodeId: nodeA })).toEqual({
      nodeIds: [],
      connectorIds: [], groupIds: []
    });
  });

  it("adds and removes connector ids without clearing nodes", () => {
    const base = { nodeIds: [nodeA], connectorIds: [] as const, groupIds: [] };
    expect(toggleInSelection(base, { kind: "connector", connectorId: connector })).toEqual({
      nodeIds: [nodeA],
      connectorIds: [connector], groupIds: []
    });
  });
});

describe("mergeSelection", () => {
  it("deduplicates ids while preserving order", () => {
    const nodeA = asNodeId("a");
    const nodeB = asNodeId("b");
    const connector = asConnectorId("c1");
    const current = { nodeIds: [nodeA], connectorIds: [connector], groupIds: [] };
    const merged = mergeSelection(current, {
      nodeIds: [nodeA, nodeB],
      connectorIds: [connector],
    });
    expect(merged).toEqual({
      nodeIds: [nodeA, nodeB],
      connectorIds: [connector],
      groupIds: [],
    });
  });
});

describe("computeGroupBounds", () => {
  it("unions padded corners for multiple nodes", () => {
    const nodes = [
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
      createNodeRecord({
        id: asNodeId("n2"),
        type: "square",
        bounds: { x: 100, y: 0, width: 40, height: 40 },
      }),
    ];
    const bounds = computeGroupBounds(nodes);
    expect(bounds.x).toBe(-SELECTION_BOX_PADDING);
    expect(bounds.width).toBe(100 + 40 + SELECTION_BOX_PADDING * 2);
    expect(bounds.height).toBe(40 + SELECTION_BOX_PADDING * 2);
  });
});

describe("isPointInMultiNodeSelectionBounds", () => {
  const nodes = [
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 40, height: 40 },
    }),
    createNodeRecord({
      id: asNodeId("n2"),
      type: "square",
      bounds: { x: 100, y: 0, width: 40, height: 40 },
    }),
  ];
  const doc = { ...createEmptyDocument(), nodes };
  const selection = { nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] };

  it("returns true for a point in the gap between selected nodes", () => {
    expect(isPointInMultiNodeSelectionBounds({ x: 70, y: 20 }, selection, doc)).toBe(true);
  });

  it("returns false for a single-node selection", () => {
    expect(
      isPointInMultiNodeSelectionBounds(
        { x: 70, y: 20 },
        { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
        doc,
      ),
    ).toBe(false);
  });
});

describe("Property 2: Selection merge idempotence", () => {
  it("merging the same hit twice is stable", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 4 }), (ids) => {
        const nodeIds = ids.map((n) => asNodeId(`n${n}`));
        const current = { nodeIds: [asNodeId("seed")], connectorIds: [] as const, groupIds: [] };
        const added = { nodeIds, connectorIds: [] as const };
        const once = mergeSelection(current, added);
        const twice = mergeSelection(once, added);
        expect(twice).toEqual(once);
      }),
    );
  });
});

describe("Property 3: Additive toggle involution", () => {
  it("toggling the same id twice restores the original selection", () => {
    fc.assert(
      fc.property(fc.boolean(), (startSelected) => {
        const nodeId = asNodeId("n1");
        const current = startSelected
          ? { nodeIds: [nodeId], connectorIds: [] as const, groupIds: [] }
          : { nodeIds: [], connectorIds: [] as const, groupIds: [] };
        const hit = { kind: "node" as const, nodeId };
        const once = toggleInSelection(current, hit);
        const twice = toggleInSelection(once, hit);
        expect(twice).toEqual(current);
      }),
    );
  });
});

describe("Group_Promotion helpers", () => {
  function groupedDoc(): DiagramDocument {
    return {
      ...createEmptyDocument(),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "square",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "square",
          bounds: { x: 100, y: 0, width: 40, height: 40 },
        }),
        createNodeRecord({
          id: asNodeId("n3"),
          type: "square",
          bounds: { x: 200, y: 0, width: 40, height: 40 },
        }),
      ],
      groups: [
        {
          id: asGroupId("g-inner"),
          memberRefs: [
            { kind: "node", id: asNodeId("n1") },
            { kind: "node", id: asNodeId("n2") },
          ],
        },
        {
          id: asGroupId("g-outer"),
          memberRefs: [
            { kind: "group", id: asGroupId("g-inner") },
            { kind: "node", id: asNodeId("n3") },
          ],
        },
      ],
    };
  }

  it("plain replace promotes nested leaf to outermost groupIds only", () => {
    const doc = groupedDoc();
    expect(replaceSelectionFromHit({ kind: "node", nodeId: asNodeId("n1") }, doc)).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g-outer")],
    });
  });

  it("ungrouped leaf replace is unchanged", () => {
    const doc: DiagramDocument = {
      ...groupedDoc(),
      groups: [
        {
          id: asGroupId("g1"),
          memberRefs: [
            { kind: "node", id: asNodeId("n1") },
            { kind: "node", id: asNodeId("n2") },
          ],
        },
      ],
    };
    expect(replaceSelectionFromHit({ kind: "node", nodeId: asNodeId("n3") }, doc)).toEqual({
      nodeIds: [asNodeId("n3")],
      connectorIds: [],
      groupIds: [],
    });
  });

  it("additive toggle toggles outermost group unit", () => {
    const doc = groupedDoc();
    const empty = { nodeIds: [] as const, connectorIds: [] as const, groupIds: [] as const };
    const once = toggleInSelection(empty, { kind: "node", nodeId: asNodeId("n2") }, doc);
    expect(once).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g-outer")],
    });
    const twice = toggleInSelection(once, { kind: "node", nodeId: asNodeId("n1") }, doc);
    expect(twice).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
  });

  it("marquee promotion maps leaves to unique top-layer units", () => {
    const doc: DiagramDocument = {
      ...createEmptyDocument(),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "square",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "square",
          bounds: { x: 100, y: 0, width: 40, height: 40 },
        }),
        createNodeRecord({
          id: asNodeId("n3"),
          type: "square",
          bounds: { x: 200, y: 0, width: 40, height: 40 },
        }),
      ],
      groups: [
        {
          id: asGroupId("g1"),
          memberRefs: [
            { kind: "node", id: asNodeId("n1") },
            { kind: "node", id: asNodeId("n2") },
          ],
        },
      ],
    };
    expect(
      promoteLeafHitsToTopLayerUnits(doc, {
        nodeIds: [asNodeId("n1"), asNodeId("n2"), asNodeId("n3")],
        connectorIds: [],
      }),
    ).toEqual({
      nodeIds: [asNodeId("n3")],
      connectorIds: [],
      groupIds: [asGroupId("g1")],
    });
  });

  it("mergeSelection strips leaves covered by promoted groups", () => {
    const doc: DiagramDocument = {
      ...createEmptyDocument(),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "square",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "square",
          bounds: { x: 100, y: 0, width: 40, height: 40 },
        }),
      ],
      groups: [
        {
          id: asGroupId("g1"),
          memberRefs: [
            { kind: "node", id: asNodeId("n1") },
            { kind: "node", id: asNodeId("n2") },
          ],
        },
      ],
    };
    const merged = mergeSelection(
      { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      { nodeIds: [asNodeId("n2")], connectorIds: [] },
      doc,
    );
    expect(merged).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g1")],
    });
  });
});
