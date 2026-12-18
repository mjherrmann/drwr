// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  DiagramEngine,
  asNodeId,
  type CodeBlockEditRequestedPayload,
} from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useCodeBlockEditRequest } from "./useCodeBlockEditRequest";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { request, close } = useCodeBlockEditRequest();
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

const payloadA: CodeBlockEditRequestedPayload = {
  nodeId: asNodeId("cb1"),
  clientX: 10,
  clientY: 20,
  worldBounds: { x: 0, y: 0, width: 100, height: 80 },
};

const payloadB: CodeBlockEditRequestedPayload = {
  nodeId: asNodeId("cb2"),
  clientX: 30,
  clientY: 40,
  worldBounds: { x: 50, y: 50, width: 120, height: 90 },
};

describe("useCodeBlockEditRequest", () => {
  it("initial request is null", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);
    expect(screen.getByTestId("request").textContent).toBe("null");
  });

  it("bus emit sets payload; close() clears", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("code-block:editRequested", payloadA);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadA));
    expect(engine.getCodeBlockEditTarget()).toBe(asNodeId("cb1"));

    act(() => {
      screen.getByTestId("close").click();
    });
    expect(screen.getByTestId("request").textContent).toBe("null");
    expect(engine.getCodeBlockEditTarget()).toBeNull();
  });

  it("second emit replaces the first request", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("code-block:editRequested", payloadA);
    });
    act(() => {
      engine.eventBus.emit("code-block:editRequested", payloadB);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadB));
    expect(engine.getCodeBlockEditTarget()).toBe(asNodeId("cb2"));
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.eventBus.emit("code-block:editRequested", payloadA)).not.toThrow();
  });
});
