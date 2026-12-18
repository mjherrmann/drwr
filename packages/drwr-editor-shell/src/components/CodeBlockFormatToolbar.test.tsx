// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine, asNodeId } from "@drwr/core";
import {
  createCreateCodeBlockCommand,
  contentShapesPlugin,
} from "@drwr/plugin-shapes-content";
import { EngineProvider } from "@drwr/react";

import { CodeBlockFormatToolbar } from "./CodeBlockFormatToolbar";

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

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(contentShapesPlugin);
  return engine;
}

function seedCodeBlock(engine: DiagramEngine): ReturnType<typeof asNodeId> {
  const command = createCreateCodeBlockCommand(
    engine.pluginHost.nodeRegistry,
    engine.documentStore,
    { x: 40, y: 40 },
    "const x = 1;",
    "javascript",
  );
  engine.execute(command);
  const node = engine.documentStore.getDocument().nodes.find((n) => n.type === "code-block");
  if (node === undefined) {
    throw new Error("expected code-block node");
  }
  return node.id;
}

describe("CodeBlockFormatToolbar", () => {
  it("is present for a single selected code-block", () => {
    const engine = makeEngine();
    const nodeId = seedCodeBlock(engine);
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    mountDiagramHost();
    render(
      <EngineProvider engine={engine}>
        <CodeBlockFormatToolbar />
      </EngineProvider>,
    );

    expect(screen.getByTestId("code-block-format-toolbar")).toBeInTheDocument();
  });

  it("keeps selection when the host has a native pointerdown listener", () => {
    const engine = makeEngine();
    const nodeId = seedCodeBlock(engine);
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    const host = mountDiagramHost();
    // Mimic InteractionController: native bubble listener on the diagram host.
    const clearOnBubble = (): void => {
      engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    };
    host.addEventListener("pointerdown", clearOnBubble);

    const execute = vi.spyOn(engine, "execute");
    render(
      <EngineProvider engine={engine}>
        <CodeBlockFormatToolbar />
      </EngineProvider>,
    );

    const toggle = screen.getByRole("button", { name: "Line numbers" });
    fireEvent.pointerDown(toggle);
    fireEvent.pointerUp(toggle);
    fireEvent.click(toggle);

    expect(engine.getSelection().nodeIds).toEqual([nodeId]);
    expect(screen.getByTestId("code-block-format-toolbar")).toBeInTheDocument();
    expect(execute).toHaveBeenCalled();

    host.removeEventListener("pointerdown", clearOnBubble);
  });
});
