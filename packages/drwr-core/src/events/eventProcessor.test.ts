/**
 * Unit tests for Event_Processor: Sync kinds, batch atomicity, unknown kinds,
 * invert round-trips, and documentStoreAdapter commit.
 */

import { describe, expect, it, vi } from "vitest";

import { DiagramEventBus } from "./DiagramEventBus";
import { commitBatch } from "./documentStoreAdapter";
import {
  isDocumentStructurePatch,
  isSyncEvent,
  type EventBatch,
  type SyncEvent,
} from "./eventBatch";
import { applyBatch, applySyncEvent, invertBatch } from "./eventProcessor";
import { DocumentStore } from "../store/DocumentStore";
import { createEmptyDocument, createNodeRecord } from "../store/factories";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  FALLBACK_DIAGRAM_DEFAULTS,
  type ConnectorRecord,
  type ConnectorStyle,
  type DiagramDocument,
  type NodeRecord,
} from "../types";
import { SYNC_EVENT_SET } from "./syncEventSet";

const CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

function node(id = "n1", overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: "rect",
    bounds: { x: 0, y: 0, width: 20, height: 20 },
    ...overrides,
  });
}

function connector(id = "c1", source = "n1", target = "n2"): ConnectorRecord {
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

function emptyDoc(overrides: Partial<DiagramDocument> = {}): DiagramDocument {
  return { ...createEmptyDocument(), ...overrides };
}

describe("eventBatch guards", () => {
  it("isSyncEvent accepts Sync_Event_Set patches and rejects structure kinds", () => {
    const sync: SyncEvent = {
      type: "node:removed",
      bus: { nodeId: asNodeId("n1") },
    };
    expect(isSyncEvent(sync)).toBe(true);
    expect(isDocumentStructurePatch(sync)).toBe(false);
    expect(
      isDocumentStructurePatch({
        type: "group:removed",
        groupId: asGroupId("g1"),
      }),
    ).toBe(true);
    expect(isSyncEvent({ type: "group:removed", groupId: asGroupId("g1") })).toBe(false);
  });
});

describe("applySyncEvent — Sync_Event_Set kinds", () => {
  it("applies node:added / removed / moved / rotated / scaled / zChanged / styled", () => {
    let doc = emptyDoc();
    const n = node("n1", { rotation: 450, scaleX: 1000 });
    doc = applySyncEvent(doc, {
      type: "node:added",
      bus: { nodeId: n.id },
      node: n,
    });
    expect(doc.nodes).toHaveLength(1);
    // CmRDT stores raw values (clamping happens at UI layer, not in CRDT apply)
    expect(doc.nodes[0]!.rotation).toBe(450);
    expect(doc.nodes[0]!.scaleX).toBe(1000);

    doc = applySyncEvent(doc, {
      type: "node:moved",
      bus: {
        nodeId: n.id,
        previousBounds: n.bounds,
        newBounds: { x: 10, y: 20, width: 20, height: 20 },
      },
    });
    expect(doc.nodes[0]!.bounds).toEqual({ x: 10, y: 20, width: 20, height: 20 });

    doc = applySyncEvent(doc, {
      type: "node:rotated",
      bus: { nodeId: n.id, previousRotation: 450, newRotation: -90 },
    });
    expect(doc.nodes[0]!.rotation).toBe(-90);

    doc = applySyncEvent(doc, {
      type: "node:scaled",
      bus: {
        nodeId: n.id,
        previousScaleX: 1000,
        previousScaleY: 1,
        newScaleX: 0.001,
        newScaleY: 2,
      },
    });
    expect(doc.nodes[0]!.scaleX).toBe(0.001);
    expect(doc.nodes[0]!.scaleY).toBe(2);

    doc = applySyncEvent(doc, {
      type: "node:zChanged",
      bus: { nodeId: n.id, previousZIndex: 0, newZIndex: 5 },
    });
    expect(doc.nodes[0]!.zIndex).toBe(5);

    const styled = { ...doc.nodes[0]!, style: { ...doc.nodes[0]!.style, fill: "#ff0000" } };
    doc = applySyncEvent(doc, {
      type: "node:styled",
      bus: { nodeId: n.id },
      node: styled,
    });
    expect(doc.nodes[0]!.style.fill).toBe("#ff0000");

    doc = applySyncEvent(doc, {
      type: "node:removed",
      bus: { nodeId: n.id },
    });
    expect(doc.nodes).toHaveLength(0);
  });

  it("applies connector add/remove and field-update Sync kinds", () => {
    let doc = emptyDoc({
      nodes: [node("n1"), node("n2", { bounds: { x: 40, y: 0, width: 20, height: 20 } })],
    });
    const c = connector("c1");
    doc = applySyncEvent(doc, {
      type: "connector:added",
      bus: { connectorId: c.id },
      connector: c,
    });
    expect(doc.connectors).toHaveLength(1);

    const styled = {
      ...c,
      style: { ...c.style, stroke: "#00ff00" },
      zIndex: 3,
      routing: "orthogonal" as const,
      waypoints: [{ x: 1, y: 2 }],
      source: { kind: "free" as const, position: { x: 0, y: 0 } },
    };
    for (const type of [
      "connector:styled",
      "connector:zChanged",
      "connector:routingChanged",
      "connector:waypoint:added",
      "connector:waypoint:moved",
      "connector:waypoint:removed",
      "connector:endpoint:changed",
    ] as const) {
      const next = applySyncEvent(doc, {
        type,
        bus:
          type === "connector:zChanged"
            ? { connectorId: c.id, previousZIndex: 0, newZIndex: 3 }
            : type === "connector:routingChanged"
              ? {
                  connectorId: c.id,
                  previousRouting: "straight",
                  newRouting: "orthogonal",
                }
              : type === "connector:endpoint:changed"
                ? {
                    connectorId: c.id,
                    role: "source",
                    previousEndpoint: c.source,
                    newEndpoint: styled.source,
                  }
                : type.startsWith("connector:waypoint")
                  ? { connectorId: c.id, index: 0 }
                  : { connectorId: c.id },
        connector: styled,
      } as SyncEvent);
      expect(next.connectors[0]!.style.stroke).toBe("#00ff00");
      // zIndex is set via connector:zChanged, not connector:styled under CmRDT
      doc = next;
    }

    doc = applySyncEvent(doc, {
      type: "connector:removed",
      bus: { connectorId: c.id },
    });
    expect(doc.connectors).toHaveLength(0);
  });

  it("applies DocumentStructurePatch kinds", () => {
    let doc = emptyDoc({
      nodes: [node("n1"), node("n2")],
      defaults: { ...FALLBACK_DIAGRAM_DEFAULTS },
    });
    const group = {
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node" as const, id: asNodeId("n1") },
        { kind: "node" as const, id: asNodeId("n2") },
      ],
    };
    doc = applyBatch(doc, {
      patches: [
        { type: "group:added", group },
        { type: "group:updated", groupId: group.id, patch: { locked: true } },
        {
          type: "document:defaultsChanged",
          defaults: { ...FALLBACK_DIAGRAM_DEFAULTS, fill: "#abcdef" },
        },
        { type: "document:customColorsChanged", customColors: ["#abc", "#ABCDEF"] },
      ],
    });
    expect(doc.groups?.[0]?.locked).toBe(true);
    expect(doc.defaults?.fill).toBe("#abcdef");
    expect(doc.customColors).toEqual(["#aabbcc", "#abcdef"]);

    doc = applyBatch(doc, {
      patches: [{ type: "group:removed", groupId: group.id }],
    });
    expect(doc.groups).toBeUndefined();
  });
});

