// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import fc from "fast-check";

import { DiagramEngine, PluginHost } from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { connectorsPlugin } from "@drwr/plugin-connectors";

import { EngineProvider } from "../context/EngineContext";
import { useActiveTool } from "./useActiveTool";

afterEach(() => {
  cleanup();
});

function Probe() {
  const activeTool = useActiveTool();
  return <span data-testid="active-tool">{activeTool}</span>;
}

function renderProbe(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <Probe />
    </EngineProvider>,
  );
}

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  return engine;
}

describe("useActiveTool (Task 9.2)", () => {
  it("initial value matches getActiveToolId()", () => {
    const engine = setupEngine();
    renderProbe(engine);

    expect(screen.getByTestId("active-tool").textContent).toBe(
      engine.pluginHost.toolRegistry.getActiveToolId(),
    );
  });

  it("re-renders with connect after setActiveToolId(connect)", () => {
    const engine = setupEngine();
    renderProbe(engine);

    act(() => {
      engine.pluginHost.toolRegistry.setActiveToolId("connect");
    });

    expect(screen.getByTestId("active-tool").textContent).toBe("connect");
    expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe("connect");
  });

  it("returns null when no canvas tools are registered", () => {
    const engine = new DiagramEngine({
      pluginHost: new PluginHost({ registerBuiltinTools: false }),
    });
    renderProbe(engine);

    expect(screen.getByTestId("active-tool").textContent).toBe("");
    expect(engine.pluginHost.toolRegistry.tryGetActiveToolId()).toBeNull();
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = setupEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.pluginHost.toolRegistry.setActiveToolId("connect")).not.toThrow();
  });
});

describe("Property 2: useActiveTool synchronization (Task 9.3)", () => {
  it("hook value tracks every tool:changed payload", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("select", "connect", "pan"), { minLength: 1, maxLength: 12 }),
        (toolIds) => {
          const engine = setupEngine();
          renderProbe(engine);

          for (const toolId of toolIds) {
            act(() => {
              engine.pluginHost.toolRegistry.setActiveToolId(toolId);
            });
            expect(screen.getByTestId("active-tool").textContent).toBe(toolId);
            expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe(toolId);
          }

          cleanup();
        },
      ),
      { numRuns: 25 },
    );
  });
});
