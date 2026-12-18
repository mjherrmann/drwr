import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  asDocumentId,
  asNodeId,
  createBatchUpdateNodeStyleCommand,
  createEmptyDocument,
  createNodeRecord,
} from "@drwr/core";

import { executeSelectionToolCommit } from "./selectionToolTracking";
import * as track from "./trackEvent";

function makeEngine(): DiagramEngine {
  return new DiagramEngine({
    document: createEmptyDocument({ id: asDocumentId("doc"), name: "T" }),
    enableAutosave: false,
  });
}

describe("executeSelectionToolCommit", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("skips track for no-op commands", () => {
    const engine = makeEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rect",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    const fill = engine.documentStore.getDocument().nodes[0]!.style.fill;
    const noop = createBatchUpdateNodeStyleCommand(engine.documentStore, [
      { nodeId: asNodeId("n1"), patch: { fill } },
    ]);
    expect(noop.isNoOp()).toBe(true);
    const trackSpy = vi.spyOn(track, "trackEvent");
    const executeSpy = vi.spyOn(engine, "execute");
    executeSelectionToolCommit(
      engine,
      { toolId: "style-fill", category: "style" },
      { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      noop,
    );
    expect(executeSpy).not.toHaveBeenCalled();
    expect(trackSpy).not.toHaveBeenCalled();
  });

  it("executes and tracks selection counts", () => {
    const engine = makeEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rect",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    const trackSpy = vi.spyOn(track, "trackEvent");
    const cmd = createBatchUpdateNodeStyleCommand(engine.documentStore, [
      { nodeId: asNodeId("n1"), patch: { fill: "#ff0000" } },
    ]);
    executeSelectionToolCommit(
      engine,
      { toolId: "style-fill", category: "style" },
      { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      cmd,
    );
    expect(trackSpy).toHaveBeenCalledWith("selection_tool_used", {
      tool_id: "style-fill",
      tool_category: "style",
      selected_node_count: 1,
      selected_connector_count: 0,
    });
  });
});