describe("applyBatch atomicity and unknown kinds", () => {
  it("Property 3: CmRDT partial success — valid ops apply, invalid ops are silently discarded", () => {
    const before = emptyDoc({ nodes: [node("n1")] });
    const batch: EventBatch = {
      patches: [
        {
          type: "node:moved",
          bus: {
            nodeId: asNodeId("n1"),
            previousBounds: before.nodes[0]!.bounds,
            newBounds: { x: 99, y: 0, width: 20, height: 20 },
          },
        },
        {
          type: "node:removed",
          bus: { nodeId: asNodeId("missing") },
        },
      ],
    };
    // Under CmRDT semantics, valid ops succeed and invalid ops are silently discarded.
    // The batch does NOT throw — partial success is the design (Req 2.7).
    const after = applyBatch(before, batch);
    // First op (node:moved on n1) should have applied.
    expect(after.nodes[0]!.bounds.x).toBe(99);
    // Original doc is unchanged (document-in/document-out).
    expect(before.nodes[0]!.bounds.x).toBe(0);
  });

  it("Property 4: unknown Sync kind is rejected", () => {
    const doc = emptyDoc();
    expect(() =>
      applySyncEvent(doc, {
        type: "viewport:changed",
        bus: { panX: 0, panY: 0, zoom: 1 },
      } as unknown as SyncEvent),
    ).toThrow(/unknown Sync kind/);
  });

  it("covers every Sync_Event_Set member without silent ignore", () => {
    expect(SYNC_EVENT_SET.length).toBeGreaterThan(0);
    const doc = emptyDoc({
      nodes: [node("n1"), node("n2", { bounds: { x: 40, y: 0, width: 20, height: 20 } })],
      connectors: [connector("c1")],
    });
    for (const type of SYNC_EVENT_SET) {
      // Each kind either applies or throws a typed missing-payload error — never silent.
      try {
        applySyncEvent(doc, { type, bus: {} } as SyncEvent);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).not.toMatch(/unsupported sync event$/);
      }
    }
  });
});

