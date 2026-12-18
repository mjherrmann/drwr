// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { Canvas2dSurface } from "./Canvas2dSurface";
import { createTestRectNodeType } from "./testRect";
import type { SceneRenderContext } from "./types";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";
import { asNodeId } from "../types";

type Call = { op: string; args: readonly unknown[] };

function mockContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const record =
    (op: string) =>
    (...args: unknown[]): void => {
      calls.push({ op, args });
    };
  const ctx = {
    setTransform: record("setTransform"),
    clearRect: record("clearRect"),
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function sceneWithTwoNodes(): SceneRenderContext {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({ id: asNodeId("low"), type: PLATFORM_TEST_RECT_TYPE_ID, bounds: { x: 0, y: 0, width: 10, height: 10 }, zIndex: 0 }),
  );
  store.addNode(
    createNodeRecord({ id: asNodeId("high"), type: PLATFORM_TEST_RECT_TYPE_ID, bounds: { x: 5, y: 5, width: 10, height: 10 }, zIndex: 5 }),
  );
  return { document: store.getDocument(), nodeRegistry, connectorRegistry };
}

describe("Canvas2dSurface.renderToContext", () => {
  it("clears, applies the viewport transform, and draws both nodes", () => {
    const surface = new Canvas2dSurface();
    surface.setViewportTransform({ panX: 10, panY: 20, zoom: 2 });
    surface.resize(200, 100);
    const { ctx, calls } = mockContext();
    surface.renderToContext(ctx, sceneWithTwoNodes());

    expect(calls.find((c) => c.op === "clearRect")).toBeDefined();
    const viewport = calls.find((c) => c.op === "setTransform" && c.args[0] === 2);
    expect(viewport).toBeDefined();
    expect(viewport!.args).toEqual([2, 0, 0, 2, 10, 20]);
    expect(calls.filter((c) => c.op === "fillRect")).toHaveLength(2);
    expect(calls.filter((c) => c.op === "save")).toHaveLength(2);
    expect(calls.filter((c) => c.op === "restore")).toHaveLength(2);
  });

  it("renderScene throws when not mounted (no context)", () => {
    const surface = new Canvas2dSurface();
    expect(() => surface.renderScene(sceneWithTwoNodes())).toThrow(/no 2D context/);
  });

  it("mounts canvas with pointer-events none so the host stays the DnD hit target", () => {
    const container = document.createElement("div");
    const { ctx } = mockContext();
    const surface = new Canvas2dSurface({ getContext: () => ctx });
    surface.mount(container);
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas!.style.pointerEvents).toBe("none");
  });
});
