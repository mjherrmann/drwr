// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  createNodeRecord,
  asNodeId,
  asConnectorId,
  effectiveConnectorCrossing,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { connectorsPlugin, DEFAULT_CONNECTOR_TYPE_ID } from "@drwr/plugin-connectors";
import {
  CODE_BLOCK_TYPE_ID,
  contentShapesPlugin,
} from "@drwr/plugin-shapes-content";
import { EngineProvider } from "@drwr/react";

import { PropertiesPanel } from "./PropertiesPanel";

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
  Object.defineProperty(host, "clientWidth", { value: 800, configurable: true });
  Object.defineProperty(host, "clientHeight", { value: 600, configurable: true });
  document.body.appendChild(host);
  return host;
}

function renderPanel(engine: DiagramEngine) {
  mountDiagramHost();
  return render(
    <EngineProvider engine={engine}>
      <PropertiesPanel />
    </EngineProvider>,
  );
}

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  return engine;
}

describe("PropertiesPanel rotation removal", () => {
  it("does not render rotation controls for a selected node", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        rotation: 30,
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.queryByLabelText("Angle (°)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rotate CW" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rotate CCW" })).not.toBeInTheDocument();
    expect(screen.queryByText("Rotation", { selector: "legend" })).not.toBeInTheDocument();
  });
});

describe("PropertiesPanel scale removal", () => {
  it("does not render Scale X or Scale Y inputs for a selected node", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        scaleX: 2,
        scaleY: 1.5,
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.queryByLabelText("Scale X")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Scale Y")).not.toBeInTheDocument();
    expect(screen.queryByText("Scale", { selector: "legend" })).not.toBeInTheDocument();
  });

  it("retains label and style fields without rotation or z-order controls", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
      label: { text: "hello" },
    });
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke")).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke width")).toBeInTheDocument();
    expect(screen.getByLabelText("Label text size")).toBeInTheDocument();
    expect(screen.getByLabelText("Label colour")).toBeInTheDocument();
    expect(screen.getByLabelText("Label vertical adjust")).toBeInTheDocument();
    expect(screen.queryByLabelText("Angle (°)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bring forward" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send backward" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Label text")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Label" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Align:/ })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Fill"));
    expect(screen.getByRole("dialog", { name: "Fill" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fill opacity")).toBeInTheDocument();
  });
});

describe("PropertiesPanel opacity controls", () => {
  it("keeps compact Style colour controls without standalone opacity sliders", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fill opacity")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Stroke opacity")).not.toBeInTheDocument();
  });

  it("shows opacity inside Fill and Stroke colour panels for a selected node", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    fireEvent.click(screen.getByRole("button", { name: "Fill" }));
    expect(screen.getByLabelText("Fill opacity")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Stroke" }));
    expect(screen.getByLabelText("Stroke opacity")).toBeInTheDocument();
  });

  it("shows opacity inside the Label colour panel for a selected node", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
      label: { text: "hello" },
    });
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    fireEvent.click(screen.getByRole("button", { name: "Label colour" }));
    expect(screen.getByLabelText("Label colour opacity")).toBeInTheDocument();
  });
});

describe("PropertiesPanel label alignment", () => {
  it("shows alignment icon grid for a selected node", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
      label: { text: "hello", align: "right", verticalAlign: "bottom" },
    });
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(
      screen.getByRole("button", { name: "Align: right bottom" }),
    ).toBeInTheDocument();
  });

  it("dispatches alignment-only command when the pad is clicked", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
      label: { text: "hello", offset: { x: 2, y: 3 } },
    });
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderPanel(engine);

    const surface = screen.getByRole("button", { name: /Align:/ });
    Object.defineProperty(surface, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    fireEvent.click(surface, { clientX: 10, clientY: 50 });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "setLabels" });
    expect(engine.documentStore.getDocument().nodes[0]!.label).toEqual({
      text: "hello",
      align: "left",
      verticalAlign: "middle",
      offset: { x: 2, y: 3 },
      fontSize: 12,
      fontFamily: "sans-serif",
      fontWeight: 400,
      color: "#111827",
    });
  });

  it("dispatches alignment for a node with empty label text", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    const execute = vi.spyOn(engine, "execute");
    renderPanel(engine);

    const surface = screen.getByRole("button", { name: /Align:/ });
    Object.defineProperty(surface, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    fireEvent.click(surface, { clientX: 90, clientY: 90 });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().nodes[0]!.label).toEqual({
      text: "",
      align: "right",
      verticalAlign: "bottom",
      fontSize: 12,
      fontFamily: "sans-serif",
      fontWeight: 400,
      color: "#111827",
    });
  });

  it("does not show alignment controls for connector selection", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const n1 = asNodeId("n1");
    const n2 = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({ id: n1, type: "square", bounds: { x: 0, y: 0, width: 40, height: 40 } }),
    );
    engine.documentStore.addNode(
      createNodeRecord({ id: n2, type: "square", bounds: { x: 100, y: 0, width: 40, height: 40 } }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: "line",
      source: { kind: "port" as const, nodeId: n1 },
      target: { kind: "port" as const, nodeId: n2 },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
      label: { text: "edge" },
    });
    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });

    renderPanel(engine);

    expect(screen.queryByRole("button", { name: /Align:/ })).not.toBeInTheDocument();
  });
});

