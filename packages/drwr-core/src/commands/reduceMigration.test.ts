/**
 * Wave 3 reduce-path regression: Property 5 (reduce purity) and Property 6
 * (undo via inverse batch through the engine).
 */

import { describe, expect, it } from "vitest";

import { MoveNodeCommand } from "./nodeCommands";
import { UpdateNodeStyleCommand } from "./styleCommands";
import { AddConnectorCommand } from "./connectorCommands";
import { DiagramEngine } from "../engine/DiagramEngine";
import { freeEndpoint } from "../geometry/endpoints";
import { isReduceCommand } from "../history";
import {
  createEmptyDocument,
  createNodeRecord,
  DEFAULT_SHAPE_STYLE,
  DocumentStore,
} from "../store";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type ConnectorStyle,
  type DiagramDocument,
} from "../types";

const CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

function freezeDoc(doc: DiagramDocument): DiagramDocument {
  return structuredClone(doc);
}

describe("Wave 3 reduce migration", () => {
  it("Property 5: reduce does not mutate the document snapshot", () => {
    const store = new DocumentStore(createEmptyDocument());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "rect",
      bounds: { x: 0, y: 0, width: 40, height: 40 },
    });
    store.addNode(node);

    const before = freezeDoc(store.getDocument());
    const cmd = new MoveNodeCommand(
      node.id,
      node.bounds,
      { ...node.bounds, x: 10, y: 20 },
    );
    expect(isReduceCommand(cmd)).toBe(true);
    const batch = cmd.reduce!(before);
    expect(batch.patches).toHaveLength(1);
    expect(store.getDocument()).toEqual(before);
    expect(before.nodes[0]?.bounds).toEqual(node.bounds);
  });

  it("Property 5: style reduce leaves store untouched", () => {
    const store = new DocumentStore(createEmptyDocument());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "rect",
      bounds: { x: 0, y: 0, width: 40, height: 40 },
      style: { ...DEFAULT_SHAPE_STYLE, fill: "#fff" },
    });
    store.addNode(node);
    const snapshot = freezeDoc(store.getDocument());
    const cmd = new UpdateNodeStyleCommand(node.id, { fill: "#f00" }, node.style);
    cmd.reduce!(snapshot);
    expect(store.getDocument()).toEqual(snapshot);
  });

  it("Property 6: undo/redo via inverse batch (move)", () => {
    const engine = new DiagramEngine();
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "rect",
      bounds: { x: 0, y: 0, width: 40, height: 40 },
    });
    engine.documentStore.addNode(node);

    const original = node.bounds;
    const moved = { ...original, x: 50, y: 60 };
    engine.execute(new MoveNodeCommand(node.id, original, moved));
    expect(engine.documentStore.getDocument().nodes[0]?.bounds).toEqual(moved);

    engine.undo();
    expect(engine.documentStore.getDocument().nodes[0]?.bounds).toEqual(original);

    engine.redo();
    expect(engine.documentStore.getDocument().nodes[0]?.bounds).toEqual(moved);
  });

  it("Property 6: undo via inverse batch (add connector)", () => {
    const engine = new DiagramEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rect",
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "rect",
        bounds: { x: 100, y: 0, width: 20, height: 20 },
      }),
    );
    const connector: ConnectorRecord = {
      id: asConnectorId("c1"),
      type: "default",
      source: freeEndpoint({ x: 0, y: 10 }),
      target: freeEndpoint({ x: 100, y: 10 }),
      routing: "orthogonal",
      waypoints: [],
      style: CONNECTOR_STYLE,
      zIndex: 0,
    };
    engine.execute(new AddConnectorCommand(connector));
    expect(engine.documentStore.getDocument().connectors).toHaveLength(1);

    engine.undo();
    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    engine.redo();
    expect(engine.documentStore.getDocument().connectors).toHaveLength(1);
    expect(engine.documentStore.getDocument().connectors[0]?.id).toBe(connector.id);
  });
});
