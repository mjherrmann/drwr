// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { SvgSurface } from "./SvgSurface";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";
import type { SceneRenderContext } from "./types";
import {
  DefaultConnectorRegistry,
  DefaultNodeRegistry,
  type ConnectorTypeDefinition,
  type RoutingContext,
} from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { asConnectorId, asNodeId } from "../types";

function createTestStraightConnectorType(): ConnectorTypeDefinition {
  return {
    typeId: "platform.testStraight",
    computePath(routing: RoutingContext) {
      const { sourcePoint, targetPoint } = routing;
      return {
        svgPath: `M${sourcePoint.x},${sourcePoint.y} L${targetPoint.x},${targetPoint.y}`,
        points: [sourcePoint, targetPoint],
      };
    },
    renderers: {
      svg: {
        drawPath(group): void {
          const path = group.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
          group.appendChild(path);
        },
      },
      canvas2d: { drawPath(): void {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

function scene(): SceneRenderContext {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 10, y: 20, width: 40, height: 30 },
      rotation: 45,
    }),
  );
  return { document: store.getDocument(), nodeRegistry, connectorRegistry };
}

function sceneWithConnector(): SceneRenderContext {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  connectorRegistry.register(createTestStraightConnectorType());
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 0, y: 0, width: 40, height: 40 },
    }),
  );
  store.addNode(
    createNodeRecord({
      id: asNodeId("n2"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 100, y: 0, width: 40, height: 40 },
    }),
  );
  store.addConnector({
    id: asConnectorId("c1"),
    type: "platform.testStraight",
    source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
    target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
  });
  return { document: store.getDocument(), nodeRegistry, connectorRegistry };
}

describe("SvgSurface", () => {
  it("mounts an <svg> with a world-root group", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.querySelector("[data-world-root]")).not.toBeNull();
    expect(svg!.style.pointerEvents).toBe("none");
  });

  it("renders each node as nested groups with a rect", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.renderScene(scene());
    const worldRoot = container.querySelector("[data-world-root]")!;
    const outer = worldRoot.querySelector("[data-node-id='n1']");
    expect(outer).not.toBeNull();
    const inner = outer!.querySelector("[data-node-transform]");
    expect(inner).not.toBeNull();
    expect(inner!.querySelector("rect")).not.toBeNull();
  });

  it("draws connectors before nodes so shapes stack above lines", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.renderScene(sceneWithConnector());
    const worldRoot = container.querySelector("[data-world-root]")!;
    const children = [...worldRoot.children];
    const connectorIndex = children.findIndex((el) => el.getAttribute("data-connector-id") === "c1");
    const nodeIndex = children.findIndex((el) => el.getAttribute("data-node-id") === "n1");
    expect(connectorIndex).toBeGreaterThanOrEqual(0);
    expect(nodeIndex).toBeGreaterThanOrEqual(0);
    expect(connectorIndex).toBeLessThan(nodeIndex);
  });

  it("draws a higher-z connector after lower-z nodes", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    const base = sceneWithConnector();
    const highConnector = {
      ...base,
      document: {
        ...base.document,
        connectors: base.document.connectors.map((c) => ({ ...c, zIndex: 10 })),
        nodes: base.document.nodes.map((n) => ({ ...n, zIndex: 0 })),
      },
    };
    surface.renderScene(highConnector);
    const worldRoot = container.querySelector("[data-world-root]")!;
    const children = [...worldRoot.children];
    const connectorIndex = children.findIndex((el) => el.getAttribute("data-connector-id") === "c1");
    const lastNodeIndex = Math.max(
      children.findIndex((el) => el.getAttribute("data-node-id") === "n1"),
      children.findIndex((el) => el.getAttribute("data-node-id") === "n2"),
    );
    expect(connectorIndex).toBeGreaterThan(lastNodeIndex);
  });

  it("applies the viewport transform to the world root", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.setViewportTransform({ panX: 5, panY: 7, zoom: 2 });
    const worldRoot = container.querySelector("[data-world-root]")!;
    expect(worldRoot.getAttribute("transform")).toBe("translate(5, 7) scale(2)");
  });

  it("clears previous content on re-render", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.renderScene(scene());
    surface.renderScene(scene());
    const groups = container.querySelectorAll("[data-node-id='n1']");
    expect(groups).toHaveLength(1);
  });

  it("unmount removes the svg", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.unmount();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("renderScene before mount throws", () => {
    const surface = new SvgSurface();
    expect(() => surface.renderScene(scene())).toThrow(/not mounted/);
  });
});
