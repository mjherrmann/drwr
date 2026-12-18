/**
 * Unit tests for lockGates helpers.
 */

import { describe, expect, it } from "vitest";

import { createEmptyDocument, createNodeRecord, DocumentStore } from "../store";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
  type SelectionGroupRecord,
} from "../types";
import {
  isGroupLocked,
  isLeafInsideLockedUnit,
  isLockedUnitSelection,
  selectionTouchesLockedContent,
} from "./lockGates";

const CONNECTOR_STYLE = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid" as const,
  opacity: 1,
};

function seedStore(): DocumentStore {
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 20, height: 20 },
    }),
  );
  store.addNode(
    createNodeRecord({
      id: asNodeId("n2"),
      type: "square",
      bounds: { x: 40, y: 0, width: 20, height: 20 },
    }),
  );
  store.addNode(
    createNodeRecord({
      id: asNodeId("n3"),
      type: "square",
      bounds: { x: 80, y: 0, width: 20, height: 20 },
    }),
  );
  const connector: ConnectorRecord = {
    id: asConnectorId("c1"),
    type: "line",
    source: { kind: "port" as const, nodeId: asNodeId("n1") },
    target: { kind: "port" as const, nodeId: asNodeId("n2") },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: CONNECTOR_STYLE,
  };
  store.addConnector(connector);
  return store;
}

describe("lockGates", () => {
  it("detects locked unit selection and ignores unlocked siblings", () => {
    const store = seedStore();
    const locked: SelectionGroupRecord = {
      id: asGroupId("g-locked"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      locked: true,
    };
    const unlocked: SelectionGroupRecord = {
      id: asGroupId("g-free"),
      memberRefs: [{ kind: "node", id: asNodeId("n3") }, { kind: "connector", id: asConnectorId("c1") }],
    };
    store.addGroup(locked);
    store.addGroup(unlocked);
    const doc = store.getDocument();

    expect(isGroupLocked(doc, locked.id)).toBe(true);
    expect(isGroupLocked(doc, unlocked.id)).toBe(false);

    expect(
      isLockedUnitSelection(
        { nodeIds: [], connectorIds: [], groupIds: [locked.id] },
        doc,
      ),
    ).toBe(true);
    expect(
      isLockedUnitSelection(
        { nodeIds: [], connectorIds: [], groupIds: [unlocked.id] },
        doc,
      ),
    ).toBe(false);
    expect(
      isLockedUnitSelection(
        { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
        doc,
      ),
    ).toBe(false);
  });

  it("detects leaf inside nested locked ancestor", () => {
    const store = seedStore();
    const inner: SelectionGroupRecord = {
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      locked: true,
    };
    const outer: SelectionGroupRecord = {
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: inner.id },
        { kind: "node", id: asNodeId("n3") },
      ],
    };
    store.addGroup(inner);
    store.addGroup(outer);
    const doc = store.getDocument();

    expect(isLeafInsideLockedUnit(doc, { kind: "node", id: asNodeId("n1") })).toBe(true);
    expect(isLeafInsideLockedUnit(doc, { kind: "node", id: asNodeId("n3") })).toBe(false);
    expect(isLeafInsideLockedUnit(doc, { kind: "connector", id: asConnectorId("c1") })).toBe(
      false,
    );
  });

  it("selectionTouchesLockedContent for mixed and nested cases", () => {
    const store = seedStore();
    const locked: SelectionGroupRecord = {
      id: asGroupId("g-locked"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      locked: true,
    };
    store.addGroup(locked);
    const doc = store.getDocument();

    expect(
      selectionTouchesLockedContent(
        { nodeIds: [], connectorIds: [], groupIds: [locked.id] },
        doc,
      ),
    ).toBe(true);
    expect(
      selectionTouchesLockedContent(
        { nodeIds: [asNodeId("n1"), asNodeId("n3")], connectorIds: [], groupIds: [] },
        doc,
      ),
    ).toBe(true);
    expect(
      selectionTouchesLockedContent(
        { nodeIds: [asNodeId("n3")], connectorIds: [], groupIds: [] },
        doc,
      ),
    ).toBe(false);
  });

  it("selectionTouchesLockedContent when unlocked outer nests a locked group", () => {
    const store = seedStore();
    const inner: SelectionGroupRecord = {
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      locked: true,
    };
    const outer: SelectionGroupRecord = {
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: inner.id },
        { kind: "node", id: asNodeId("n3") },
      ],
    };
    store.addGroup(inner);
    store.addGroup(outer);
    const doc = store.getDocument();

    expect(
      selectionTouchesLockedContent(
        { nodeIds: [], connectorIds: [], groupIds: [outer.id] },
        doc,
      ),
    ).toBe(true);
  });
});