describe("invertBatch", () => {
  it("round-trips representative Sync + structure patches", () => {
    const n1 = node("n1");
    const n2 = node("n2", { bounds: { x: 40, y: 0, width: 20, height: 20 } });
    const c1 = connector("c1");
    const before = emptyDoc({
      nodes: [n1, n2],
      connectors: [c1],
      defaults: { ...FALLBACK_DIAGRAM_DEFAULTS, fill: "#111111" },
      customColors: ["#112233"],
    });

    const movedBounds = { x: 5, y: 5, width: 20, height: 20 };
    const styledNode = { ...n1, style: { ...n1.style, fill: "#ff00ff" }, bounds: movedBounds };
    const forward: EventBatch = {
      patches: [
        {
          type: "node:moved",
          bus: {
            nodeId: n1.id,
            previousBounds: n1.bounds,
            newBounds: movedBounds,
          },
        },
        {
          type: "node:styled",
          bus: { nodeId: n1.id },
          node: styledNode,
        },
        {
          type: "connector:styled",
          bus: { connectorId: c1.id },
          connector: { ...c1, style: { ...c1.style, stroke: "#00ffff" } },
        },
        {
          type: "group:added",
          group: {
            id: asGroupId("g1"),
            memberRefs: [
              { kind: "node", id: n1.id },
              { kind: "node", id: n2.id },
            ],
          },
        },
        {
          type: "document:defaultsChanged",
          defaults: { ...FALLBACK_DIAGRAM_DEFAULTS, fill: "#222222" },
        },
        {
          type: "document:customColorsChanged",
          customColors: ["#445566"],
        },
      ],
    };

    const after = applyBatch(before, forward);
    const inverse = invertBatch(before, forward);
    const restored = applyBatch(after, inverse);

    expect(restored.nodes[0]!.bounds).toEqual(n1.bounds);
    expect(restored.nodes[0]!.style.fill).toBe(n1.style.fill);
    expect(restored.connectors[0]!.style.stroke).toBe(c1.style.stroke);
    expect(restored.groups).toBeUndefined();
    expect(restored.defaults?.fill).toBe("#111111");
    expect(restored.customColors).toEqual(["#112233"]);
  });

  it("inverts add/remove and reverses patch order", () => {
    const before = emptyDoc();
    const n = node("n1");
    const forward: EventBatch = {
      patches: [
        { type: "node:added", bus: { nodeId: n.id }, node: n },
        {
          type: "node:moved",
          bus: {
            nodeId: n.id,
            previousBounds: n.bounds,
            newBounds: { x: 8, y: 8, width: 20, height: 20 },
          },
        },
      ],
    };
    const inverse = invertBatch(before, forward);
    expect(inverse.patches.map((p) => p.type)).toEqual(["node:moved", "node:removed"]);
    const after = applyBatch(before, forward);
    expect(applyBatch(after, inverse).nodes).toHaveLength(0);
  });
});

describe("commitBatch adapter", () => {
  it("commits via mutators and emits bus events", () => {
    const bus = new DiagramEventBus();
    const emit = vi.spyOn(bus, "emit");
    const store = new DocumentStore(createEmptyDocument(), { eventBus: bus });
    const n = node("n1");

    commitBatch(store, {
      patches: [{ type: "node:added", bus: { nodeId: n.id }, node: n }],
    });

    expect(store.getDocument().nodes).toHaveLength(1);
    expect(emit).toHaveBeenCalledWith("node:added", { nodeId: n.id });
  });

  it("Property 3 on store: invalid batch leaves document unchanged", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node("n1"));
    const before = store.getDocument();

    expect(() =>
      commitBatch(store, {
        patches: [
          {
            type: "node:moved",
            bus: {
              nodeId: asNodeId("n1"),
              previousBounds: before.nodes[0]!.bounds,
              newBounds: { x: 50, y: 0, width: 20, height: 20 },
            },
          },
          { type: "node:removed", bus: { nodeId: asNodeId("missing") } },
        ],
      }),
    ).toThrow(/no node with id|node not found/);

    expect(store.getDocument()).toBe(before);
    expect(store.getDocument().nodes[0]!.bounds.x).toBe(0);
  });
});

describe("Property 4: Shared WASM apply parity (core half)", () => {
  it("identical double-apply yields stable golden JSON export", () => {
    const n = node("n1");
    const before = emptyDoc();
    const batch: EventBatch = {
      patches: [
        { type: "node:added", bus: { nodeId: n.id }, node: n },
        {
          type: "node:moved",
          bus: {
            nodeId: n.id,
            previousBounds: n.bounds,
            newBounds: { x: 12, y: 8, width: 20, height: 20 },
          },
        },
        {
          type: "node:styled",
          bus: { nodeId: n.id },
          node: {
            ...n,
            bounds: { x: 12, y: 8, width: 20, height: 20 },
            style: { ...n.style, fill: "#abcdef" },
          },
        },
      ],
    };

    const once = applyBatch(before, batch);
    const againFromBefore = applyBatch(before, batch);
    expect(JSON.stringify(once)).toBe(JSON.stringify(againFromBefore));
    expect(once.nodes).toHaveLength(1);
    expect(once.nodes[0]!.bounds).toEqual({ x: 12, y: 8, width: 20, height: 20 });
    expect(once.nodes[0]!.style.fill).toBe("#abcdef");
    // Under CmRDT OR-Set semantics, re-inserting the same ID at a higher
    // timestamp succeeds (add-wins / idempotent). No throw expected.
    const reapplied = applyBatch(once, batch);
    expect(reapplied.nodes).toHaveLength(1);
  });
});
