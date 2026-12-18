// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  asGroupId,
  asNodeId,
  createAddConnectorCommand,
  createNodeRecord,
  DeleteSelectionCommand,
  RemoveConnectorCommand,
  RemoveNodeCommand,
} from "@drwr/core";
import { DEFAULT_CONNECTOR_ROUTING, DEFAULT_CONNECTOR_STYLE } from "@drwr/plugin-connectors";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { useDiagramDeleteShortcut } from "./useDiagramDeleteShortcut";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
}

function Harness({ engine }: { readonly engine: DiagramEngine }) {
  useDiagramDeleteShortcut(engine);
  return <input data-testid="text-field" type="text" />;
}

function engineWithNode(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    }),
  );
  return engine;
}

describe("useDiagramDeleteShortcut", () => {
  beforeEach(() => setPlatform("Win32"));

  it("Delete removes the single selected node", () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(RemoveNodeCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("Backspace removes the single selected node", () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Backspace" });

    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("Delete removes the single selected connector", () => {
    const engine = engineWithNode();
    const targetId = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({
        id: targetId,
        type: "square",
        bounds: { x: 200, y: 0, width: 80, height: 80 },
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.execute(
      createAddConnectorCommand({
        id: connectorId,
        type: "default",
        source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" },
        target: { kind: "port" as const, nodeId: targetId, portId: "west" },
        routing: DEFAULT_CONNECTOR_ROUTING,
        waypoints: [],
        zIndex: 0,
        style: DEFAULT_CONNECTOR_STYLE,
      }),
    );
    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(RemoveConnectorCommand);
    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);
  });

  it("does not remove when selection is empty", () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
  });

  it("does not remove when focus is in a text input", () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const { getByTestId } = render(<Harness engine={engine} />);

    const input = getByTestId("text-field");
    input.focus();
    fireEvent.keyDown(input, { key: "Delete" });

    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
  });

  it("Delete removes three selected nodes in one compound command", () => {
    const engine = engineWithNode();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "square",
        bounds: { x: 100, y: 0, width: 80, height: 80 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n3"),
        type: "square",
        bounds: { x: 200, y: 0, width: 80, height: 80 },
      }),
    );
    engine.setSelection({
      nodeIds: [asNodeId("n1"), asNodeId("n2"), asNodeId("n3")],
      connectorIds: [], groupIds: []
    });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(DeleteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
    expect(engine.commandHistory.pastCount).toBe(1);

    engine.undo();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(3);
  });

  it("Delete removes mixed node and connector selection in one undo step", () => {
    const engine = engineWithNode();
    const targetId = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({
        id: targetId,
        type: "square",
        bounds: { x: 200, y: 0, width: 80, height: 80 },
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.execute(
      createAddConnectorCommand({
        id: connectorId,
        type: "default",
        source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" },
        target: { kind: "port" as const, nodeId: targetId, portId: "west" },
        routing: DEFAULT_CONNECTOR_ROUTING,
        waypoints: [],
        zIndex: 0,
        style: DEFAULT_CONNECTOR_STYLE,
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [connectorId], groupIds: [] });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(DeleteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
  });

  it("Delete removes a selected group or template unit in one compound command", () => {
    const engine = engineWithNode();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "square",
        bounds: { x: 100, y: 0, width: 80, height: 80 },
      }),
    );
    const groupId = asGroupId("g1");
    engine.documentStore.addGroup({
      id: groupId,
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      templateInstance: true,
    });
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [groupId] });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(DeleteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
    expect(engine.documentStore.getDocument().groups ?? []).toHaveLength(0);
    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });

    engine.undo();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);
    expect(engine.documentStore.getGroup(groupId)?.templateInstance).toBe(true);
  });
});

describe("Property 1 (delete): Registry-handler parity for delete", () => {
  beforeEach(() => setPlatform("Win32"));

  it("remove executes iff delete chord matches and selection guards pass", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("Delete", "Backspace"),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (key, nodeSelected, connectorSelected, textInput) => {
          const engine = engineWithNode();
          const nodeId = asNodeId("n1");
          const connectorId = engine.documentStore.createConnectorId();
          if (connectorSelected) {
            const targetId = asNodeId("n2");
            engine.documentStore.addNode(
              createNodeRecord({
                id: targetId,
                type: "square",
                bounds: { x: 200, y: 0, width: 80, height: 80 },
              }),
            );
            engine.execute(
              createAddConnectorCommand({
                id: connectorId,
                type: "default",
                source: { kind: "port" as const, nodeId, portId: "east" },
                target: { kind: "port" as const, nodeId: targetId, portId: "west" },
                routing: DEFAULT_CONNECTOR_ROUTING,
                waypoints: [],
                zIndex: 0,
                style: DEFAULT_CONNECTOR_STYLE,
              }),
            );
          }
          engine.setSelection({
            nodeIds: nodeSelected ? [nodeId] : [],
            connectorIds: connectorSelected ? [connectorId] : [], groupIds: []
          });

          const execute = vi.spyOn(engine, "execute");
          const { getByTestId } = render(<Harness engine={engine} />);

          const shouldRemoveNode = nodeSelected && !connectorSelected && !textInput;
          const shouldRemoveConnector = connectorSelected && !nodeSelected && !textInput;
          const shouldRemoveMulti =
            nodeSelected && connectorSelected && !textInput;

          if (textInput) {
            getByTestId("text-field").focus();
            fireEvent.keyDown(getByTestId("text-field"), { key });
          } else {
            fireEvent.keyDown(window, { key });
          }

          if (shouldRemoveNode) {
            expect(execute).toHaveBeenCalledTimes(1);
            expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
          } else if (shouldRemoveConnector) {
            expect(execute).toHaveBeenCalledTimes(1);
          } else if (shouldRemoveMulti) {
            expect(execute).toHaveBeenCalledTimes(1);
            expect(execute.mock.calls[0]![0]).toBeInstanceOf(DeleteSelectionCommand);
            expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
          } else {
            expect(execute).not.toHaveBeenCalled();
            expect(engine.documentStore.getDocument().nodes).toHaveLength(
              connectorSelected ? 2 : 1,
            );
          }

          cleanup();
        },
      ),
      { numRuns: 32 },
    );
  });
});
