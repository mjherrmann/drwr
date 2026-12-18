import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramEventBus } from "../../events";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../../store";
import { asNodeId } from "../../types";
import { createResizeNodeCommand } from "../factories";
import { ResizeNodeCommand } from "./resizeCommands";

function storeWithNode() {
  const bus = new DiagramEventBus();
  const store = new DocumentStore(createEmptyDocument(), { eventBus: bus });
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 50, y: 50, width: 100, height: 80 },
      scaleX: 1,
      scaleY: 1,
    }),
  );
  return { store, bus };
}

describe("ResizeNodeCommand", () => {
  it("apply updates scale and bounds origin atomically", () => {
    const { store } = storeWithNode();
    const cmd = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
      { scaleX: 1.5, scaleY: 1.25, boundsX: 40, boundsY: 45 },
      "both",
    );

    cmd.apply(store);

    const node = store.getDocument().nodes[0]!;
    expect(node.scaleX).toBe(1.5);
    expect(node.scaleY).toBe(1.25);
    expect(node.bounds.x).toBe(40);
    expect(node.bounds.y).toBe(45);
    expect(node.bounds.width).toBe(100);
    expect(node.bounds.height).toBe(80);
  });

  it("revert restores the previous pose", () => {
    const { store } = storeWithNode();
    const cmd = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
      { scaleX: 1.5, scaleY: 1.25, boundsX: 40, boundsY: 45 },
      "both",
    );

    cmd.apply(store);
    cmd.revert(store);

    const node = store.getDocument().nodes[0]!;
    expect(node.scaleX).toBe(1);
    expect(node.scaleY).toBe(1);
    expect(node.bounds.x).toBe(50);
    expect(node.bounds.y).toBe(50);
  });

  it("merge keeps earliest previous and latest next for the same node", () => {
    const first = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
      { scaleX: 1.2, scaleY: 1, boundsX: 48, boundsY: 50 },
      "x",
    );
    const second = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1.2, scaleY: 1, boundsX: 48, boundsY: 50 },
      { scaleX: 1.5, scaleY: 1.1, boundsX: 42, boundsY: 48 },
      "both",
    );

    const merged = first.merge(second) as ResizeNodeCommand | null;
    expect(merged).toBeInstanceOf(ResizeNodeCommand);
    expect(merged!.previous).toEqual(first.previous);
    expect(merged!.next).toEqual(second.next);
    expect(merged!.axis).toBe("both");
  });

  it("merge returns null for a different node", () => {
    const first = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
      { scaleX: 1.2, scaleY: 1, boundsX: 48, boundsY: 50 },
      "x",
    );
    const second = new ResizeNodeCommand(
      asNodeId("n2"),
      { scaleX: 1, scaleY: 1, boundsX: 0, boundsY: 0 },
      { scaleX: 1.5, scaleY: 1.5, boundsX: 10, boundsY: 10 },
      "both",
    );
    expect(first.merge(second)).toBeNull();
  });

  it("isNoOp is true when previous and next poses are identical", () => {
    const pose = { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 };
    const cmd = new ResizeNodeCommand(asNodeId("n1"), pose, pose, "both");
    expect(cmd.isNoOp()).toBe(true);
  });

  it("emits node:scaled and node:moved when scale and origin change", () => {
    const { store, bus } = storeWithNode();
    const scaled = vi.fn();
    const moved = vi.fn();
    bus.on("node:scaled", scaled);
    bus.on("node:moved", moved);

    const cmd = new ResizeNodeCommand(
      asNodeId("n1"),
      { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
      { scaleX: 1.5, scaleY: 1.25, boundsX: 40, boundsY: 45 },
      "both",
    );
    cmd.apply(store);

    expect(scaled).toHaveBeenCalledTimes(1);
    expect(scaled).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: asNodeId("n1"),
        previousScaleX: 1,
        previousScaleY: 1,
        newScaleX: 1.5,
        newScaleY: 1.25,
      }),
    );
    expect(moved).toHaveBeenCalledTimes(1);
    expect(moved).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: asNodeId("n1"),
        previousBounds: expect.objectContaining({ x: 50, y: 50 }),
        newBounds: expect.objectContaining({ x: 40, y: 45 }),
      }),
    );
  });

  it("createResizeNodeCommand reads current pose as previous", () => {
    const { store } = storeWithNode();
    const cmd = createResizeNodeCommand(
      store,
      asNodeId("n1"),
      { scaleX: 1.4, scaleY: 1.1, boundsX: 44, boundsY: 46 },
      "x",
    );
    expect(cmd.previous).toEqual({
      scaleX: 1,
      scaleY: 1,
      boundsX: 50,
      boundsY: 50,
    });
    expect(cmd.next).toEqual({
      scaleX: 1.4,
      scaleY: 1.1,
      boundsX: 44,
      boundsY: 46,
    });
  });
});

describe("Property 8: Atomic resize command", () => {
  it("one command updates scale and origin together with correct events", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 2, noNaN: true }),
        fc.double({ min: 0.5, max: 2, noNaN: true }),
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: -100, max: 100 }),
        (scaleX, scaleY, boundsX, boundsY) => {
          const bus = new DiagramEventBus();
          const store = new DocumentStore(createEmptyDocument(), { eventBus: bus });
          store.addNode(
            createNodeRecord({
              id: asNodeId("n1"),
              type: "square",
              bounds: { x: 50, y: 50, width: 100, height: 80 },
            }),
          );

          const scaled = vi.fn();
          const moved = vi.fn();
          bus.on("node:scaled", scaled);
          bus.on("node:moved", moved);

          const updateSpy = vi.spyOn(store, "updateNode");
          const cmd = new ResizeNodeCommand(
            asNodeId("n1"),
            { scaleX: 1, scaleY: 1, boundsX: 50, boundsY: 50 },
            { scaleX, scaleY, boundsX, boundsY },
            "both",
          );
          cmd.apply(store);

          // Reduce emits scale + move patches; each commits via updateNode.
          expect(updateSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
          const node = store.getDocument().nodes[0]!;
          expect(node.scaleX).toBe(scaleX);
          expect(node.scaleY).toBe(scaleY);
          expect(node.bounds.x).toBe(boundsX);
          expect(node.bounds.y).toBe(boundsY);
          expect(node.bounds.width).toBe(100);
          expect(node.bounds.height).toBe(80);

          if (scaleX !== 1 || scaleY !== 1) {
            expect(scaled).toHaveBeenCalled();
          }
          if (boundsX !== 50 || boundsY !== 50) {
            expect(moved).toHaveBeenCalled();
          }
        },
      ),
      { numRuns: 25 },
    );
  });
});
