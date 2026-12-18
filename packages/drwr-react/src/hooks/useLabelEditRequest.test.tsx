// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  DiagramEngine,
  asConnectorId,
  asNodeId,
  type LabelEditRequestedPayload,
} from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useLabelEditRequest } from "./useLabelEditRequest";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { request, close } = useLabelEditRequest();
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

const payloadA: LabelEditRequestedPayload = {
  target: { kind: "node", nodeId: asNodeId("n1") },
  clientX: 10,
  clientY: 20,
};

const payloadB: LabelEditRequestedPayload = {
  target: { kind: "connector", connectorId: asConnectorId("c1") },
  clientX: 30,
  clientY: 40,
};

describe("useLabelEditRequest", () => {
  it("initial request is null", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);
    expect(screen.getByTestId("request").textContent).toBe("null");
  });

  it("bus emit sets payload; close() clears", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("label:editRequested", payloadA);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadA));
    expect(engine.getLabelEditTarget()).toEqual(payloadA.target);

    act(() => {
      screen.getByTestId("close").click();
    });
    expect(screen.getByTestId("request").textContent).toBe("null");
    expect(engine.getLabelEditTarget()).toBeNull();
  });

  it("second emit replaces the first request", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("label:editRequested", payloadA);
    });
    act(() => {
      engine.eventBus.emit("label:editRequested", payloadB);
    });
    expect(screen.getByTestId("request").textContent).toBe(JSON.stringify(payloadB));
    expect(engine.getLabelEditTarget()).toEqual(payloadB.target);
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.eventBus.emit("label:editRequested", payloadA)).not.toThrow();
  });
});
