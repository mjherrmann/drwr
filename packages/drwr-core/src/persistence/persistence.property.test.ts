import { describe, expect, it, vi, afterEach } from "vitest";
import fc from "fast-check";
import "fake-indexeddb/auto";

import { DiagramEngine } from "../engine";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import type { ConnectorTypeDefinition, RoutingContext } from "../plugins";
import {
  BrowserIndexedDBRepository,
  DocumentSerializer,
  documentsDeepEqual,
  installRepositoryPersistence,
} from "./index";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import { asDocumentId, asConnectorId, asNodeId } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function createTestStraightConnectorType(): ConnectorTypeDefinition {
  return {
    typeId: "platform.testStraight",
    computePath(routing: RoutingContext) {
      const { sourcePoint, targetPoint } = routing;
      return {
        svgPath: `M${sourcePoint.x},${sourcePoint.y} L${targetPoint.x},${targetPoint.y}`,
        points: [sourcePoint, targetPoint],
      };
    },
    renderers: {
      svg: { drawPath(): void {} },
      canvas2d: { drawPath(): void {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

function persistenceStack() {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  connectorRegistry.register(createTestStraightConnectorType());
  const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);
  const repository = new BrowserIndexedDBRepository({
    serializer,
    dbName: `drwr-test-${Math.random().toString(36).slice(2, 10)}`,
  });
  return { nodeRegistry, serializer, repository };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Property 1: Document JSON round-trip", () => {
  it("serialize → deserialize preserves persisted fields", () => {
    const { serializer } = persistenceStack();
    fc.assert(
      fc.property(finite(-200, 200), finite(-200, 200), finite(0, 359), (x, y, rotation) => {
        const baseDoc = createEmptyDocument({ id: asDocumentId("rt-1") });
        const doc = {
          ...baseDoc,
          nodes: [
            createNodeRecord({
              id: asNodeId("n1"),
              type: "platform.testRect",
              bounds: { x, y, width: 80, height: 50 },
              rotation,
              scaleX: 1.2,
              scaleY: 0.9,
              diagramDocument: baseDoc,
            }),
          ],
        };
        const roundTrip = serializer.deserialize(serializer.serialize(doc));
        expect(documentsDeepEqual(doc, roundTrip)).toBe(true);
      }),
    );
  });
});

describe("Property 5: Grid settings round-trip", () => {
  it("serialize → deserialize preserves grid settings including snapEnabled", () => {
    const { serializer } = persistenceStack();
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 256 }), fc.boolean(), (gridUnitPx, snapEnabled) => {
        const doc = {
          ...createEmptyDocument({ id: asDocumentId("grid-rt") }),
          grid: { gridUnitPx, snapEnabled },
        };
        const roundTrip = serializer.deserialize(serializer.serialize(doc));
        expect(roundTrip.grid).toEqual({ gridUnitPx, snapEnabled });
      }),
    );
  });
});

describe("Property 3: Style round-trip", () => {
  it("serialize → deserialize preserves distinct fillOpacity and strokeOpacity", () => {
    const { serializer } = persistenceStack();
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (fillOpacity, strokeOpacity) => {
          const doc = {
            ...createEmptyDocument({ id: asDocumentId("opacity-rt") }),
            nodes: [
              createNodeRecord({
                id: asNodeId("n1"),
                type: "platform.testRect",
                bounds: { x: 0, y: 0, width: 80, height: 50 },
                style: {
                  fill: "#ff0000",
                  stroke: "#00ff00",
                  strokeWidth: 2,
                  strokeDasharray: "solid",
                  fillOpacity,
                  strokeOpacity,
                },
              }),
            ],
          };
          const roundTrip = serializer.deserialize(serializer.serialize(doc));
          const style = roundTrip.nodes[0]!.style;
          expect(style.fillOpacity).toBe(fillOpacity);
          expect(style.strokeOpacity).toBe(strokeOpacity);
          expect("opacity" in style).toBe(false);
        },
      ),
    );
  });
});

