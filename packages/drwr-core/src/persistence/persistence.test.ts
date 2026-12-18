import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import "fake-indexeddb/auto";

import { DiagramEngine } from "../engine";
import { createAddNodeCommand } from "../commands";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import {
  APP_SETTINGS_STORE_NAME,
  BrowserIndexedDBRepository,
  CannotDeleteActiveDocumentError,
  DocumentNotFoundError,
  DocumentSerializer,
  DOCUMENTS_STORE_NAME,
  TEMPLATES_STORE_NAME,
  TEMPLATE_PALETTE_GROUPS_STORE_NAME,
  documentsDeepEqual,
  getOrCreateAnonymousUserId,
  getPluginInstall,
  isPluginInstalled,
  listPluginInstalls,
  openDrwrDatabase,
  putPluginInstall,
  removePluginInstall,
  installRepositoryPersistence,
} from "./index";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
  asDocumentId,
  asGroupId,
  asNodeId,
  effectiveConnectorCrossing,
} from "../types";

function setup() {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);
  const repository = new BrowserIndexedDBRepository({
    serializer,
    dbName: `drwr-test-${Math.random().toString(36).slice(2, 10)}`,
  });
  return { nodeRegistry, connectorRegistry, serializer, repository };
}

function bindTestPersistence(
  engine: DiagramEngine,
  repository: ReturnType<typeof setup>["repository"],
  options?: { autosaveDelayMs?: number },
): void {
  installRepositoryPersistence(engine, repository, options ?? {});
}

function engineWithRepository(initial?: Parameters<typeof createEmptyDocument>[0]) {
  const { repository } = setup();
  const engine = new DiagramEngine({
    document: createEmptyDocument(initial),
  });
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  bindTestPersistence(engine, repository);
  return { engine, repository };
}

