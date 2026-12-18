import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramEventBus } from "../events";
import { DefaultNodeRegistry } from "../plugins";
import type { NodeTypeDefinition } from "../plugins/types";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import {
  SELECTION_CLIPBOARD_VERSION,
  createPasteSelectionCommand,
} from "../clipboard";
import { sortedSceneItemsForRender } from "../render/scene";
import { asConnectorId, asNodeId, type NodeId } from "../types";

import { createCreateNodeCommand } from "./createNode";
import { createDuplicateNodeCommand } from "./duplicateNode";
import { isFrameStackNode } from "./frameZBand";
import {
  createBringForwardCommand,
  createBringToFrontCommand,
  createSendBackwardCommand,
  createSendToBackCommand,
} from "./zOrder";

function storeWithNodes(zIndexes: readonly number[]): {
  store: DocumentStore;
  eventBus: DiagramEventBus;
} {
  const eventBus = new DiagramEventBus();
  const store = new DocumentStore(createEmptyDocument(), { eventBus });
  zIndexes.forEach((zIndex, i) => {
    store.addNode(
      createNodeRecord({
        id: asNodeId(`n${i}`),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex,
      }),
    );
  });
  return { store, eventBus };
}

function emptyStore(): { store: DocumentStore; eventBus: DiagramEventBus } {
  return storeWithNodes([]);
}

function zIndexOf(store: DocumentStore, id: NodeId): number {
  return store.getDocument().nodes.find((n) => n.id === id)!.zIndex;
}

function paintOrder(store: DocumentStore): string[] {
  return sortedSceneItemsForRender(store.getDocument()).map((item) =>
    item.kind === "node" ? String(item.node.id) : String(item.connector.id),
  );
}

describe("createBringToFrontCommand", () => {
  it("moves the node to the end of the shared paint stack", () => {
    const { store } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n2");
    const cmd = createBringToFrontCommand(store, target);
    expect(cmd).not.toBeNull();

    cmd!.apply(store);
    expect(paintOrder(store).at(-1)).toBe("n2");
    for (const node of store.getDocument().nodes) {
      if (node.id !== target) expect(node.zIndex).toBeLessThan(zIndexOf(store, target));
    }
  });

  it("reverts to the prior zIndex", () => {
    const { store } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n2");
    const cmd = createBringToFrontCommand(store, target)!;

    cmd.apply(store);
    cmd.revert(store);
    expect(zIndexOf(store, target)).toBe(3);
  });

  it("returns null when the node is missing", () => {
    const { store } = storeWithNodes([0, 1]);
    expect(createBringToFrontCommand(store, asNodeId("missing"))).toBeNull();
  });

  it("returns null when the node is already at the front", () => {
    const { store } = storeWithNodes([0, 1, 2]);
    expect(createBringToFrontCommand(store, asNodeId("n2"))).toBeNull();
  });

  it("emits node:zChanged on apply", () => {
    const { store, eventBus } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n2");
    const spy = vi.fn();
    eventBus.on("node:zChanged", spy);

    createBringToFrontCommand(store, target)!.apply(store);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.some((call) => call[0].nodeId === target)).toBe(true);
  });
});

describe("createSendToBackCommand", () => {
  it("moves the node to the start of the shared paint stack", () => {
    const { store } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n1");
    const cmd = createSendToBackCommand(store, target);
    expect(cmd).not.toBeNull();

    cmd!.apply(store);
    expect(paintOrder(store)[0]).toBe("n1");
    for (const node of store.getDocument().nodes) {
      if (node.id !== target) expect(node.zIndex).toBeGreaterThan(zIndexOf(store, target));
    }
  });

  it("reverts to the prior zIndex", () => {
    const { store } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n1");
    const cmd = createSendToBackCommand(store, target)!;

    cmd.apply(store);
    cmd.revert(store);
    expect(zIndexOf(store, target)).toBe(5);
  });

  it("returns null when the node is missing", () => {
    const { store } = storeWithNodes([0, 1]);
    expect(createSendToBackCommand(store, asNodeId("missing"))).toBeNull();
  });

  it("returns null when the node is already at the back", () => {
    const { store } = storeWithNodes([0, 1, 2]);
    expect(createSendToBackCommand(store, asNodeId("n0"))).toBeNull();
  });

  it("emits node:zChanged on apply", () => {
    const { store, eventBus } = storeWithNodes([0, 5, 3]);
    const target = asNodeId("n1");
    const spy = vi.fn();
    eventBus.on("node:zChanged", spy);

    createSendToBackCommand(store, target)!.apply(store);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.some((call) => call[0].nodeId === target)).toBe(true);
  });
});

