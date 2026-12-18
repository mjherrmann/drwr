// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine, createCreateNodeCommand } from "@drwr/core";
import { basicShapesPlugin, RECTANGLE_TYPE_ID } from "@drwr/plugin-shapes-basic";
import { connectorsPlugin } from "@drwr/plugin-connectors";
import { selectionAlignPlugin } from "@drwr/plugin-selection-align";

import { EngineProvider } from "../context/EngineContext";
import {
  useApplicableSelectionTools,
  useDefaultTools,
} from "./useApplicableSelectionTools";

afterEach(() => {
  cleanup();
});

function ApplicableProbe() {
  const { applicableTools, applicableCategories } = useApplicableSelectionTools();
  return (
    <div>
      <span data-testid="tool-ids">{applicableTools.map((t) => t.toolId).join(",")}</span>
      <span data-testid="categories">{[...applicableCategories].sort().join(",")}</span>
    </div>
  );
}

function DefaultsProbe() {
  const defaults = useDefaultTools();
  return <span data-testid="default-ids">{defaults.map((t) => t.toolId).join(",")}</span>;
}

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  engine.registerPlugin(selectionAlignPlugin);
  return engine;
}

function addRect(engine: DiagramEngine): void {
  engine.execute(
    createCreateNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      RECTANGLE_TYPE_ID,
      { x: 0, y: 0 },
    ),
  );
}

describe("useApplicableSelectionTools", () => {
  it("starts empty with no selection", () => {
    const engine = setupEngine();
    render(
      <EngineProvider engine={engine}>
        <ApplicableProbe />
      </EngineProvider>,
    );
    expect(screen.getByTestId("tool-ids").textContent).toBe("");
    expect(screen.getByTestId("categories").textContent).toBe("");
  });

  it("resolves tools after selection changes", () => {
    const engine = setupEngine();
    render(
      <EngineProvider engine={engine}>
        <ApplicableProbe />
      </EngineProvider>,
    );

    act(() => {
      addRect(engine);
      const nodeId = engine.documentStore.getDocument().nodes[0]!.id;
      engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });
    });

    const toolIds = screen.getByTestId("tool-ids").textContent ?? "";
    expect(toolIds).toContain("style-fill");
    expect(toolIds).toContain("style-stroke");
    expect(toolIds).not.toContain("align-distribute");
    expect(screen.getByTestId("categories").textContent).toContain("style");
    expect(screen.getByTestId("categories").textContent).toContain("cornerRadius");
  });

  it("includes align when two nodes are selected", () => {
    const engine = setupEngine();
    render(
      <EngineProvider engine={engine}>
        <ApplicableProbe />
      </EngineProvider>,
    );

    act(() => {
      addRect(engine);
      addRect(engine);
      const nodeIds = engine.documentStore.getDocument().nodes.map((n) => n.id);
      engine.setSelection({ nodeIds, connectorIds: [], groupIds: [] });
    });

    expect(screen.getByTestId("tool-ids").textContent).toContain("align-distribute");
  });
});

describe("useDefaultTools", () => {
  it("lists registered default tools", () => {
    const engine = setupEngine();
    render(
      <EngineProvider engine={engine}>
        <DefaultsProbe />
      </EngineProvider>,
    );
    expect(screen.getByTestId("default-ids").textContent).toContain("diagram-defaults");
  });
});
