import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DefaultNodeRegistry } from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";

import { createDuplicateNodeCommand, defaultDuplicateOffset } from "./duplicateNode";

function emptyRegistry(): DefaultNodeRegistry {
  return new DefaultNodeRegistry();
}

function storeWithSource(): { store: DocumentStore; source: NodeRecord } {
  const store = new DocumentStore(createEmptyDocument());
  const source: NodeRecord = {
    ...createNodeRecord({
      id: asNodeId("src"),
      type: "rectangle",
      bounds: { x: 10, y: 20, width: 30, height: 40 },
      rotation: 45,
      scaleX: 2,
      scaleY: 3,
      zIndex: 2,
      style: {
        fill: "#abcdef",
        stroke: "#123456",
        strokeWidth: 4,
        strokeDasharray: "dashed",
        fillOpacity: 0.5,
        strokeOpacity: 0.5,
      },
    }),
    label: { text: "hello" },
  };
  store.addNode(source);
  // A second, higher node so max+1 is deterministic.
  store.addNode(
    createNodeRecord({
      id: asNodeId("other"),
      type: "square",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 7,
    }),
  );
  return { store, source };
}

describe("createDuplicateNodeCommand", () => {
  it("clones with a new id, offset bounds, top zIndex, and preserved fields", () => {
    const { store, source } = storeWithSource();
    const cmd = createDuplicateNodeCommand(emptyRegistry(), store, asNodeId("src"), {
      x: 16,
      y: 16,
    });
    expect(cmd).not.toBeNull();

    const clone = cmd!.node;
    const storedSource = store.getDocument().nodes.find((n) => n.id === asNodeId("src"))!;
    expect(clone.id).not.toBe(source.id);
    expect(clone.bounds).toEqual({ x: 26, y: 36, width: 30, height: 40 });
    expect(clone.zIndex).toBe(8); // max(2, 7) + 1
    expect(clone.type).toBe(source.type);
    expect(clone.rotation).toBe(source.rotation);
    expect(clone.scaleX).toBe(source.scaleX);
    expect(clone.scaleY).toBe(source.scaleY);
    expect(clone.style).toEqual(storedSource.style);
    expect(clone.label).toEqual(storedSource.label);
  });

  it("assigns frame-band zIndex when duplicating a frame-stack node", () => {
    const registry = new DefaultNodeRegistry();
    registry.register({
      typeId: "frame",
      stackBand: "frame",
      createDefault: () =>
        createNodeRecord({
          id: asNodeId("frame-ph"),
          type: "frame",
          bounds: { x: 0, y: 0, width: 10, height: 10 },
        }),
      getPorts: () => [],
      renderers: {
        svg: { drawLocal: () => {} },
        canvas2d: { drawLocal: () => {} },
        json: { serialize: () => ({}), deserialize: () => ({}) },
      },
    });
    registry.register({
      typeId: "rectangle",
      createDefault: () =>
        createNodeRecord({
          id: asNodeId("rect-ph"),
          type: "rectangle",
          bounds: { x: 0, y: 0, width: 10, height: 10 },
        }),
      getPorts: () => [],
      renderers: {
        svg: { drawLocal: () => {} },
        canvas2d: { drawLocal: () => {} },
        json: { serialize: () => ({}), deserialize: () => ({}) },
      },
    });
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("f1"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("r1"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 5,
      }),
    );
    const cmd = createDuplicateNodeCommand(registry, store, asNodeId("f1"), { x: 16, y: 16 })!;
    expect(cmd.node.zIndex).toBeLessThan(5);
    expect(cmd.node.zIndex).toBe(1);
  });

  it("leaves the source record unchanged after apply", () => {
    const { store, source } = storeWithSource();
    const cmd = createDuplicateNodeCommand(emptyRegistry(), store, asNodeId("src"), {
      x: 16,
      y: 16,
    })!;
    cmd.apply(store);

    const stored = store.getDocument().nodes.find((n) => n.id === asNodeId("src"))!;
    expect(stored.bounds).toEqual(source.bounds);
    expect(stored.zIndex).toBe(source.zIndex);
  });

  it("does not copy connectors", () => {
    const { store } = storeWithSource();
    const cmd = createDuplicateNodeCommand(emptyRegistry(), store, asNodeId("src"), {
      x: 16,
      y: 16,
    })!;
    cmd.apply(store);
    expect(store.getDocument().connectors).toHaveLength(0);
  });

  it("returns null when the source node is missing", () => {
    const { store } = storeWithSource();
    expect(
      createDuplicateNodeCommand(emptyRegistry(), store, asNodeId("missing"), {
        x: 1,
        y: 1,
      }),
    ).toBeNull();
  });

  it("rebinds adapter-owned payload onto the clone id", () => {
    const payloadById = new Map<string, number>();
    const registry = new DefaultNodeRegistry();
    registry.register({
      typeId: "rectangle",
      createDefault: () => createNodeRecord({ id: asNodeId("x"), type: "rectangle", bounds: { x: 0, y: 0, width: 10, height: 10 } }),
      getPorts: () => [],
      renderers: {
        svg: { drawLocal() {} },
        canvas2d: { drawLocal() {} },
        json: {
          serialize(node) {
            return { value: payloadById.get(String(node.id)) ?? 0 };
          },
          deserialize(data, context) {
            if (context?.nodeId !== undefined && typeof data.value === "number") {
              payloadById.set(context.nodeId, data.value);
            }
            return {};
          },
        },
      },
    });

    const { store } = storeWithSource();
    payloadById.set("src", 42);

    const cmd = createDuplicateNodeCommand(registry, store, asNodeId("src"), {
      x: 16,
      y: 16,
    })!;
    expect(payloadById.get(String(cmd.node.id))).toBe(42);
    expect(payloadById.get("src")).toBe(42);
  });
});