describe("DocumentSerializer", () => {
  it("round-trips rotation and scale fields", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("doc-1"), name: "Test" });
    const withNode = {
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 5, y: 10, width: 120, height: 80 },
          rotation: 90,
          scaleX: 2,
          scaleY: 0.5,
          diagramDocument: doc,
        }),
      ],
    };
    const serialized = serializer.serialize(withNode);
    const restored = serializer.deserialize(serialized);
    expect(restored.nodes[0]!.rotation).toBe(90);
    expect(restored.nodes[0]!.scaleX).toBe(2);
    expect(restored.nodes[0]!.scaleY).toBe(0.5);
    expect(documentsDeepEqual(withNode, restored)).toBe(true);
  });

  it("round-trips fillOpacity and strokeOpacity on node style", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("doc-opacity"), name: "Opacity" });
    const withNode = {
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 50, height: 50 },
          style: {
            fill: "#ffffff",
            stroke: "#000000",
            strokeWidth: 1,
            strokeDasharray: "solid",
            fillOpacity: 0.25,
            strokeOpacity: 0.75,
          },
        }),
      ],
    };
    const restored = serializer.deserialize(serializer.serialize(withNode));
    expect(restored.nodes[0]!.style.fillOpacity).toBe(0.25);
    expect(restored.nodes[0]!.style.strokeOpacity).toBe(0.75);
  });

  it("defaults missing node payload to empty object on deserialize", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("omit-payload") });
    const serialized = serializer.serialize({
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 40, height: 20 },
          diagramDocument: doc,
        }),
      ],
    });
    const withoutPayload = {
      ...serialized,
      nodes: serialized.nodes.map(({ payload: _payload, ...rest }) => rest),
    };
    const restored = serializer.deserialize(withoutPayload);
    expect(restored.nodes).toHaveLength(1);
    expect(restored.nodes[0]!.type).toBe("platform.testRect");
  });

  it("defaults missing rotation to 0 on deserialize", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument();
    const serialized = serializer.serialize({
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 50, height: 50 },
        }),
      ],
    });
    const withoutRotation = {
      ...serialized,
      nodes: serialized.nodes.map((node) => {
        const { rotation: _rotation, ...rest } = node;
        return rest as typeof node;
      }),
    };
    const restored = serializer.deserialize(withoutRotation);
    expect(restored.nodes[0]!.rotation).toBe(0);
  });

  it("round-trips grid.snapEnabled when true and false", () => {
    const { serializer } = setup();
    for (const snapEnabled of [true, false]) {
      const doc = {
        ...createEmptyDocument({ id: asDocumentId("grid-1") }),
        grid: { gridUnitPx: 16, snapEnabled },
      };
      const restored = serializer.deserialize(serializer.serialize(doc));
      expect(restored.grid.snapEnabled).toBe(snapEnabled);
    }
  });

  it("defaults missing grid.snapEnabled to true on deserialize", () => {
    const { serializer } = setup();
    const serialized = serializer.serialize(createEmptyDocument());
    const { snapEnabled: _snapEnabled, ...gridWithoutSnap } = serialized.grid;
    const withoutSnap = {
      ...serialized,
      grid: gridWithoutSnap as typeof serialized.grid,
    };
    const restored = serializer.deserialize(withoutSnap);
    expect(restored.grid.snapEnabled).toBe(true);
  });

  it("round-trips label align and verticalAlign fields", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("label-align") });
    const withNode = {
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 80, height: 50 },
          label: { text: "Title", align: "left", verticalAlign: "top", offset: { x: 2, y: 3 } },
          diagramDocument: doc,
        }),
      ],
    };
    const restored = serializer.deserialize(serializer.serialize(withNode));
    expect(restored.nodes[0]!.label).toEqual({
      text: "Title",
      align: "left",
      verticalAlign: "top",
      offset: { x: 2, y: 3 },
      fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827",
    });
  });

  it("round-trips outside-top verticalAlign above", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("label-above") });
    const withNode = {
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 80, height: 50 },
          label: { text: "Caption", align: "center", verticalAlign: "above" },
          diagramDocument: doc,
        }),
      ],
    };
    const restored = serializer.deserialize(serializer.serialize(withNode));
    expect(restored.nodes[0]!.label.verticalAlign).toBe("above");
  });

  it("coerces unrecognized verticalAlign to middle", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("label-bad-v") });
    const withNode = {
      ...doc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 80, height: 50 },
          label: { text: "X", align: "left", verticalAlign: "top" },
          diagramDocument: doc,
        }),
      ],
    };
    const serialized = serializer.serialize(withNode);
    const corrupted = {
      ...serialized,
      nodes: [
        {
          ...serialized.nodes[0]!,
          label: { text: "X", align: "left", verticalAlign: "sideways" },
        },
      ],
    } as unknown as typeof serialized;
    const restored = serializer.deserialize(corrupted);
    expect(restored.nodes[0]!.label.verticalAlign).toBe("middle");
  });

  it("round-trips document defaults", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("defaults-rt") }),
      defaults: { fill: "#abcdef", stroke: "#123456", strokeWidth: 2.5, labelFontSize: 14,
        labelFontFamily: "sans-serif", labelFontWeight: 400, labelColor: "#111827" },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.defaults).toEqual({
      fill: "#abcdef",
      stroke: "#123456",
      strokeWidth: 2.5,
      labelFontSize: 14,
        labelFontFamily: "sans-serif",
      labelFontWeight: 400,
      labelColor: "#111827",
    });
  });

  it("round-trips meta.sharedFrom when present", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("shared-from-rt") }),
      meta: {
        sharedFrom: {
          hostDocumentId: asDocumentId("host-doc-1"),
          joinedAt: "2026-07-15T01:00:00.000Z",
          sessionFingerprint: "abcdefghijkl",
        },
      },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.meta).toEqual(doc.meta);
  });

  it("round-trips meta.sessionId when well-formed", () => {
    const { serializer } = setup();
    const sessionId = "AQEBAQEBAQEBAQEBAQEBAQ";
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("session-id-rt") }),
      meta: { sessionId },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.meta?.sessionId).toBe(sessionId);
  });

  it("round-trips meta.description and meta.tags when present", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("desc-tags-rt") }),
      meta: {
        description: "  Architecture overview  ",
        tags: ["  core ", "", "search"],
      },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.meta).toEqual({
      description: "Architecture overview",
      tags: ["core", "search"],
    });
  });

  it("omits empty description and tags on serialize", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("empty-meta") }),
      meta: { description: "   ", tags: ["", "  "] },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.meta).toBeUndefined();
  });

  it("drops malformed meta.sessionId on deserialize", () => {
    const { serializer } = setup();
    const serialized = serializer.serialize(
      createEmptyDocument({ id: asDocumentId("bad-session") }),
    );
    const restored = serializer.deserialize({
      ...serialized,
      meta: { sessionId: "not-a-valid-token" },
    });
    expect(restored.meta?.sessionId).toBeUndefined();
  });

  it("keeps legacy documents without meta loadable", () => {
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("no-meta") });
    const serialized = serializer.serialize(doc);
    expect("meta" in serialized).toBe(false);
    const restored = serializer.deserialize(serialized);
    expect(restored.meta).toBeUndefined();
  });

  it("round-trips connectorCrossing modes", () => {
    const { serializer } = setup();
    for (const connectorCrossing of ["none", "jump", "gap"] as const) {
      const doc = {
        ...createEmptyDocument({ id: asDocumentId(`crossing-${connectorCrossing}`) }),
        defaults: {
          fill: "#abcdef",
          stroke: "#123456",
          strokeWidth: 2.5,
          labelFontSize: 14,
        labelFontFamily: "sans-serif",
          labelFontWeight: 400,
          labelColor: "#111827",
          connectorCrossing,
        },
      };
      const restored = serializer.deserialize(serializer.serialize(doc));
      expect(restored.defaults?.connectorCrossing).toBe(connectorCrossing);
    }
  });

  it("omitted connectorCrossing stays omitted (effective none)", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("crossing-omit") }),
      defaults: {
        fill: "#abcdef",
        stroke: "#123456",
        strokeWidth: 2.5,
        labelFontSize: 14,
        labelFontFamily: "sans-serif",
        labelFontWeight: 400,
        labelColor: "#111827",
      },
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.defaults?.connectorCrossing).toBeUndefined();
  });

  it("coerces unknown connectorCrossing to none without dropping other defaults", () => {
    const { serializer } = setup();
    const serialized = serializer.serialize({
      ...createEmptyDocument({ id: asDocumentId("crossing-unknown") }),
      defaults: {
        fill: "#abcdef",
        stroke: "#123456",
        strokeWidth: 2.5,
        labelFontSize: 14,
        labelFontFamily: "sans-serif",
        labelFontWeight: 400,
        labelColor: "#111827",
      },
    });
    const withUnknown = {
      ...serialized,
      defaults: {
        ...serialized.defaults!,
        connectorCrossing: "bogus" as unknown as "none",
      },
    };
    const restored = serializer.deserialize(withUnknown);
    expect(restored.defaults).toEqual({
      fill: "#abcdef",
      stroke: "#123456",
      strokeWidth: 2.5,
      labelFontSize: 14,
        labelFontFamily: "sans-serif",
      labelFontWeight: 400,
      labelColor: "#111827",
      connectorCrossing: "none",
    });
  });

  it("round-trips document custom colours", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("custom-colors-rt") }),
      customColors: ["#ff0000", "#00ff00"],
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.customColors).toEqual(["#ff0000", "#00ff00"]);
  });

  it("Property 5: round-trip preserves connectorCrossing mode", () => {
    const { serializer } = setup();
    for (const connectorCrossing of ["none", "jump", "gap"] as const) {
      const doc = {
        ...createEmptyDocument({ id: asDocumentId(`prop5-${connectorCrossing}`) }),
        defaults: {
          fill: "#e4e4e7",
          stroke: "#171717",
          strokeWidth: 1,
          labelFontSize: 12,
        labelFontFamily: "sans-serif",
          labelFontWeight: 400,
          labelColor: "#111827",
          connectorCrossing,
        },
      };
      const restored = serializer.deserialize(serializer.serialize(doc));
      expect(restored.defaults?.connectorCrossing).toBe(connectorCrossing);
      expect(effectiveConnectorCrossing(restored)).toBe(connectorCrossing);
    }

    const omitted = createEmptyDocument({ id: asDocumentId("prop5-omit") });
    const restoredOmit = serializer.deserialize(serializer.serialize(omitted));
    expect(restoredOmit.defaults?.connectorCrossing).toBeUndefined();
    expect(effectiveConnectorCrossing(restoredOmit)).toBe("none");
  });

  it("defaults missing defaults block on deserialize", () => {
    const { serializer } = setup();
    const restored = serializer.deserialize(serializer.serialize(createEmptyDocument()));
    expect(restored.defaults).toBeUndefined();
  });

  it("round-trips nested groups and treats legacy docs without groups as empty", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("groups-roundtrip") }),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
          diagramDocument: createEmptyDocument(),
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "platform.testRect",
          bounds: { x: 50, y: 0, width: 40, height: 40 },
          diagramDocument: createEmptyDocument(),
        }),
        createNodeRecord({
          id: asNodeId("n3"),
          type: "platform.testRect",
          bounds: { x: 100, y: 0, width: 40, height: 40 },
          diagramDocument: createEmptyDocument(),
        }),
      ],
      groups: [
        {
          id: asGroupId("g-inner"),
          memberRefs: [
            { kind: "node" as const, id: asNodeId("n1") },
            { kind: "node" as const, id: asNodeId("n2") },
          ],
        },
        {
          id: asGroupId("g-outer"),
          memberRefs: [
            { kind: "group" as const, id: asGroupId("g-inner") },
            { kind: "node" as const, id: asNodeId("n3") },
          ],
        },
      ],
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    expect(restored.groups).toEqual(doc.groups);

    const legacy = serializer.deserialize(serializer.serialize(createEmptyDocument()));
    expect(legacy.groups).toBeUndefined();
  });

  it("prunes dangling memberRefs and groups with fewer than two valid members on load", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("groups-prune") }),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
          diagramDocument: createEmptyDocument(),
        }),
      ],
      groups: [
        {
          id: asGroupId("g-dangling"),
          memberRefs: [
            { kind: "node" as const, id: asNodeId("n1") },
            { kind: "node" as const, id: asNodeId("missing") },
            { kind: "connector" as const, id: asConnectorId("c-missing") },
          ],
        },
        {
          id: asGroupId("g-alone"),
          memberRefs: [{ kind: "node" as const, id: asNodeId("n1") }],
        },
      ],
    };
    const restored = serializer.deserialize(serializer.serialize(doc));
    // g-dangling had only one valid member after prune → dropped; g-alone had <2 → dropped
    expect(restored.groups ?? []).toEqual([]);
  });

  it("legacy labels without fontSize receive fallback fontSize on deserialize", () => {
    const { serializer } = setup();
    const doc = {
      ...createEmptyDocument({ id: asDocumentId("legacy-label") }),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 80, height: 50 },
          label: { text: "Legacy" },
        }),
      ],
    };
    const serialized = serializer.serialize(doc);
    const restored = serializer.deserialize(serialized);
    expect(restored.nodes[0]!.label).toEqual({ text: "Legacy", fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827" });
  });

  it("defaults missing label field to empty text on deserialize", () => {
    const { serializer } = setup();
    const serialized = serializer.serialize({
      ...createEmptyDocument({ id: asDocumentId("no-label") }),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 80, height: 50 },
        }),
      ],
    });
    const withoutLabel = {
      ...serialized,
      nodes: serialized.nodes.map((node) => {
        const { label: _label, ...rest } = node;
        return rest as typeof node;
      }),
    };
    const restored = serializer.deserialize(withoutLabel);
    expect(restored.nodes[0]!.label).toEqual({ text: "", fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827" });
  });
});

