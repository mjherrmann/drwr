import { describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "../engine/DiagramEngine";
import { asNodeId } from "../types";
import { createEmptyDocument, createNodeRecord, DocumentStore } from "../store";
import { DiagramEventBus } from "./DiagramEventBus";
import type { DocumentEventSink, EventOrigin } from "./DocumentEventSink";
import { DocumentEventRouter } from "./DocumentEventRouter";

function makeSink(
  id: string,
  onEvent: DocumentEventSink["onEvent"],
  events: DocumentEventSink["events"] = ["node:added"],
): DocumentEventSink {
  return { id, events, onEvent };
}

describe("DocumentEventRouter (Property 8: Multi-sink delivery)", () => {
  it("delivers the same event to two registered sinks", () => {
    const bus = new DiagramEventBus();
    const store = new DocumentStore(createEmptyDocument());
    const router = new DocumentEventRouter({ eventBus: bus, documentStore: store });
    const a = vi.fn();
    const b = vi.fn();
    router.register(makeSink("a", a));
    router.register(makeSink("b", b));

    bus.emit("node:added", { nodeId: asNodeId("n1") });

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(a.mock.calls[0]![2].origin).toBe("local");
    expect(a.mock.calls[0]![2].documentStore).toBe(store);
  });

  it("unregister stops delivery; dispose cleans up remaining sinks", () => {
    const bus = new DiagramEventBus();
    const store = new DocumentStore(createEmptyDocument());
    const router = new DocumentEventRouter({ eventBus: bus, documentStore: store });
    const a = vi.fn();
    const b = vi.fn();
    router.register(makeSink("a", a));
    router.register(makeSink("b", b));

    router.unregister("a");
    bus.emit("node:added", { nodeId: asNodeId("n1") });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);

    router.dispose();
    b.mockClear();
    bus.emit("node:added", { nodeId: asNodeId("n2") });
    expect(b).not.toHaveBeenCalled();
  });

  it("passes origin remote vs local via withOrigin", () => {
    const bus = new DiagramEventBus();
    const store = new DocumentStore(createEmptyDocument());
    const router = new DocumentEventRouter({ eventBus: bus, documentStore: store });
    const origins: EventOrigin[] = [];
    router.register(
      makeSink("origin-sink", (_type, _payload, ctx) => {
        origins.push(ctx.origin);
      }),
    );

    bus.emit("node:added", { nodeId: asNodeId("n1") });
    router.withOrigin("remote", () => {
      bus.emit("node:added", { nodeId: asNodeId("n2") });
    });
    bus.emit("node:added", { nodeId: asNodeId("n3") });

    expect(origins).toEqual(["local", "remote", "local"]);
  });
});

describe("DiagramEngine event sink wiring", () => {
  it("registerEventSink / withOrigin route through the engine router", () => {
    const engine = new DiagramEngine();
    const origins: EventOrigin[] = [];
    const dispose = engine.registerEventSink(
      makeSink("engine-sink", (_type, _payload, ctx) => {
        origins.push(ctx.origin);
      }),
    );

    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rect",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    );
    expect(origins).toEqual(["local"]);

    origins.length = 0;
    engine.withOrigin("remote", () => {
      engine.documentStore.addNode(
        createNodeRecord({
          id: asNodeId("n2"),
          type: "rect",
          bounds: { x: 1, y: 1, width: 10, height: 10 },
        }),
      );
    });
    expect(origins).toEqual(["remote"]);

    dispose();
    origins.length = 0;
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n3"),
        type: "rect",
        bounds: { x: 2, y: 2, width: 10, height: 10 },
      }),
    );
    expect(origins).toEqual([]);
  });
});