describe("defaultDuplicateOffset", () => {
  it("returns one grid unit on both axes", () => {
    expect(defaultDuplicateOffset(16)).toEqual({ x: 16, y: 16 });
  });
});

describe("Property 8: Duplicate clone identity (Task 4.4)", () => {
  const finite = (min: number, max: number) =>
    fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

  it("clone has new id, offset bounds, max+1 zIndex, and preserved transform/style fields", () => {
    fc.assert(
      fc.property(
        finite(0, 200),
        finite(0, 200),
        finite(10, 120),
        finite(10, 120),
        fc.integer({ min: -180, max: 180 }),
        finite(0.5, 3),
        finite(0.5, 3),
        fc.integer({ min: 1, max: 32 }),
        (x, y, w, h, rotation, scaleX, scaleY, offset) => {
          const store = new DocumentStore(createEmptyDocument());
          const source: NodeRecord = {
            ...createNodeRecord({
              id: asNodeId("src"),
              type: "rectangle",
              bounds: { x, y, width: w, height: h },
              rotation,
              scaleX,
              scaleY,
              zIndex: 2,
              style: {
                fill: "#aabbcc",
                stroke: "#112233",
                strokeWidth: 2,
                strokeDasharray: "solid",
                fillOpacity: 0.75,
                strokeOpacity: 0.75,
              },
            }),
            label: { text: "clone-me" },
          };
          store.addNode(source);
          store.addNode(
            createNodeRecord({
              id: asNodeId("top"),
              type: "square",
              bounds: { x: 0, y: 0, width: 10, height: 10 },
              zIndex: 9,
            }),
          );

          const cmd = createDuplicateNodeCommand(emptyRegistry(), store, asNodeId("src"), {
            x: offset,
            y: offset,
          });
          expect(cmd).not.toBeNull();
          const clone = cmd!.node;
          const storedSource = store.getDocument().nodes.find((n) => n.id === source.id)!;

          expect(clone.id).not.toBe(storedSource.id);
          expect(clone.bounds).toEqual({
            x: storedSource.bounds.x + offset,
            y: storedSource.bounds.y + offset,
            width: w,
            height: h,
          });
          expect(clone.zIndex).toBe(10);
          expect(clone.type).toBe(storedSource.type);
          expect(clone.rotation).toBe(storedSource.rotation);
          expect(clone.scaleX).toBe(storedSource.scaleX);
          expect(clone.scaleY).toBe(storedSource.scaleY);
          expect(clone.style).toEqual(storedSource.style);
          expect(clone.label).toEqual(storedSource.label);

          expect(storedSource.bounds).toEqual({
            x,
            y,
            width: w,
            height: h,
          });
          expect(storedSource.zIndex).toBe(2);
        },
      ),
      { numRuns: 30 },
    );
  });
});