describe("PropertiesPanel connector style", () => {
  it("keeps Style / Label / Connector panels for connector selection", () => {
    const engine = setupEngine();
    const n1 = asNodeId("n1");
    const n2 = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({ id: n1, type: "square", bounds: { x: 0, y: 0, width: 40, height: 40 } }),
    );
    engine.documentStore.addNode(
      createNodeRecord({ id: n2, type: "square", bounds: { x: 100, y: 0, width: 40, height: 40 } }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: DEFAULT_CONNECTOR_TYPE_ID,
      source: { kind: "port" as const, nodeId: n1, portId: "e" },
      target: { kind: "port" as const, nodeId: n2, portId: "w" },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 0.8 },
    });
    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("heading", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke")).toBeInTheDocument();
    expect(screen.getByLabelText("Default fill colour")).toBeInTheDocument();
    expect(screen.getByLabelText("Label colour")).toBeInTheDocument();
    expect(screen.getByLabelText("Route type")).toBeInTheDocument();
    expect(screen.queryByLabelText("Stroke opacity")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Stroke"));
    expect(screen.getByRole("dialog", { name: "Stroke" })).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke opacity")).toBeInTheDocument();
  });
});

describe("PropertiesPanel document defaults", () => {
  it("shows document defaults Style / Label / Connector when selection is empty", () => {
    const engine = setupEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
    expect(screen.getByLabelText("Connector crossing")).toBeInTheDocument();
    expect(screen.getByLabelText("Default fill colour")).toBeInTheDocument();
    expect(screen.getByTestId("floating-properties-dock")).toBeInTheDocument();
  });
});

function seedPanelDocument(engine: DiagramEngine) {
  const n1 = asNodeId("n1");
  const n2 = asNodeId("n2");
  const n3 = asNodeId("n3");
  engine.documentStore.addNode(
    createNodeRecord({ id: n1, type: "square", bounds: { x: 0, y: 0, width: 40, height: 40 } }),
  );
  engine.documentStore.addNode(
    createNodeRecord({ id: n2, type: "square", bounds: { x: 100, y: 0, width: 40, height: 40 } }),
  );
  engine.documentStore.addNode(
    createNodeRecord({ id: n3, type: "square", bounds: { x: 200, y: 0, width: 40, height: 40 } }),
  );
  const c1 = asConnectorId("c1");
  const c2 = asConnectorId("c2");
  engine.documentStore.addConnector({
    id: c1,
    type: DEFAULT_CONNECTOR_TYPE_ID,
    source: { kind: "port" as const, nodeId: n1, portId: "e" },
    target: { kind: "port" as const, nodeId: n2, portId: "w" },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
  });
  engine.documentStore.addConnector({
    id: c2,
    type: DEFAULT_CONNECTOR_TYPE_ID,
    source: { kind: "port" as const, nodeId: n2, portId: "e" },
    target: { kind: "port" as const, nodeId: n3, portId: "w" },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
  });
  return { n1, n2, c1, c2 };
}

