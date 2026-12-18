import { describe, expect, it, vi } from "vitest";

import { DiagramEventBus } from "./DiagramEventBus";
import type { ContextMenuRequestedPayload } from "./eventMap";
import { asNodeId, type NodeId } from "../types";

describe("DiagramEventBus", () => {
  it("delivers events to all subscribers in registration order", () => {
    const bus = new DiagramEventBus();
    const calls: string[] = [];
    bus.on("node:added", () => calls.push("a"));
    bus.on("node:added", () => calls.push("b"));
    bus.emit("node:added", { nodeId: asNodeId("n1") });
    expect(calls).toEqual(["a", "b"]);
  });

  it("passes the payload", () => {
    const bus = new DiagramEventBus();
    const handler = vi.fn();
    bus.on("node:added", handler);
    bus.emit("node:added", { nodeId: asNodeId("n7") });
    expect(handler).toHaveBeenCalledWith({ nodeId: asNodeId("n7") });
  });

  it("unsubscribes via the returned disposer and via off()", () => {
    const bus = new DiagramEventBus();
    const handler = vi.fn();
    const dispose = bus.on("node:removed", handler);
    dispose();
    bus.emit("node:removed", { nodeId: asNodeId("n1") });
    expect(handler).not.toHaveBeenCalled();

    const h2 = vi.fn();
    bus.on("node:removed", h2);
    bus.off("node:removed", h2);
    bus.emit("node:removed", { nodeId: asNodeId("n1") });
    expect(h2).not.toHaveBeenCalled();
  });

  it("isolates a throwing subscriber from siblings", () => {
    const bus = new DiagramEventBus();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const after = vi.fn();
    bus.on("node:added", () => {
      throw new Error("boom");
    });
    bus.on("node:added", after);
    expect(() => bus.emit("node:added", { nodeId: asNodeId("n1") })).not.toThrow();
    expect(after).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it("emitting an event with no subscribers is a no-op", () => {
    const bus = new DiagramEventBus();
    expect(() => bus.emit("node:styled", { nodeId: asNodeId("n1") })).not.toThrow();
  });

  it("types the contextmenu:requested handler payload without casts (task 1.2)", () => {
    const bus = new DiagramEventBus();
    const received: ContextMenuRequestedPayload[] = [];
    // No cast on `payload`: the handler param is inferred as
    // ContextMenuRequestedPayload from the typed event map.
    bus.on("contextmenu:requested", (payload) => {
      expect(payload.kind).toBe("node");
      if (payload.kind !== "node") return;
      const nodeId: NodeId = payload.nodeId;
      const clientX: number = payload.clientX;
      const clientY: number = payload.clientY;
      received.push({ kind: "node", nodeId, clientX, clientY });
    });
    bus.emit("contextmenu:requested", {
      kind: "node",
      nodeId: asNodeId("n1"),
      clientX: 412,
      clientY: 288,
    });
    expect(received).toEqual([
      { kind: "node", nodeId: asNodeId("n1"), clientX: 412, clientY: 288 },
    ]);
  });

  it("supports (un)subscribing during dispatch without affecting the current emit", () => {
    const bus = new DiagramEventBus();
    const late = vi.fn();
    bus.on("node:added", () => {
      bus.on("node:added", late);
    });
    bus.emit("node:added", { nodeId: asNodeId("n1") });
    expect(late).not.toHaveBeenCalled();
    bus.emit("node:added", { nodeId: asNodeId("n2") });
    expect(late).toHaveBeenCalledTimes(1);
  });
});