describe("Property 6: Extreme z-order values (Task 3.3)", () => {
  it("bring-to-front is strictly above all others; send-to-back is strictly below", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -20, max: 20 }), { minLength: 2, maxLength: 8 }),
        (zIndexes) => {
          const { store } = storeWithNodes(zIndexes);
          const target = asNodeId("n0");

          const front = createBringToFrontCommand(store, target);
          if (front !== null) {
            front.apply(store);
            const frontZ = zIndexOf(store, target);
            for (const node of store.getDocument().nodes) {
              if (node.id !== target) expect(node.zIndex).toBeLessThan(frontZ);
            }
            expect(paintOrder(store).at(-1)).toBe("n0");
          }

          const { store: store2 } = storeWithNodes(zIndexes);
          const back = createSendToBackCommand(store2, target);
          if (back !== null) {
            back.apply(store2);
            const backZ = zIndexOf(store2, target);
            for (const node of store2.getDocument().nodes) {
              if (node.id !== target) expect(node.zIndex).toBeGreaterThan(backZ);
            }
            expect(paintOrder(store2)[0]).toBe("n0");
          }
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 7: Z-order command undo round-trip (Task 3.4)", () => {
  const factories = [
    (store: DocumentStore, id: NodeId) => createBringForwardCommand(store, id),
    (store: DocumentStore, id: NodeId) => createSendBackwardCommand(store, id),
    (store: DocumentStore, id: NodeId) => createBringToFrontCommand(store, id),
    (store: DocumentStore, id: NodeId) => createSendToBackCommand(store, id),
  ] as const;

  it("apply then revert restores prior zIndex for step and extreme commands", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -20, max: 20 }), { minLength: 3, maxLength: 8 }),
        fc.integer({ min: 0, max: 3 }),
        (zIndexes, factoryIndex) => {
          const { store } = storeWithNodes(zIndexes);
          const target = asNodeId("n1");
          const before = store.getDocument().nodes.map((n) => ({ id: n.id, z: n.zIndex }));
          const cmd = factories[factoryIndex]!(store, target);
          if (cmd === null) return;
          cmd.apply(store);
          cmd.revert(store);
          for (const entry of before) {
            expect(zIndexOf(store, entry.id)).toBe(entry.z);
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("Frame_Z_Band z-order clamp", () => {
  function frameRegistry(): DefaultNodeRegistry {
    const registry = new DefaultNodeRegistry();
    const stub = (typeId: string, stackBand: "default" | "frame" | undefined = undefined): NodeTypeDefinition => {
      const def: NodeTypeDefinition = {
        typeId,
        ...(stackBand !== undefined ? { stackBand } : {}),
        createDefault: () =>
          createNodeRecord({
            id: asNodeId(`${typeId}-ph`),
            type: typeId,
            bounds: { x: 0, y: 0, width: 10, height: 10 },
          }),
        getPorts: () => [],
        renderers: {
          svg: { drawLocal: () => {} },
          canvas2d: { drawLocal: () => {} },
          json: { serialize: () => ({}), deserialize: () => ({}) },
        },
      };
      return def;
    };
    registry.register(stub("frame", "frame"));
    registry.register(stub("rectangle"));
    return registry;
  }

  it("bring-to-front on a frame stays at top of frame band only", () => {
    const registry = frameRegistry();
    const { store } = emptyStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("f0"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("f1"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 2,
      }),
    );
    createBringToFrontCommand(store, asNodeId("f0"), registry)!.apply(store);
    expect(paintOrder(store)).toEqual(["f1", "f0", "r0"]);
  });

  it("send-to-back on a shape stops above all frames", () => {
    const registry = frameRegistry();
    const { store } = emptyStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("f0"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r1"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 2,
      }),
    );
    createSendToBackCommand(store, asNodeId("r1"), registry)!.apply(store);
    expect(paintOrder(store)[0]).toBe("f0");
    expect(paintOrder(store)).toEqual(["f0", "r1", "r0"]);
  });

  it("returns null when frame bring-to-front is already at band top", () => {
    const registry = frameRegistry();
    const { store } = emptyStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("f0"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );
    expect(createBringToFrontCommand(store, asNodeId("f0"), registry)).toBeNull();
  });

  it("step forward/back keep frames below non-frames (Task 4.4)", () => {
    const registry = frameRegistry();
    const { store } = emptyStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("f0"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("f1"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 2,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r1"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 3,
      }),
    );
    createBringForwardCommand(store, asNodeId("f0"), registry)!.apply(store);
    assertFrameBandInvariant(store, registry);
    expect(paintOrder(store).indexOf("f0")).toBeLessThan(paintOrder(store).indexOf("r0"));

    createSendBackwardCommand(store, asNodeId("r1"), registry)!.apply(store);
    assertFrameBandInvariant(store, registry);
    expect(paintOrder(store).slice(0, 2).every((id) => id.startsWith("f"))).toBe(true);
    expect(paintOrder(store).at(-1)).toBe("r0");
  });

  it("duplicate frame lands in the frame band (Task 4.4)", () => {
    const registry = frameRegistry();
    const { store } = emptyStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("f0"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );
    createDuplicateNodeCommand(registry, store, asNodeId("f0"), { x: 16, y: 16 })!.apply(
      store,
    );
    assertFrameBandInvariant(store, registry);
    const frames = store
      .getDocument()
      .nodes.filter((n) => isFrameStackNode(n, registry));
    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      expect(frame.zIndex).toBeLessThan(zIndexOf(store, asNodeId("r0")));
    }
  });
});