describe("BrowserIndexedDBRepository", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", globalThis.indexedDB);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("save → load yields a deeply equal document", async () => {
    const { repository } = setup();
    const baseDoc = createEmptyDocument({ id: asDocumentId("persist-1"), name: "Saved" });
    const doc = {
      ...baseDoc,
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 60 },
          rotation: 30,
          diagramDocument: baseDoc,
        }),
      ],
    };
    await repository.save(doc);
    const loaded = await repository.load(doc.id);
    expect(documentsDeepEqual(doc, loaded)).toBe(true);
  });

  it("throws DocumentNotFoundError for unknown ids", async () => {
    const { repository } = setup();
    await expect(repository.load(asDocumentId("missing"))).rejects.toBeInstanceOf(
      DocumentNotFoundError,
    );
  });

  it("lists document metadata", async () => {
    const { repository } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("list-1"), name: "Listed" });
    await repository.save(doc);
    const list = await repository.list();
    expect(list.some((entry) => entry.id === doc.id && entry.name === "Listed")).toBe(true);
  });

  it("lists sticky meta.sessionId when present", async () => {
    const { repository } = setup();
    const sessionId = "AQEBAQEBAQEBAQEBAQEBAQ";
    const doc = {
      ...createEmptyDocument({
        id: asDocumentId("list-session"),
        name: "Shared",
      }),
      meta: { sessionId },
    };
    await repository.save(doc);
    const list = await repository.list();
    expect(list.find((entry) => entry.id === doc.id)?.sessionId).toBe(sessionId);
  });
});

