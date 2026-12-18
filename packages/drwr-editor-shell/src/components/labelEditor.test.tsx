// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  SetLabelCommand,
  asNodeId,
  createNodeRecord,
  type LabelEditRequestedPayload,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { LabelEditor } from "./LabelEditor";

afterEach(() => {
  cleanup();
  document.querySelector('[data-testid="diagram-host"]')?.remove();
});

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
      label: { text: "hello" },
    }),
  );
  return engine;
}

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

function renderEditor(engine: DiagramEngine) {
  mountDiagramHost();
  return render(
    <EngineProvider engine={engine}>
      <LabelEditor />
    </EngineProvider>,
  );
}

function openEditor(engine: DiagramEngine, payload?: Partial<LabelEditRequestedPayload>) {
  const request: LabelEditRequestedPayload = {
    target: { kind: "node", nodeId: asNodeId("n1") },
    clientX: 120,
    clientY: 80,
    ...payload,
  };
  act(() => {
    engine.eventBus.emit("label:editRequested", request);
  });
  return request;
}

describe("LabelEditor", () => {
  it("renders a ghost input when a label edit request is active", () => {
    const engine = setupEngine();
    renderEditor(engine);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    openEditor(engine);
    const input = screen.getByRole("textbox");
    expect(input).toBeInTheDocument();
    expect(input).toHaveClass("label-editor");
    expect(input).toHaveDisplayValue("hello");
  });

  it("commits on Enter and skips execute when unchanged", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(execute).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("commits on Enter when text changes", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "updated" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(SetLabelCommand);
    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("updated");
  });

  it("keeps the document label unchanged while typing until commit", () => {
    const engine = setupEngine();
    engine.documentStore.updateNode(asNodeId("n1"), {
      bounds: { x: 0, y: 0, width: 60, height: 80 },
    });
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Hello world again" },
    });

    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("hello");
  });

  it("uses a width-constrained textarea for node labels", () => {
    const engine = setupEngine();
    engine.documentStore.updateNode(asNodeId("n1"), {
      bounds: { x: 0, y: 0, width: 60, height: 80 },
    });
    renderEditor(engine);
    openEditor(engine);

    const field = screen.getByRole("textbox");
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveClass("label-editor--wrapped");
    expect((field as HTMLTextAreaElement).style.width).not.toBe("");
  });

  it("closes on Escape without executing", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "changed" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });

    expect(execute).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("hello");
  });

  it("commits on blur", async () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "blur commit" } });
    fireEvent.blur(screen.getByRole("textbox"));
    await act(async () => {
      await Promise.resolve();
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("blur commit");
  });

  it("commits when pointerdown targets outside the label editor", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "click away" } });
    act(() => {
      fireEvent.pointerDown(document.body, { button: 0 });
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("click away");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("flushes pending text when a new edit request replaces the open session", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    openEditor(engine);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "pending flush" } });
    act(() => {
      engine.eventBus.emit("label:editRequested", {
        target: { kind: "node", nodeId: asNodeId("n1") },
        clientX: 200,
        clientY: 120,
      });
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().nodes[0]!.label?.text).toBe("pending flush");
  });

  it("commits connector label text via the connector factory", () => {
    const engine = setupEngine();
    const n2 = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({
        id: n2,
        type: "square",
        bounds: { x: 120, y: 0, width: 80, height: 80 },
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: "line",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: n2 },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
      label: { text: "edge" },
    });

    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    act(() => {
      engine.eventBus.emit("label:editRequested", {
        target: { kind: "connector", connectorId },
        clientX: 100,
        clientY: 50,
      });
    });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "flow" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().connectors[0]!.label?.text).toBe("flow");
  });

  it("creates a connector label when the connector had none", () => {
    const engine = setupEngine();
    const n2 = asNodeId("n2");
    engine.documentStore.addNode(
      createNodeRecord({
        id: n2,
        type: "square",
        bounds: { x: 120, y: 0, width: 80, height: 80 },
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: "line",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: n2 },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
    });

    const execute = vi.spyOn(engine, "execute");
    renderEditor(engine);
    act(() => {
      engine.eventBus.emit("label:editRequested", {
        target: { kind: "connector", connectorId },
        clientX: 100,
        clientY: 50,
      });
    });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "new label" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(SetLabelCommand);
    expect(engine.documentStore.getDocument().connectors[0]!.label?.text).toBe("new label");
  });
});
