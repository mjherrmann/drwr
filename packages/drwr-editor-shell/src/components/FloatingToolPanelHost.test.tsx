// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BatchUpdateConnectorEndpointsCommand,
  DiagramEngine,
  MoveNodesCommand,
  asNodeId,
  createNodeRecord,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import {
  connectorsPlugin,
  DEFAULT_CONNECTOR_TYPE_ID,
} from "@drwr/plugin-connectors";
import { selectionAlignPlugin } from "@drwr/plugin-selection-align";
import { EngineProvider } from "@drwr/react";

import { FloatingToolPanelHost } from "./FloatingToolPanelHost";
import { EditorLayout } from "../EditorLayout";
import { OpenDocumentSetProvider } from "../bootstrap/OpenDocumentSetProvider";
import { ToastProvider } from "../toast/ToastProvider";

afterEach(() => {
  cleanup();
  document.querySelector('[data-testid="diagram-host"]')?.remove();
});

function mountDiagramHost(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('[data-testid="diagram-host"]');
  if (existing !== null) return existing;

  const host = document.createElement("div");
  host.className = "diagram-host-inner";
  host.setAttribute("data-testid", "diagram-host");
  host.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(host);
  return host;
}

function renderHost(engine: DiagramEngine) {
  mountDiagramHost();
  return render(
    <EngineProvider engine={engine}>
      <FloatingToolPanelHost />
    </EngineProvider>,
  );
}

function seedSquare(
  engine: DiagramEngine,
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
  fill?: string,
) {
  const nodeId = asNodeId(id);
  const node = createNodeRecord({
    id: nodeId,
    type: "square",
    bounds,
  });
  engine.documentStore.addNode(
    fill === undefined ? node : { ...node, style: { ...node.style, fill } },
  );
  return nodeId;
}

function addConnector(
  engine: DiagramEngine,
  sourceId: ReturnType<typeof asNodeId>,
  targetId: ReturnType<typeof asNodeId>,
  ports?: { sourcePortId?: string; targetPortId?: string },
) {
  const connectorId = engine.documentStore.createConnectorId();
  engine.documentStore.addConnector({
    id: connectorId,
    type: DEFAULT_CONNECTOR_TYPE_ID,
    source:
      ports?.sourcePortId !== undefined
        ? { kind: "port", nodeId: sourceId, portId: ports.sourcePortId }
        : { kind: "port", nodeId: sourceId },
    target:
      ports?.targetPortId !== undefined
        ? { kind: "port", nodeId: targetId, portId: ports.targetPortId }
        : { kind: "port", nodeId: targetId },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
    label: { text: "" },
  });
  return connectorId;
}

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  engine.registerPlugin(selectionAlignPlugin);
  return engine;
}

describe("FloatingToolPanelHost visibility (Property 8)", () => {
  it("is absent when selection is empty", () => {
    const engine = makeEngine();
    seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    renderHost(engine);

    expect(screen.queryByTestId("alignment-panel")).not.toBeInTheDocument();
  });

  it("is absent for a single-node selection", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1], connectorIds: [], groupIds: [] });

    renderHost(engine);

    expect(screen.queryByTestId("alignment-panel")).not.toBeInTheDocument();
  });

  it("is absent for connector-only selection without a side group", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const connectorId = addConnector(engine, n1, n2);
    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });

    renderHost(engine);

    expect(screen.queryByTestId("alignment-panel")).not.toBeInTheDocument();
  });

  it("is present for connector-only selection with a side group", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const c1 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.2",
      targetPortId: "p:s:0.5",
    });
    const c2 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.8",
      targetPortId: "p:s:0.3",
    });
    engine.setSelection({ nodeIds: [], connectorIds: [c1, c2], groupIds: [] });

    renderHost(engine);

    expect(screen.getByTestId("alignment-panel")).toBeInTheDocument();
    expect(screen.getByTestId("align-left")).toBeDisabled();
    expect(screen.getByTestId("distribute-horizontal")).toBeDisabled();
    expect(screen.getByTestId("distribute-connectors")).toBeEnabled();
    expect(screen.queryByRole("group", { name: "Side inset" })).not.toBeInTheDocument();
  });

  it("is present when two or more nodes are selected (align in Applicable_Categories)", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderHost(engine);

    expect(screen.getByTestId("alignment-panel")).toBeInTheDocument();
    expect(screen.getByTestId("align-left")).toBeInTheDocument();
  });

  it("still shows when connectors co-selected omit align category", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    const connectorId = addConnector(engine, n1, n2);
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [connectorId], groupIds: [] });

    renderHost(engine);

    expect(screen.getByTestId("alignment-panel")).toBeInTheDocument();
  });
});