describe("DiagramEngine persistence", () => {
  it("emits document:saved and document:loaded", async () => {
    const { repository } = setup();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("engine-1") }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    bindTestPersistence(engine, repository);

    const saved = vi.fn();
    const loaded = vi.fn();
    engine.eventBus.on("document:saved", saved);

    await engine.saveDocument();
    expect(saved).toHaveBeenCalledWith({ documentId: asDocumentId("engine-1") });

    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "platform.testRect",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    await engine.saveDocument();

    const fresh = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("other") }),
    });
    fresh.pluginHost.nodeRegistry.register(createTestRectNodeType());
    bindTestPersistence(fresh, repository);
    fresh.eventBus.on("document:loaded", loaded);
    await fresh.loadDocument(asDocumentId("engine-1"));
    expect(loaded).toHaveBeenCalled();
    expect(fresh.documentStore.getDocument().nodes).toHaveLength(1);
    expect(fresh.canUndo()).toBe(false);
  });
});

describe("DiagramEngine document lifecycle", () => {
  it("createDocument persists a new doc, loads it, and emits listChanged", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("seed"), name: "Seed" });
    await engine.saveDocument();
    engine.documentStore.updateViewport({ panX: 10, panY: 20, zoom: 2 });

    const loaded = vi.fn();
    const listChanged = vi.fn();
    const viewportChanged = vi.fn();
    engine.eventBus.on("document:loaded", loaded);
    engine.eventBus.on("document:listChanged", listChanged);
    engine.eventBus.on("viewport:changed", viewportChanged);

    await engine.createDocument();

    const doc = engine.documentStore.getDocument();
    expect(doc.name).toBe("Untitled");
    expect(doc.id).not.toBe(asDocumentId("seed"));
    expect(doc.viewport.zoom).toBe(1);
    expect(loaded).toHaveBeenCalledWith({ documentId: doc.id });
    expect(viewportChanged).toHaveBeenCalledWith({
      panX: doc.viewport.panX,
      panY: doc.viewport.panY,
      zoom: 1,
    });
    expect(listChanged).toHaveBeenCalledTimes(1);
    const list = await engine.listDocuments();
    expect(list.some((entry) => entry.id === doc.id && entry.name === "Untitled")).toBe(true);
    expect(engine.canUndo()).toBe(false);
  });

  it("disambiguates Untitled when a collision exists", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("untitled-1"), name: "Untitled" });
    await engine.saveDocument();
    await engine.createDocument();
    expect(engine.documentStore.getDocument().name).toBe("Untitled 2");
  });

  it("deleteDocument removes a non-active doc and emits listChanged", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("active"), name: "Active" });
    const activeId = engine.documentStore.getDocument().id;
    await engine.saveDocument();
    await engine.createDocument({ name: "Other" });
    const otherId = engine.documentStore.getDocument().id;
    await engine.loadDocument(activeId);

    const listChanged = vi.fn();
    engine.eventBus.on("document:listChanged", listChanged);
    await engine.deleteDocument(otherId);

    const list = await engine.listDocuments();
    expect(list.some((entry) => entry.id === otherId)).toBe(false);
    expect(listChanged).toHaveBeenCalledTimes(1);
  });

  it("deleteDocument throws when deleting the active document", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("active-del"), name: "Active" });
    const activeId = engine.documentStore.getDocument().id;
    await expect(engine.deleteDocument(activeId)).rejects.toBeInstanceOf(
      CannotDeleteActiveDocumentError,
    );
  });

  it("isDocumentEmpty is true for empty active and stored documents", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("empty-check"), name: "Empty" });
    await engine.saveDocument();
    const emptyId = engine.documentStore.getDocument().id;
    expect(await engine.isDocumentEmpty(emptyId)).toBe(true);

    await engine.createDocument({ name: "Other" });
    const otherId = engine.documentStore.getDocument().id;
    await engine.loadDocument(emptyId);
    expect(await engine.isDocumentEmpty(otherId)).toBe(true);
  });

  it("isDocumentEmpty is false when the document has nodes", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("non-empty"), name: "Drawn" });
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "platform.testRect",
      bounds: { x: 0, y: 0, width: 40, height: 40 },
    });
    engine.execute(createAddNodeCommand(node));
    await engine.saveDocument();
    expect(await engine.isDocumentEmpty(engine.documentStore.getDocument().id)).toBe(false);
  });

  it("updateDocumentMeta persists description and tags on the active document", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("meta-active"), name: "Active" });
    await engine.saveDocument();
    const id = engine.documentStore.getDocument().id;

    await engine.updateDocumentMeta(id, {
      description: "Hello",
      tags: ["one", "two"],
    });

    expect(engine.documentStore.getDocument().meta).toEqual({
      description: "Hello",
      tags: ["one", "two"],
    });
    const list = await engine.listDocuments();
    expect(list.find((entry) => entry.id === id)).toMatchObject({
      description: "Hello",
      tags: ["one", "two"],
    });
  });

  it("updateDocumentMeta updates a non-active document without switching", async () => {
    const { engine } = engineWithRepository({ id: asDocumentId("meta-a"), name: "A" });
    await engine.saveDocument();
    const activeId = engine.documentStore.getDocument().id;
    await engine.createDocument({ name: "B" });
    const otherId = engine.documentStore.getDocument().id;
    await engine.loadDocument(activeId);

    await engine.updateDocumentMeta(otherId, {
      description: "Other notes",
      tags: ["x"],
    });

    expect(engine.documentStore.getDocument().id).toBe(activeId);
    const list = await engine.listDocuments();
    expect(list.find((entry) => entry.id === otherId)).toMatchObject({
      description: "Other notes",
      tags: ["x"],
    });
  });

  it("renameDocument updates the name, emits document:renamed, and schedules autosave", async () => {
    const { repository } = setup();
    const engine = new DiagramEngine({
      document: createEmptyDocument({ id: asDocumentId("rename-1"), name: "Before" }),
    });
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    bindTestPersistence(engine, repository, { autosaveDelayMs: 500 });
    await engine.saveDocument();

    vi.useFakeTimers();
    const renamed = vi.fn();
    const saved = vi.fn();
    engine.eventBus.on("document:renamed", renamed);
    engine.eventBus.on("document:saved", saved);

    engine.renameDocument("After");

    expect(engine.documentStore.getDocument().name).toBe("After");
    expect(renamed).toHaveBeenCalledWith({
      documentId: asDocumentId("rename-1"),
      name: "After",
    });
    await vi.advanceTimersByTimeAsync(500);
    await vi.runAllTimersAsync();
    await Promise.resolve();
    expect(saved).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("importDocument mints a new id and loads the imported document", async () => {
    const { engine, repository } = engineWithRepository({
      id: asDocumentId("import-active"),
      name: "Active",
    });
    await engine.saveDocument();

    const source = createEmptyDocument({ id: asDocumentId("import-source"), name: "Imported" });
    const serialized = engine.getDocumentSerializer().serialize({
      ...source,
      nodes: [
        createNodeRecord({
          id: asNodeId("n-import"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
      ],
    });

    const loaded = vi.fn();
    const listChanged = vi.fn();
    engine.eventBus.on("document:loaded", loaded);
    engine.eventBus.on("document:listChanged", listChanged);

    await engine.importDocument(serialized);

    const doc = engine.documentStore.getDocument();
    expect(doc.id).not.toBe(asDocumentId("import-source"));
    expect(doc.name).toBe("Imported");
    expect(doc.nodes).toHaveLength(1);
    expect(loaded).toHaveBeenCalledWith({ documentId: doc.id });
    expect(listChanged).toHaveBeenCalledTimes(1);
    expect(await repository.load(doc.id)).toBeDefined();
  });

  it("adoptGuestSharedCopy mints a local id, keeps the previous library doc, and emits loaded", async () => {
    const { engine, repository } = engineWithRepository({
      id: asDocumentId("guest-prev"),
      name: "Previous",
    });
    await engine.saveDocument();
    const previousId = engine.documentStore.getDocument().id;

    const remote = createEmptyDocument({
      id: asDocumentId("host-remote"),
      name: "Shared Host Doc",
    });
    const loaded = vi.fn();
    const listChanged = vi.fn();
    engine.eventBus.on("document:loaded", loaded);
    engine.eventBus.on("document:listChanged", listChanged);

    await engine.adoptGuestSharedCopy(remote, {
      sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
      sharedFrom: {
        hostDocumentId: remote.id,
        joinedAt: "2026-01-01T00:00:00.000Z",
        sessionFingerprint: "AQEBAQEBAQEB",
      },
    });

    const doc = engine.documentStore.getDocument();
    expect(doc.id).not.toBe(previousId);
    expect(doc.id).not.toBe(remote.id);
    expect(doc.name).toBe("Shared Host Doc");
    expect(doc.meta?.sessionId).toBe("AQEBAQEBAQEBAQEBAQEBAQ");
    expect(doc.meta?.sharedFrom?.hostDocumentId).toBe(remote.id);
    expect(loaded).toHaveBeenCalledWith({ documentId: doc.id });
    expect(listChanged).toHaveBeenCalledTimes(1);
    expect(await repository.load(previousId)).toBeDefined();
    expect(await repository.load(doc.id)).toBeDefined();
  });

  it("adoptGuestSharedCopy reuses an existing local entry with the same sessionId (dedup)", async () => {
    const { engine, repository } = engineWithRepository({
      id: asDocumentId("initial-doc"),
      name: "Initial",
    });
    await engine.saveDocument();

    const remote = createEmptyDocument({
      id: asDocumentId("host-remote"),
      name: "Shared Host Doc",
    });

    // First join — mints a new local entry.
    await engine.adoptGuestSharedCopy(remote, {
      sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
      sharedFrom: {
        hostDocumentId: remote.id,
        joinedAt: "2026-01-01T00:00:00.000Z",
        sessionFingerprint: "AQEBAQEBAQEB",
      },
    });
    const firstLocalId = engine.documentStore.getDocument().id;
    engine.documentStore.updateViewport({ panX: 200, panY: 100, zoom: 0.8 });
    await engine.saveDocument();

    // Second join with same sessionId — should reuse, not create a new entry.
    const remoteUpdated = {
      ...createEmptyDocument({
        id: asDocumentId("host-remote"),
        name: "Updated Name",
      }),
      viewport: { panX: 0, panY: 0, zoom: 1 },
    };
    await engine.adoptGuestSharedCopy(remoteUpdated, {
      sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
      sharedFrom: {
        hostDocumentId: remoteUpdated.id,
        joinedAt: "2026-01-02T00:00:00.000Z",
        sessionFingerprint: "AQEBAQEBAQEB",
      },
    });
    const secondLocalId = engine.documentStore.getDocument().id;

    expect(secondLocalId).toBe(firstLocalId);
    expect(engine.documentStore.getDocument().name).toBe("Updated Name");
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 200,
      panY: 100,
      zoom: 0.8,
    });

    // Should still have exactly 2 docs in repo (initial + one shared), not 3.
    const list = await repository.list();
    expect(list).toHaveLength(2);
  });
});

describe("getOrCreateAnonymousUserId / appSettings", () => {
  it("creates a stable id and reuses it on subsequent calls", async () => {
    const dbName = `drwr-anon-${Math.random().toString(36).slice(2, 10)}`;
    const first = await getOrCreateAnonymousUserId({ dbName });
    const second = await getOrCreateAnonymousUserId({ dbName });
    expect(first.length).toBeGreaterThan(0);
    expect(second).toBe(first);
  });

  it("upgrades a v1 documents-only DB to v2 without losing documents", async () => {
    const dbName = `drwr-upgrade-${Math.random().toString(36).slice(2, 10)}`;
    const { serializer } = setup();
    const doc = createEmptyDocument({ id: asDocumentId("keep-me"), name: "Keep" });
    const serialized = serializer.serialize(doc);

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DOCUMENTS_STORE_NAME)) {
          db.createObjectStore(DOCUMENTS_STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(DOCUMENTS_STORE_NAME, "readwrite");
        tx.objectStore(DOCUMENTS_STORE_NAME).put(serialized);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("v1 seed failed"));
      };
      request.onerror = () => reject(request.error ?? new Error("v1 open failed"));
    });

    const db = await openDrwrDatabase({ dbName });
    expect(db.objectStoreNames.contains(DOCUMENTS_STORE_NAME)).toBe(true);
    expect(db.objectStoreNames.contains(APP_SETTINGS_STORE_NAME)).toBe(true);
    expect(db.objectStoreNames.contains(TEMPLATES_STORE_NAME)).toBe(true);
    expect(db.objectStoreNames.contains(TEMPLATE_PALETTE_GROUPS_STORE_NAME)).toBe(
      true,
    );
    const docs = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(DOCUMENTS_STORE_NAME, "readonly");
      const req = tx.objectStore(DOCUMENTS_STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("getAll failed"));
    });
    db.close();
    expect(docs).toHaveLength(1);
    expect((docs[0] as { id: string }).id).toBe("keep-me");

    const anonId = await getOrCreateAnonymousUserId({ dbName });
    expect(anonId.length).toBeGreaterThan(0);
  });
});

