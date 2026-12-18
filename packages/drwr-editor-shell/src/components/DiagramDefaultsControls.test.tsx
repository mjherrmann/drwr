// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  asNodeId,
  createNodeRecord,
  effectiveConnectorCrossing,
  effectiveDiagramDefaults,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { DiagramDefaultsControls } from "./DiagramDefaultsControls";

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

function renderControls(engine: DiagramEngine) {
  mountDiagramHost();
  return render(
    <EngineProvider engine={engine}>
      <DiagramDefaultsControls />
    </EngineProvider>,
  );
}

describe("DiagramDefaultsControls categories", () => {
  it("groups Style, Label, and Connector cards with Crossing", () => {
    const engine = new DiagramEngine();
    renderControls(engine);
    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Label" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Connector" })).toBeInTheDocument();
    expect(screen.getByLabelText("Connector crossing")).toBeInTheDocument();
    expect(screen.getByLabelText("Default connector routing")).toBeInTheDocument();
    expect(screen.getByLabelText("Default arrow end")).toBeInTheDocument();
  });
});

describe("DiagramDefaultsControls Crossing", () => {
  it("renders the Cross visual select in the compact bar", () => {
    const engine = new DiagramEngine();
    renderControls(engine);
    expect(screen.getByLabelText("Connector crossing")).toBeInTheDocument();
    expect(screen.getByText("Connector")).toBeInTheDocument();
  });

  it("dispatches connectorCrossing when Jump is selected", () => {
    const engine = new DiagramEngine();
    renderControls(engine);
    fireEvent.click(screen.getByLabelText("Connector crossing"));
    fireEvent.click(screen.getByRole("option", { name: "Jump" }));
    expect(effectiveConnectorCrossing(engine.documentStore.getDocument())).toBe("jump");
  });

  it("dispatches connectorCrossing when Gap is selected", () => {
    const engine = new DiagramEngine();
    renderControls(engine);
    fireEvent.click(screen.getByLabelText("Connector crossing"));
    fireEvent.click(screen.getByRole("option", { name: "Gap" }));
    expect(effectiveConnectorCrossing(engine.documentStore.getDocument())).toBe("gap");
  });
});

describe("DiagramDefaultsControls connector authoring", () => {
  it("shows bezier as the initial routing default", () => {
    const engine = new DiagramEngine();
    renderControls(engine);

    fireEvent.click(screen.getByRole("button", { name: "Default connector routing" }));
    expect(screen.getByRole("option", { name: "Bezier" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Default arrow end" }));
    expect(screen.getByRole("option", { name: "Triangle" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("updates connector authoring defaults from routing and arrow selects", () => {
    const engine = new DiagramEngine();
    const spy = vi.spyOn(engine, "setConnectorAuthoringDefaults");
    renderControls(engine);

    fireEvent.click(screen.getByRole("button", { name: "Default connector routing" }));
    fireEvent.click(screen.getByRole("option", { name: "Bezier" }));
    fireEvent.click(screen.getByRole("button", { name: "Default arrow end" }));
    fireEvent.click(screen.getByRole("option", { name: "Triangle" }));

    expect(spy).toHaveBeenCalledWith({ routing: "bezier" });
    expect(spy).toHaveBeenCalledWith({ arrowEnd: "triangle" });
    expect(engine.getConnectorAuthoringDefaults()).toEqual({
      routing: "bezier",
      arrowEnd: "triangle",
      arrowStart: "none",
    });
  });

  it("reflects defaults changed via the engine", () => {
    const engine = new DiagramEngine();
    renderControls(engine);

    act(() => {
      engine.setConnectorAuthoringDefaults({ routing: "orthogonal", arrowEnd: "diamond" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Default connector routing" }));
    expect(screen.getByRole("option", { name: "Orthogonal" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Default arrow end" }));
    expect(screen.getByRole("option", { name: "Diamond" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

describe("Property 7: Default tools never mutate selection", () => {
  it("with a selection, Style fill applies to the selection not document defaults", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const nodeId = asNodeId("n1");
    const node = createNodeRecord({
      id: nodeId,
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    engine.documentStore.addNode({
      ...node,
      style: { ...node.style, fill: "#abcdef" },
    });
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    renderControls(engine);

    const beforeDefaults = effectiveDiagramDefaults(engine.documentStore.getDocument()).fill;
    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.click(screen.getByLabelText("Select #fecaca"));

    const doc = engine.documentStore.getDocument();
    expect(effectiveDiagramDefaults(doc).fill).toBe(beforeDefaults);
    expect(doc.nodes.find((n) => n.id === nodeId)!.style.fill).toBe("#fecaca");
  });

  it("with empty selection, Style fill patches defaults only", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const nodeId = asNodeId("n1");
    const node = createNodeRecord({
      id: nodeId,
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    engine.documentStore.addNode({
      ...node,
      style: { ...node.style, fill: "#123456" },
    });
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    renderControls(engine);

    fireEvent.click(screen.getByLabelText("Default fill colour"));
    fireEvent.click(screen.getByLabelText("Select #fed7aa"));

    const doc = engine.documentStore.getDocument();
    expect(effectiveDiagramDefaults(doc).fill).toBe("#fed7aa");
    expect(doc.nodes.find((n) => n.id === nodeId)!.style.fill).toBe("#123456");
  });
});
