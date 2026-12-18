import { describe, expect, it } from "vitest";

import { DocumentStore, createNodeRecord } from "../store";
import { createEmptyDocument } from "../store/factories";
import {
  asConnectorId,
  asNodeId,
  effectiveConnectorCrossing,
  effectiveDiagramDefaults,
  effectiveDocumentCustomColors,
  type ConnectorRecord,
  type ConnectorStyle,
} from "../types";
import {
  UpdateDocumentDefaultsCommand,
  createUpdateDocumentCustomColorsCommand,
  createUpdateDocumentDefaultsCommand,
} from "./documentCommands";

const CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

function sampleConnector(id: string): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "default",
    source: { kind: "port" as const, nodeId: asNodeId("n1") },
    target: { kind: "port" as const, nodeId: asNodeId("n2") },
    routing: "straight",
    waypoints: [{ x: 10, y: 20 }],
    zIndex: 0,
    style: CONNECTOR_STYLE,
    arrowEnd: "triangle",
    label: { text: "edge", fontSize: 11 },
  };
}
describe("UpdateDocumentDefaultsCommand", () => {
  it("apply and revert update document defaults", () => {
    const store = new DocumentStore(createEmptyDocument());
    const cmd = createUpdateDocumentDefaultsCommand(store, { labelFontSize: 16 });
    cmd.apply(store);
    expect(effectiveDiagramDefaults(store.getDocument()).labelFontSize).toBe(16);
    cmd.revert(store);
    expect(effectiveDiagramDefaults(store.getDocument()).labelFontSize).toBe(12);
  });

  it("apply and revert update document label colour default", () => {
    const store = new DocumentStore(createEmptyDocument());
    const cmd = createUpdateDocumentDefaultsCommand(store, { labelColor: "#ff0000" });
    cmd.apply(store);
    expect(effectiveDiagramDefaults(store.getDocument()).labelColor).toBe("#ff0000");
    cmd.revert(store);
    expect(effectiveDiagramDefaults(store.getDocument()).labelColor).toBe("#111827");
  });

  it("apply and revert update document fill and stroke defaults", () => {
    const store = new DocumentStore(createEmptyDocument());
    const cmd = createUpdateDocumentDefaultsCommand(store, {
      fill: "#ffcc00",
      stroke: "#0033aa",
    });
    cmd.apply(store);
    const after = effectiveDiagramDefaults(store.getDocument());
    expect(after.fill).toBe("#ffcc00");
    expect(after.stroke).toBe("#0033aa");
    cmd.revert(store);
    const reverted = effectiveDiagramDefaults(store.getDocument());
    expect(reverted.fill).toBe("#e4e4e7");
    expect(reverted.stroke).toBe("#171717");
  });

  it("does not mutate stroke width or label font size on existing nodes", () => {
    const store = new DocumentStore({
      ...createEmptyDocument(),
      defaults: { fill: "#e4e4e7", stroke: "#171717", strokeWidth: 2, labelFontSize: 12,
        labelFontFamily: "sans-serif", labelFontWeight: 400, labelColor: "#111827" },
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "square",
          bounds: { x: 0, y: 0, width: 80, height: 80 },
          style: {
            fill: "#fff",
            stroke: "#000",
            strokeWidth: 2,
            strokeDasharray: "solid",
            fillOpacity: 1,
            strokeOpacity: 1,
          },
          label: { text: "hello", fontSize: 12 },
        }),
      ],
    });
    const cmd = createUpdateDocumentDefaultsCommand(store, { strokeWidth: 5, labelFontSize: 20 });
    cmd.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.style.strokeWidth).toBe(2);
    expect(node.label.fontSize).toBe(12);
  });

  it("is a no-op when values are unchanged", () => {
    const store = new DocumentStore(createEmptyDocument());
    const current = effectiveDiagramDefaults(store.getDocument());
    const cmd = new UpdateDocumentDefaultsCommand(current, { ...current });
    expect(cmd.isNoOp()).toBe(true);
  });

  it("Property 4: patching connectorCrossing alone does not mutate connectors", () => {
    const connectors = [sampleConnector("c1"), sampleConnector("c2")];
    const store = new DocumentStore({
      ...createEmptyDocument(),
      connectors,
    });
    const before = structuredClone(store.getDocument().connectors);
    const cmd = createUpdateDocumentDefaultsCommand(store, {
      connectorCrossing: "jump",
    });
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(store);
    expect(effectiveConnectorCrossing(store.getDocument())).toBe("jump");
    expect(store.getDocument().connectors).toEqual(before);
  });
});

describe("UpdateDocumentCustomColorsCommand", () => {
  it("apply and revert update document custom colours", () => {
    const store = new DocumentStore(createEmptyDocument());
    const cmd = createUpdateDocumentCustomColorsCommand(store, ["#ff0000", "#00ff00"]);
    cmd.apply(store);
    expect(effectiveDocumentCustomColors(store.getDocument())).toEqual(["#ff0000", "#00ff00"]);
    cmd.revert(store);
    expect(effectiveDocumentCustomColors(store.getDocument())).toEqual([]);
  });

  it("is a no-op when colours are unchanged", () => {
    const store = new DocumentStore({
      ...createEmptyDocument(),
      customColors: ["#abcdef"],
    });
    const cmd = createUpdateDocumentCustomColorsCommand(store, ["#ABCDEF"]);
    expect(cmd.isNoOp()).toBe(true);
  });
});