describe("plugin install appSettings", () => {
  const sampleUrl = "https://cdn.example/plugins/collab.js";
  const sampleInstall = {
    url: sampleUrl,
    integrity: "sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  } as const;

  it("putPluginInstall then isPluginInstalled is true", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    expect(await isPluginInstalled(sampleUrl, { dbName })).toBe(false);
    await putPluginInstall(sampleInstall, { dbName });
    expect(await isPluginInstalled(sampleUrl, { dbName })).toBe(true);
    expect(await getPluginInstall(sampleUrl, { dbName })).toEqual(sampleInstall);
  });

  it("unknown url is not installed", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    await putPluginInstall(sampleInstall, { dbName });
    expect(await isPluginInstalled("https://cdn.example/other.js", { dbName })).toBe(
      false,
    );
  });

  it("listPluginInstalls returns only pluginInstall-prefixed records", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    await getOrCreateAnonymousUserId({ dbName });
    await putPluginInstall(sampleInstall, { dbName });
    const other = { url: "https://cdn.example/plugins/other.js" };
    await putPluginInstall(other, { dbName });

    const installs = await listPluginInstalls({ dbName });
    expect(installs).toHaveLength(2);
    expect(installs).toEqual(
      expect.arrayContaining([sampleInstall, other]),
    );
  });

  it("listPluginInstalls omits legacy featureUnlock records", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    const db = await openDrwrDatabase({ dbName });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(APP_SETTINGS_STORE_NAME, "readwrite");
        tx.objectStore(APP_SETTINGS_STORE_NAME).put({
          id: "featureUnlock:legacy",
          value: JSON.stringify({ name: "x", hash: "y" }),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }

    expect(await listPluginInstalls({ dbName })).toEqual([]);
  });

  it("removePluginInstall deletes the record", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    await putPluginInstall(sampleInstall, { dbName });
    await removePluginInstall(sampleUrl, { dbName });
    expect(await getPluginInstall(sampleUrl, { dbName })).toBeNull();
    expect(await listPluginInstalls({ dbName })).toEqual([]);
  });

  it("putPluginInstall persists enabled false and omits enabled true", async () => {
    const dbName = `drwr-plugin-${Math.random().toString(36).slice(2, 10)}`;
    await putPluginInstall(
      { url: sampleUrl, integrity: sampleInstall.integrity, enabled: false },
      { dbName },
    );
    expect(await getPluginInstall(sampleUrl, { dbName })).toEqual({
      url: sampleUrl,
      integrity: sampleInstall.integrity,
      enabled: false,
    });

    await putPluginInstall(
      { url: sampleUrl, integrity: sampleInstall.integrity, enabled: true },
      { dbName },
    );
    expect(await getPluginInstall(sampleUrl, { dbName })).toEqual({
      url: sampleUrl,
      integrity: sampleInstall.integrity,
    });
  });
});
