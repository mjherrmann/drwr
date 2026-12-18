// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  adaptivePerimeterPorts,
  DEFAULT_GRID_UNIT_PX,
  resolvePortWorld,
  SELECT_TOOL_ID,
  ViewportController,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { getConnectPreviewState } from "./connectPreviewState";
import { squareNode } from "../testUtils";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

function pointerEvent(
  type: string,
  init: { clientX: number; clientY: number; button?: number; pointerId?: number },
): PointerEvent {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
}

function setupEngine() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);

  engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));

  engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);

  const viewportController = new ViewportController(engine);
  const hitTester = new DefaultHitTester(
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
  );
  const interaction = new InteractionController(
    engine,
    viewportController,
    hitTester,
    engine.pluginHost.toolRegistry,
  );

  const container = document.createElement("div");
  document.body.appendChild(container);
  container.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  interaction.mount(container);

  return { engine, interaction, container };
}

const N1_EAST = { x: 80, y: 40 };
const N2_WEST = { x: 200, y: 40 };

/** Offer-set ids for the 80×80 fixture at DEFAULT_GRID_UNIT_PX (no legacy quarters). */
const FIXTURE_OFFER_PORT_IDS = adaptivePerimeterPorts(
  squareNode("fixture", { x: 0, y: 0, width: 80, height: 80 }),
  DEFAULT_GRID_UNIT_PX,
).map((p) => p.id);

function portWorld(node: ReturnType<typeof squareNode>, portId: string) {
  return resolvePortWorld(node, portId).position;
}

describe("Property 8: End-to-end connector creation (Task 11.2)", () => {
  it("creates a connector and emits connector:added for arbitrary valid offer port pairs", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FIXTURE_OFFER_PORT_IDS),
        fc.constantFrom(...FIXTURE_OFFER_PORT_IDS),
        (sourcePortId, targetPortId) => {
          const { engine, interaction, container } = setupEngine();
          const added = vi.fn();
          engine.eventBus.on("connector:added", added);

          const n1 = engine.documentStore.getDocument().nodes.find((n) => n.id === "n1")!;
          const n2 = engine.documentStore.getDocument().nodes.find((n) => n.id === "n2")!;
          const sourceWorld = portWorld(n1, sourcePortId);
          const targetWorld = portWorld(n2, targetPortId);

          container.dispatchEvent(
            pointerEvent("pointerdown", {
              clientX: sourceWorld.x,
              clientY: sourceWorld.y,
              button: 0,
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointerup", { clientX: targetWorld.x, clientY: targetWorld.y }),
          );

          const connectors = engine.documentStore.getDocument().connectors;
          expect(connectors).toHaveLength(1);
          expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: sourcePortId });
          expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: targetPortId });
          expect(sourcePortId.includes("-q")).toBe(false);
          expect(targetPortId.includes("-q")).toBe(false);
          expect(added).toHaveBeenCalledOnce();
          expect(added).toHaveBeenCalledWith({ connectorId: connectors[0]!.id });

          interaction.unmount();
          container.remove();
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 4: No tool switch on connect finish", () => {
  it("stays on select and clears preview after successful connect or cancel", () => {
    fc.assert(
      fc.property(fc.constantFrom("success", "cancel"), (outcome) => {
        const { engine, interaction, container } = setupEngine();

        container.dispatchEvent(
          pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
        );

        const up =
          outcome === "success"
            ? { clientX: N2_WEST.x, clientY: N2_WEST.y }
            : { clientX: 500, clientY: 500 };

        container.dispatchEvent(pointerEvent("pointerup", up));

        expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe("select");
        expect(getConnectPreviewState()).toBeNull();

        if (outcome === "success") {
          expect(engine.documentStore.getDocument().connectors).toHaveLength(1);
        } else {
          expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
        }

        interaction.unmount();
        container.remove();
      }),
      { numRuns: 20 },
    );
  });
});
