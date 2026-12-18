// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine, createNodeRecord, asNodeId } from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { PropertiesPanel } from "./PropertiesPanel";

afterEach(() => {
  cleanup();
});

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe("Property 1: Panel does not expose scale", () => {
  it("render tree has no scaleX or scaleY bindings for selected nodes", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const nodeId = asNodeId("n1");
    engine.documentStore.addNode(
      createNodeRecord({
        id: nodeId,
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        scaleX: 1,
        scaleY: 1,
      }),
    );
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    const { container } = render(
      <EngineProvider engine={engine}>
        <PropertiesPanel />
      </EngineProvider>,
    );

    fc.assert(
      fc.property(finite(0.25, 4), finite(0.25, 4), (scaleX, scaleY) => {
        act(() => {
          engine.documentStore.updateNode(nodeId, { scaleX, scaleY });
        });

        expect(screen.queryByLabelText("Scale X")).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Scale Y")).not.toBeInTheDocument();
        expect(screen.queryByText("Scale", { selector: "legend" })).not.toBeInTheDocument();

        const html = container.innerHTML;
        expect(html).not.toMatch(/scaleX/i);
        expect(html).not.toMatch(/scaleY/i);
      }),
      { numRuns: 100 },
    );
  });
});
