import { describe, expect, it } from "vitest";

import {
  DiagramEngine,
  asConnectorId,
  asNodeId,
  createBringConnectorToFrontCommand,
  createUpdateDocumentDefaultsCommand,
  prepareConnectorCrossingStrokes,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { connectorRecord, squareNode } from "../testUtils";

function seedCrossingDoc(engine: DiagramEngine): {
  readonly firstId: ReturnType<typeof asConnectorId>;
  readonly secondId: ReturnType<typeof asConnectorId>;
} {
  engine.documentStore.addNode(squareNode("left", { x: 0, y: 100, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("right", { x: 200, y: 100, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("top", { x: 100, y: 0, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("bottom", { x: 100, y: 200, width: 80, height: 80 }));
  engine.documentStore.addConnector(
    connectorRecord(
      { nodeId: asNodeId("left"), portId: "east" },
      { nodeId: asNodeId("right"), portId: "west" },
      "straight",
      [],
      "first",
    ),
  );
  engine.documentStore.addConnector(
    connectorRecord(
      { nodeId: asNodeId("top"), portId: "south" },
      { nodeId: asNodeId("bottom"), portId: "north" },
      "straight",
      [],
      "second",
    ),
  );
  engine.execute(
    createUpdateDocumentDefaultsCommand(engine.documentStore, {
      connectorCrossing: "jump",
    }),
  );
  return { firstId: asConnectorId("first"), secondId: asConnectorId("second") };
}

describe("crossing z-order updates", () => {
  it("bring-to-front moves the jump onto the front connector", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    const { firstId, secondId } = seedCrossingDoc(engine);
    const { nodeRegistry, connectorRegistry } = engine.pluginHost;

    const before = prepareConnectorCrossingStrokes({
      document: engine.documentStore.getDocument(),
      nodeRegistry,
      connectorRegistry,
    });
    // Same zIndex (0); later document index is the overpass.
    expect(before?.has(secondId)).toBe(true);
    expect(before?.has(firstId)).toBe(false);

    const cmd = createBringConnectorToFrontCommand(engine.documentStore, firstId);
    expect(cmd).not.toBeNull();
    engine.execute(cmd!);

    const after = prepareConnectorCrossingStrokes({
      document: engine.documentStore.getDocument(),
      nodeRegistry,
      connectorRegistry,
    });
    expect(after?.has(firstId)).toBe(true);
    expect(after?.has(secondId)).toBe(false);

    const firstZ = engine.documentStore.getDocument().connectors.find((c) => c.id === firstId)!.zIndex;
    const secondZ = engine.documentStore
      .getDocument()
      .connectors.find((c) => c.id === secondId)!.zIndex;
    expect(firstZ).toBeGreaterThan(secondZ);
  });

  it("emits connector:zChanged when bring-to-front densifies ranks", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    const { firstId } = seedCrossingDoc(engine);

    const seen: string[] = [];
    engine.eventBus.on("connector:zChanged", (payload) => {
      seen.push(String(payload.connectorId));
    });

    const cmd = createBringConnectorToFrontCommand(engine.documentStore, firstId);
    expect(cmd).not.toBeNull();
    engine.execute(cmd!);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).toContain("first");
  });
});