describe("Property: alignment fields survive round-trip", () => {
  it("serialize → deserialize preserves align and verticalAlign", () => {
    const { serializer } = persistenceStack();
    const horizontals = ["left", "center", "right"] as const;
    const verticals = ["above", "top", "middle", "bottom"] as const;
    fc.assert(
      fc.property(
        fc.constantFrom(...horizontals),
        fc.constantFrom(...verticals),
        fc.stringMatching(/[^\s]+/, { size: "xsmall" }),
        (align, verticalAlign, text) => {
          const baseDoc = createEmptyDocument({ id: asDocumentId("label-rt") });
          const doc = {
            ...baseDoc,
            nodes: [
              createNodeRecord({
                id: asNodeId("n1"),
                type: "platform.testRect",
                bounds: { x: 0, y: 0, width: 80, height: 50 },
                label: { text, align, verticalAlign },
                diagramDocument: baseDoc,
              }),
            ],
          };
          const roundTrip = serializer.deserialize(serializer.serialize(doc));
          expect(roundTrip.nodes[0]!.label).toEqual({ text, align, verticalAlign, fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827" });
        },
      ),
    );
  });
});

describe("Property 2: Id uniqueness", () => {
  it("createNodeId and createConnectorId never collide in a sequence", () => {
    const engine = new DiagramEngine();
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), (count) => {
        const nodeIds = new Set<string>();
        const connectorIds = new Set<string>();
        for (let i = 0; i < count; i += 1) {
          const nodeId = engine.documentStore.createNodeId();
          const connectorId = engine.documentStore.createConnectorId();
          expect(nodeIds.has(nodeId)).toBe(false);
          expect(connectorIds.has(connectorId)).toBe(false);
          nodeIds.add(nodeId);
          connectorIds.add(connectorId);
        }
      }),
    );
  });
});

describe("Property 13: History clear on load", () => {
  it("loadDocument clears undo/redo stacks", async () => {
    const { repository } = persistenceStack();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("hist-1") }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    installRepositoryPersistence(engine, repository);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "platform.testRect",
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    await engine.saveDocument();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "platform.testRect",
        bounds: { x: 10, y: 10, width: 20, height: 20 },
      }),
    );
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);

    await engine.loadDocument(asDocumentId("hist-1"));
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.canUndo()).toBe(false);
    expect(engine.canRedo()).toBe(false);
  });
});

describe("autosave debounce", () => {
  it("schedules a save after document mutations", async () => {
    vi.useFakeTimers();
    const { repository } = persistenceStack();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("auto-1") }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    installRepositoryPersistence(engine, repository, { autosaveDelayMs: 500 });
    const saved = vi.fn();
    engine.eventBus.on("document:saved", saved);

    engine.documentStore.updateViewport({ panX: 1, panY: 2, zoom: 1 });
    expect(saved).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("schedules a save after grid, defaults, and endpoint changes", async () => {
    vi.useFakeTimers();
    const { repository } = persistenceStack();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("auto-meta") }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    installRepositoryPersistence(engine, repository, { autosaveDelayMs: 500 });
    const saved = vi.fn();
    engine.eventBus.on("document:saved", saved);

    engine.documentStore.updateGrid({ gridUnitPx: 24, snapEnabled: false });
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalledTimes(1);

    saved.mockClear();
    engine.documentStore.updateDefaults({
      fill: "#e4e4e7",
      stroke: "#171717",
      strokeWidth: 2,
      labelFontSize: 14,
        labelFontFamily: "sans-serif",
      labelFontWeight: 400,
      labelColor: "#111827",
    });
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalledTimes(1);

    saved.mockClear();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "platform.testRect",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "platform.testRect",
        bounds: { x: 100, y: 0, width: 40, height: 40 },
      }),
    );
    engine.documentStore.addConnector({
      id: asConnectorId("c1"),
      type: "platform.testStraight",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: asNodeId("n2") },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: {
        stroke: "#000",
        strokeWidth: 1,
        strokeDasharray: "solid",
        opacity: 1,
      },
    });
    engine.documentStore.updateConnector(asConnectorId("c1"), {
      target: { kind: "port" as const, nodeId: asNodeId("n1") },
    });
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("flushAutosave resolves after a pending debounced save completes", async () => {
    const { repository } = persistenceStack();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("auto-flush") }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    installRepositoryPersistence(engine, repository, { autosaveDelayMs: 500 });
    const saveStarted = vi.fn();
    const saved = vi.fn();
    engine.eventBus.on("document:saveStarted", saveStarted);
    engine.eventBus.on("document:saved", saved);

    vi.useFakeTimers();
    engine.documentStore.updateViewport({ panX: 5, panY: 0, zoom: 1 });
    vi.useRealTimers();
    await engine.flushAutosave();
    expect(saveStarted).toHaveBeenCalled();
    expect(saved).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("Property 4: Import always creates distinct id", () => {
  it("import with duplicate id increases record count and assigns a new id", async () => {
    const { repository } = persistenceStack();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("prop-import"), name: "Original" }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    installRepositoryPersistence(engine, repository);
    await engine.saveDocument();

    const serialized = engine.getDocumentSerializer().serialize(engine.documentStore.getDocument());
    const beforeCount = (await engine.listDocuments()).length;

    await engine.importDocument(serialized);

    const afterList = await engine.listDocuments();
    expect(afterList.length).toBe(beforeCount + 1);
    const activeId = engine.documentStore.getDocument().id;
    expect(activeId).not.toBe(asDocumentId("prop-import"));
    expect(afterList.filter((entry) => entry.id === activeId)).toHaveLength(1);
  });
});