describe("FloatingToolPanelHost distribute gate", () => {
  it("disables distribute controls at two nodes and enables at three", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const n3 = seedSquare(engine, "n3", { x: 220, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderHost(engine);

    expect(screen.getByTestId("distribute-horizontal")).toBeDisabled();
    expect(screen.getByTestId("distribute-vertical")).toBeDisabled();

    act(() => {
      engine.setSelection({ nodeIds: [n1, n2, n3], connectorIds: [], groupIds: [] });
    });

    expect(screen.getByTestId("distribute-horizontal")).toBeEnabled();
    expect(screen.getByTestId("distribute-vertical")).toBeEnabled();
  });

  it("issues one batch endpoint command when distributing connectors", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const c1 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.15",
      targetPortId: "p:s:0.5",
    });
    const c2 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.85",
      targetPortId: "p:s:0.4",
    });
    engine.setSelection({ nodeIds: [], connectorIds: [c1, c2], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    fireEvent.click(screen.getByTestId("distribute-connectors"));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(BatchUpdateConnectorEndpointsCommand);
  });

  it("tightens spacing from widest on repeated distribute clicks", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const c1 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.2",
      targetPortId: "p:s:0.5",
    });
    const c2 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.8",
      targetPortId: "p:s:0.4",
    });
    engine.setSelection({ nodeIds: [], connectorIds: [c1, c2], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    const button = screen.getByTestId("distribute-connectors");
    expect(button).toHaveAttribute("data-level", "-4");

    fireEvent.click(button);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("data-level", "-3");

    fireEvent.click(button);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(button).toHaveAttribute("data-level", "-2");
  });

  it("adjusts connector level on wheel over distribute without needing a second control", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const c1 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.2",
      targetPortId: "p:s:0.5",
    });
    const c2 = addConnector(engine, n1, n2, {
      sourcePortId: "p:n:0.8",
      targetPortId: "p:s:0.4",
    });
    engine.setSelection({ nodeIds: [], connectorIds: [c1, c2], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    const button = screen.getByTestId("distribute-connectors");
    expect(button).toHaveAttribute("data-consume-wheel");

    const event = new WheelEvent("wheel", {
      deltaY: -1,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      button.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("data-level", "-3");
  });
});

describe("FloatingToolPanelHost commit (Property 8)", () => {
  it("executes one moveNodes command of eligible nodes when align changes positions", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    fireEvent.click(screen.getByTestId("align-left"));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(MoveNodesCommand);
    expect(engine.canUndo()).toBe(true);

    const beforeUndo = engine.documentStore.getDocument().nodes.map((n) => ({
      id: n.id,
      x: n.bounds.x,
    }));
    engine.undo();
    const afterUndo = engine.documentStore.getDocument().nodes.map((n) => ({
      id: n.id,
      x: n.bounds.x,
    }));
    expect(afterUndo).toEqual([
      { id: n1, x: 0 },
      { id: n2, x: 100 },
    ]);
    expect(beforeUndo).not.toEqual(afterUndo);
  });

  it("does not execute or push history when align is a no-op", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 0, y: 80, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    fireEvent.click(screen.getByTestId("align-left"));

    expect(execute).not.toHaveBeenCalled();
    expect(engine.canUndo()).toBe(false);
  });

  it("keeps selection and still aligns when the host has a native pointerdown listener", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    const host = mountDiagramHost();
    const clearOnBubble = (): void => {
      engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    };
    host.addEventListener("pointerdown", clearOnBubble);

    const execute = vi.spyOn(engine, "execute");
    render(
      <EngineProvider engine={engine}>
        <FloatingToolPanelHost />
      </EngineProvider>,
    );

    const button = screen.getByTestId("align-left");
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.click(button);

    expect(engine.getSelection().nodeIds).toEqual([n1, n2]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(MoveNodesCommand);

    host.removeEventListener("pointerdown", clearOnBubble);
  });
});

describe("Property 6: Selection_As_Unit does not clone style scalars", () => {
  it("align commit does not Batch_Apply style Agreed_Value across selection", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 }, "#ff0000");
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 }, "#00ff00");
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderHost(engine);

    fireEvent.click(screen.getByTestId("align-left"));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(MoveNodesCommand);
    const kinds = execute.mock.calls.map((c) => (c[0] as { kind?: string }).kind);
    expect(kinds).not.toContain("styleNodes");

    const nodes = engine.documentStore.getDocument().nodes;
    expect(nodes.find((n) => n.id === n1)!.style.fill).toBe("#ff0000");
    expect(nodes.find((n) => n.id === n2)!.style.fill).toBe("#00ff00");
  });
});

describe("FloatingToolPanelHost in EditorLayout", () => {
  it("mounts align floating panel for multi-node selection via EditorLayout", () => {
    function mockCanvasContext(): void {
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
        setTransform: vi.fn(),
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        stroke: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        strokeStyle: "",
        fillStyle: "",
        lineWidth: 1,
      })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    }
    mockCanvasContext();

    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });
    mountDiagramHost();

    render(
      <ToastProvider>
        <EngineProvider engine={engine}>
          <OpenDocumentSetProvider initialIds={[engine.documentStore.getDocument().id]}>
            <EditorLayout />
          </OpenDocumentSetProvider>
        </EngineProvider>
      </ToastProvider>,
    );

    expect(screen.getByTestId("alignment-panel")).toBeInTheDocument();
  });
});
