// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import { useConnectorAuthoringDefaults } from "./useConnectorAuthoringDefaults";

afterEach(() => {
  cleanup();
});

function DefaultsProbe() {
  const defaults = useConnectorAuthoringDefaults();
  return (
    <div>
      <span data-testid="routing">{defaults.routing}</span>
      <span data-testid="arrow-end">{defaults.arrowEnd}</span>
    </div>
  );
}

describe("useConnectorAuthoringDefaults", () => {
  it("initializes from engine defaults", () => {
    const engine = new DiagramEngine();
    render(
      <EngineProvider engine={engine}>
        <DefaultsProbe />
      </EngineProvider>,
    );

    expect(screen.getByTestId("routing")).toHaveTextContent("bezier");
    expect(screen.getByTestId("arrow-end")).toHaveTextContent("triangle");
  });

  it("re-renders when connector defaults change", () => {
    const engine = new DiagramEngine();
    render(
      <EngineProvider engine={engine}>
        <DefaultsProbe />
      </EngineProvider>,
    );

    act(() => {
      engine.setConnectorAuthoringDefaults({ routing: "orthogonal", arrowEnd: "triangle" });
    });

    expect(screen.getByTestId("routing")).toHaveTextContent("orthogonal");
    expect(screen.getByTestId("arrow-end")).toHaveTextContent("triangle");
  });
});
