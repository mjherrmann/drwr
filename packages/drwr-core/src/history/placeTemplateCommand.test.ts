/**
 * PlaceTemplateCommand apply / revert / layout / selection.
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine } from "../engine";
import {
  TEMPLATE_DEFINITION_VERSION,
  asTemplateId,
  type TemplateDefinition,
} from "../persistence/templates";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import { buildTemplateSnapshot } from "../templates/buildTemplateSnapshot";
import { isUngroupableSelection } from "../selection/selectionUtils";
import {
  createPlaceTemplateCommand,
  createUngroupSelectionCommand,
} from "./index";
import { asGroupId, asNodeId } from "../types";

const NODE_TYPE = "platform.testRect";

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine({ document: createEmptyDocument() });
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  return engine;
}

function addNode(engine: DiagramEngine, id: string, x: number, y = 0): void {
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId(id),
      type: NODE_TYPE,
      bounds: { x, y, width: 20, height: 20 },
    }),
  );
}

function definitionFromSelection(engine: DiagramEngine): TemplateDefinition {
  let counter = 0;
  const snapshot = buildTemplateSnapshot(
    engine.pluginHost.nodeRegistry,
    engine.documentStore.getDocument(),
    engine.getSelection(),
    { allocateLocalId: () => `s${++counter}` },
  );
  if (snapshot === null) {
    throw new Error("expected snapshot");
  }
  return {
    version: TEMPLATE_DEFINITION_VERSION,
    id: asTemplateId("tmpl_place"),
    name: "Template 1",
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    snapshot,
  };
}

describe("PlaceTemplateCommand", () => {
  it("places centered on anchor and selects the template instance unit", () => {
    const source = makeEngine();
    addNode(source, "n1", 0, 0);
    addNode(source, "n2", 40, 0);
    source.setSelection({
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [],
      groupIds: [],
    });
    const definition = definitionFromSelection(source);

    const target = makeEngine();
    const previous = target.getSelection();
    const command = createPlaceTemplateCommand({
      nodeRegistry: target.pluginHost.nodeRegistry,
      store: target.documentStore,
      definition,
      anchor: { x: 100, y: 100 },
      previousSelection: previous,
    });
    expect(command).not.toBeNull();
    target.execute(command!);

    const nodes = target.documentStore.getDocument().nodes;
    expect(nodes).toHaveLength(2);
    const minX = Math.min(...nodes.map((n) => n.bounds.x));
    const maxX = Math.max(...nodes.map((n) => n.bounds.x + n.bounds.width));
    const minY = Math.min(...nodes.map((n) => n.bounds.y));
    const maxY = Math.max(...nodes.map((n) => n.bounds.y + n.bounds.height));
    expect((minX + maxX) / 2).toBeCloseTo(100, 5);
    expect((minY + maxY) / 2).toBeCloseTo(100, 5);

    const dx = nodes[0]!.bounds.x - nodes[1]!.bounds.x;
    expect(Math.abs(Math.abs(dx) - 40)).toBeLessThan(1e-6);
    expect(nodes[0]!.style).toEqual(definition.snapshot.nodes[0]!.node.style);

    const instanceId = target.getSelection().groupIds[0]!;
    expect(target.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [instanceId],
    });
    expect(target.documentStore.getGroup(instanceId)?.templateInstance).toBe(true);
    expect(isUngroupableSelection(target.getSelection(), target.documentStore.getDocument())).toBe(
      false,
    );
  });

  it("one undo removes all inserted members and the instance group", () => {
    const source = makeEngine();
    addNode(source, "n1", 0);
    addNode(source, "n2", 40);
    source.documentStore.addGroup({
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    source.setSelection({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g-inner")],
    });
    const definition = definitionFromSelection(source);

    const target = makeEngine();
    const command = createPlaceTemplateCommand({
      nodeRegistry: target.pluginHost.nodeRegistry,
      store: target.documentStore,
      definition,
      anchor: { x: 50, y: 50 },
      previousSelection: target.getSelection(),
    });
    target.execute(command!);
    expect(target.documentStore.getDocument().nodes).toHaveLength(2);
    expect(target.documentStore.getDocument().groups ?? []).toHaveLength(2);

    target.undo();
    expect(target.documentStore.getDocument().nodes).toHaveLength(0);
    expect(target.documentStore.getDocument().groups).toBeUndefined();
    expect(target.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [],
    });
  });

  it("ungroup is a no-op for the placed template instance", () => {
    const source = makeEngine();
    addNode(source, "n1", 0);
    addNode(source, "n2", 40);
    source.setSelection({
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [],
      groupIds: [],
    });
    const definition = definitionFromSelection(source);

    const target = makeEngine();
    target.execute(
      createPlaceTemplateCommand({
        nodeRegistry: target.pluginHost.nodeRegistry,
        store: target.documentStore,
        definition,
        anchor: { x: 0, y: 0 },
        previousSelection: target.getSelection(),
      })!,
    );
    const before = structuredClone(target.documentStore.getDocument());
    target.execute(
      createUngroupSelectionCommand(target.documentStore, target.getSelection()),
    );
    expect(target.documentStore.getDocument()).toEqual(before);
  });
});