describe("PropertiesPanel multi-select union", () => {
  it("keeps Style / Label panels for two selected nodes", () => {
    const engine = setupEngine();
    const { n1, n2 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("heading", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(screen.queryByLabelText("Stroke type")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Label text")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Label" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
  });

  it("uses selection labels on Connector controls for two selected connectors", () => {
    const engine = setupEngine();
    const { c1, c2 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [], connectorIds: [c1, c2], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("heading", { name: "Connector" })).toBeInTheDocument();
    expect(screen.getByLabelText("Route type")).toBeInTheDocument();
    expect(screen.getByLabelText("Arrow head")).toBeInTheDocument();
    expect(screen.getByLabelText("Arrow tail")).toBeInTheDocument();
    expect(screen.getByLabelText("Default fill colour")).toBeInTheDocument();
  });

  it("mounts stable Style / Label / Connector movable panels", () => {
    const engine = setupEngine();
    const { c1 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [], connectorIds: [c1], groupIds: [] });

    renderPanel(engine);
    expect(document.querySelector('[data-panel-id="style"]')).not.toBeNull();
    expect(document.querySelector('[data-panel-id="label"]')).not.toBeNull();
    expect(document.querySelector('[data-panel-id="connector"]')).not.toBeNull();
  });

  it("shows Crossing for connector selection and patches defaults only", () => {
    const engine = setupEngine();
    const { c1 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [], connectorIds: [c1], groupIds: [] });
    const before = structuredClone(engine.documentStore.getDocument().connectors);

    renderPanel(engine);

    expect(screen.getByLabelText("Connector crossing")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Connector crossing"));
    fireEvent.click(screen.getByRole("option", { name: "Jump" }));

    expect(effectiveConnectorCrossing(engine.documentStore.getDocument())).toBe("jump");
    expect(engine.documentStore.getDocument().connectors).toEqual(before);
  });

  it("shows union tools for mixed node and connector selection", () => {
    const engine = setupEngine();
    const { c1, n1 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [n1], connectorIds: [c1], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(screen.getByLabelText("Route type")).toBeInTheDocument();
  });

  it("retains single-node tools when only one node is selected", () => {
    const engine = setupEngine();
    const { n1 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [n1], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
  });
});

describe("Property 9: Same panels dual-mode defaults vs selection", () => {
  it("shows default-labelled controls when selection is empty", () => {
    const engine = setupEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
    expect(screen.getByLabelText("Default fill colour")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fill")).not.toBeInTheDocument();
  });

  it("switches control labels to selection mode without remounting panels", () => {
    const engine = setupEngine();
    const { n1 } = seedPanelDocument(engine);
    engine.setSelection({ nodeIds: [n1], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(document.querySelector('[data-panel-id="style"]')).not.toBeNull();
  });
});

describe("Property 5: Per_Target batch applies only Eligible_Targets", () => {
  it("Style fill Batch_Apply updates eligible nodes and skips style-omitting types", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(contentShapesPlugin);

    const squareId = asNodeId("square");
    const codeId = asNodeId("code");
    const square = createNodeRecord({
      id: squareId,
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    engine.documentStore.addNode({
      ...square,
      style: { ...square.style, fill: "#aabbcc" },
    });
    const code = createNodeRecord({
      id: codeId,
      type: CODE_BLOCK_TYPE_ID,
      bounds: { x: 100, y: 0, width: 120, height: 80 },
    });
    engine.documentStore.addNode({
      ...code,
      style: { ...code.style, fill: "#112233" },
    });
    engine.setSelection({ nodeIds: [squareId, codeId], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.click(screen.getByLabelText("Select #fecaca"));

    const doc = engine.documentStore.getDocument();
    expect(doc.nodes.find((n) => n.id === squareId)!.style.fill).toBe("#fecaca");
    expect(doc.nodes.find((n) => n.id === codeId)!.style.fill).toBe("#112233");

    engine.undo();
    const undone = engine.documentStore.getDocument();
    expect(undone.nodes.find((n) => n.id === squareId)!.style.fill).toBe("#aabbcc");
    expect(undone.nodes.find((n) => n.id === codeId)!.style.fill).toBe("#112233");
  });
});

describe("Agreed_Value over Eligible_Targets", () => {
  it("hides label text when more than one target is selected", () => {
    const engine = setupEngine();
    const n1 = asNodeId("n1");
    const n2 = asNodeId("n2");
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: n1,
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
      label: { text: "alpha" },
    });
    engine.documentStore.addNode({
      ...createNodeRecord({
        id: n2,
        type: "square",
        bounds: { x: 100, y: 0, width: 40, height: 40 },
      }),
      label: { text: "beta" },
    });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.queryByLabelText("Label text")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Label text size")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Label" })).toBeInTheDocument();
  });
});

describe("Properties_Host compact Style surface", () => {
  it("omits Corner radius for circle (not eligible for cornerRadius category)", () => {
    const engine = setupEngine();
    const circleId = asNodeId("ci");
    engine.documentStore.addNode(
      createNodeRecord({
        id: circleId,
        type: "circle",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    engine.setSelection({ nodeIds: [circleId], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.queryByLabelText("Corner radius")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
  });

  it("shows Corner radius for rectangle (eligible for cornerRadius category)", () => {
    const engine = setupEngine();
    const rectId = asNodeId("rect");
    engine.documentStore.addNode(
      createNodeRecord({
        id: rectId,
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 80, height: 60 },
      }),
    );
    engine.setSelection({ nodeIds: [rectId], connectorIds: [], groupIds: [] });

    renderPanel(engine);

    expect(screen.getByLabelText("Corner radius")).toBeInTheDocument();
    expect(screen.getByLabelText("Fill")).toBeInTheDocument();
    expect(screen.getByLabelText("Stroke width")).toBeInTheDocument();
  });
});
