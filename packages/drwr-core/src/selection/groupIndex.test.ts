/**
 * Unit tests for buildGroupIndex and selection group helpers.
 */

import { describe, expect, it } from "vitest";

import { buildGroupIndex, leafKey } from "./groupIndex";
import {
  countTopLayerGroupableTargets,
  isUngroupableSelection,
  outermostGroupIdForLeaf,
  resolveSelectionLeafNodes,
} from "./selectionUtils";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
  type DiagramDocument,
  type SelectionGroupRecord,
} from "../types";

const CONNECTOR_STYLE = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid" as const,
  opacity: 1,
};

function node(id: string, x = 0) {
  return createNodeRecord({
    id: asNodeId(id),
    type: "t",
    bounds: { x, y: 0, width: 20, height: 20 },
  });
}

function connector(id: string, source: string, target: string): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "line",
    source: { kind: "port" as const, nodeId: asNodeId(source) },
    target: { kind: "port" as const, nodeId: asNodeId(target) },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: CONNECTOR_STYLE,
  };
}

function docWith(
  nodes: ReturnType<typeof node>[],
  groups: SelectionGroupRecord[],
  connectors: ConnectorRecord[] = [],
): DiagramDocument {
  return { ...createEmptyDocument(), nodes, connectors, groups };
}

describe("buildGroupIndex", () => {
  it("maps leaves to outermost group and records parentOf for nested trees", () => {
    const groups: SelectionGroupRecord[] = [
      {
        id: asGroupId("g-inner"),
        memberRefs: [
          { kind: "node", id: asNodeId("n1") },
          { kind: "connector", id: asConnectorId("c1") },
        ],
      },
      {
        id: asGroupId("g-outer"),
        memberRefs: [
          { kind: "group", id: asGroupId("g-inner") },
          { kind: "node", id: asNodeId("n2") },
        ],
      },
    ];
    const doc = docWith(
      [node("n1"), node("n2", 40), node("n3", 80)],
      groups,
      [connector("c1", "n1", "n2")],
    );
    const index = buildGroupIndex(doc);

    expect(index.byId.get(asGroupId("g-inner"))?.id).toBe(asGroupId("g-inner"));
    expect(index.parentOf.get(asGroupId("g-inner"))).toBe(asGroupId("g-outer"));
    expect(index.parentOf.has(asGroupId("g-outer"))).toBe(false);
    expect(index.leafToOutermost.get(leafKey("node", "n1"))).toBe(asGroupId("g-outer"));
    expect(index.leafToOutermost.get(leafKey("connector", "c1"))).toBe(asGroupId("g-outer"));
    expect(index.leafToOutermost.get(leafKey("node", "n2"))).toBe(asGroupId("g-outer"));
    expect(index.leafToOutermost.has(leafKey("node", "n3"))).toBe(false);
  });
});

describe("selection group helpers", () => {
  const nestedDoc = docWith(
    [node("n1"), node("n2", 40), node("n3", 80)],
    [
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
  );

  it("resolveSelectionLeafNodes flattens nested group units", () => {
    const leaves = resolveSelectionLeafNodes(
      { nodeIds: [], connectorIds: [], groupIds: [asGroupId("g-outer")] },
      nestedDoc,
    );
    expect(leaves.map((n) => n.id)).toEqual([asNodeId("n1"), asNodeId("n2"), asNodeId("n3")]);
  });

  it("outermostGroupIdForLeaf returns the top-layer group", () => {
    expect(outermostGroupIdForLeaf(nestedDoc, { kind: "node", id: asNodeId("n1") })).toBe(
      asGroupId("g-outer"),
    );
    expect(outermostGroupIdForLeaf(nestedDoc, { kind: "node", id: asNodeId("missing") })).toBeNull();
  });

  it("countTopLayerGroupableTargets counts mixed node+connector+group units", () => {
    const selection = {
      nodeIds: [asNodeId("n3")],
      connectorIds: [asConnectorId("c1")],
      groupIds: [asGroupId("g-inner")],
    };
    expect(countTopLayerGroupableTargets(selection, nestedDoc)).toBe(3);
  });

  it("isUngroupableSelection is true only for a single non-template group unit", () => {
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [asGroupId("g-outer")],
    };
    expect(isUngroupableSelection(unit, nestedDoc)).toBe(true);

    expect(
      isUngroupableSelection(
        { nodeIds: [asNodeId("n3")], connectorIds: [], groupIds: [asGroupId("g-outer")] },
        nestedDoc,
      ),
    ).toBe(false);

    const templated = {
      ...nestedDoc,
      groups: nestedDoc.groups!.map((g) =>
        g.id === asGroupId("g-outer") ? { ...g, templateInstance: true } : g,
      ),
    };
    expect(isUngroupableSelection(unit, templated)).toBe(false);
  });
});
