// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine, asNodeId, type ContextMenuRequestedPayload } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useContextMenuRequest } from "./useContextMenuRequest";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { request, close } = useContextMenuRequest();
  return (
    <div>
      <span data-testid="request">{request === null ? "null" : JSON.stringify(request)}</span>
      <button type="button" data-testid="close" onClick={close}>
        close
      </button>
    </div>
  );
}

function renderProbe(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <Probe />
    </EngineProvider>,
  );
}

const payloadA: ContextMenuRequestedPayload = {
  kind: "node",
  nodeId: asNodeId("n1"),
  clientX: 10,
  clientY: 20,
};

const payloadB: ContextMenuRequestedPayload = {
  kind: "node",
  nodeId: asNodeId("n2"),
  clientX: 30,
  clientY: 40,
};

describe("useContextMenuRequest (Task 6.3)", () => {
  it("initial request is null", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);
    expect(screen.getByTestId("request").textContent).toBe("null");
  });

  it("bus emit sets payload; close() clears", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("contextmenu:requested", payloadA);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadA));

    act(() => {
      screen.getByTestId("close").click();
    });
    expect(screen.getByTestId("request").textContent).toBe("null");
  });

  it("second emit replaces the first request", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("contextmenu:requested", payloadA);
    });
    act(() => {
      engine.eventBus.emit("contextmenu:requested", payloadB);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadB));
  });

  it("contextmenu:dismissed clears an open request", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("contextmenu:requested", payloadA);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadA));

    act(() => {
      engine.eventBus.emit("contextmenu:dismissed", {});
    });
    expect(screen.getByTestId("request").textContent).toBe("null");
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.eventBus.emit("contextmenu:requested", payloadA)).not.toThrow();
    expect(() => engine.eventBus.emit("contextmenu:dismissed", {})).not.toThrow();
  });
});