function assertFrameBandInvariant(
  store: DocumentStore,
  registry: DefaultNodeRegistry,
): void {
  const items = sortedSceneItemsForRender(store.getDocument());
  let maxFrameIdx = -1;
  let minRestIdx = Infinity;
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.kind === "node" && isFrameStackNode(item.node, registry)) {
      maxFrameIdx = Math.max(maxFrameIdx, i);
    } else {
      minRestIdx = Math.min(minRestIdx, i);
    }
  }
  if (maxFrameIdx >= 0 && minRestIdx < Infinity) {
    expect(maxFrameIdx).toBeLessThan(minRestIdx);
  }
}

describe("Property 3: Frame band invariant (Task 4.5)", () => {
  function propertyRegistry(): DefaultNodeRegistry {
    const registry = new DefaultNodeRegistry();
    const stub = (typeId: string, stackBand: "default" | "frame" | undefined = undefined): NodeTypeDefinition => {
      const def: NodeTypeDefinition = {
        typeId,
        ...(stackBand !== undefined ? { stackBand } : {}),
        createDefault: (partial) =>
          createNodeRecord({
            id: partial?.id ?? asNodeId(`${typeId}-ph`),
            type: typeId,
            bounds: partial?.bounds ?? { x: 0, y: 0, width: 10, height: 10 },
            ...partial,
          }),
        getPorts: () => [],
        renderers: {
          svg: { drawLocal: () => {} },
          canvas2d: { drawLocal: () => {} },
          json: { serialize: () => ({}), deserialize: () => ({}) },
        },
      };
      return def;
    };
    registry.register(stub("frame", "frame"));
    registry.register(stub("rectangle"));
    return registry;
  }

  it("every frame densified index stays below every non-frame node and connector", () => {
    const registry = propertyRegistry();
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 6 }),
        (frameCount, rectCount, opCodes) => {
          const store = new DocumentStore(createEmptyDocument());
          for (let i = 0; i < frameCount; i++) {
            createCreateNodeCommand(registry, store, "frame", { x: i * 20, y: 0 }, {
              snapEnabled: false,
            }).apply(store);
          }
          for (let i = 0; i < rectCount; i++) {
            createCreateNodeCommand(registry, store, "rectangle", { x: i * 20, y: 40 }, {
              snapEnabled: false,
            }).apply(store);
          }
          store.addConnector({
            id: asConnectorId("c0"),
            type: "default",
            source: { kind: "port" as const, nodeId: store.getDocument().nodes[0]!.id, portId: "e" },
            target: {
              kind: "port" as const, nodeId: store.getDocument().nodes[store.getDocument().nodes.length - 1]!.id,
              portId: "w",
            },
            routing: "straight",
            waypoints: [],
            zIndex: 50,
            style: {
              stroke: "#000",
              strokeWidth: 1,
              strokeDasharray: "solid",
              opacity: 1,
            },
          });

          for (const code of opCodes) {
            const doc = store.getDocument();
            const nodes = doc.nodes;
            if (nodes.length === 0) continue;
            const target = nodes[code % nodes.length]!;
            switch (code % 6) {
              case 0: {
                createBringToFrontCommand(store, target.id, registry)?.apply(store);
                break;
              }
              case 1: {
                createSendToBackCommand(store, target.id, registry)?.apply(store);
                break;
              }
              case 2: {
                createBringForwardCommand(store, target.id, registry)?.apply(store);
                break;
              }
              case 3: {
                createSendBackwardCommand(store, target.id, registry)?.apply(store);
                break;
              }
              case 4: {
                createDuplicateNodeCommand(registry, store, target.id, {
                  x: 8,
                  y: 8,
                })?.apply(store);
                break;
              }
              default: {
                createPasteSelectionCommand(
                  registry,
                  store,
                  {
                    version: SELECTION_CLIPBOARD_VERSION,
                    nodes: [{ node: target, adapterPayload: {} }],
                    connectors: [],
                  },
                  { x: 12, y: 12 },
                )?.apply(store);
                break;
              }
            }
            assertFrameBandInvariant(store, registry);
          }
        },
      ),
      { numRuns: 30 },
    );
  });
});
