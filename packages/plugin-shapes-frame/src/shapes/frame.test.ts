/**
 * Frame node type — smoke coverage for flags, defaults, plugin wire, and round-trip.
 */

// @vitest-environment jsdom
import {
  DefaultConnectorRegistry,
  DefaultNodeRegistry,
  DocumentSerializer,
  DocumentStore,
  asNodeId,
  createCreateNodeCommand,
  createEmptyDocument,
  renderNodePreviewSvg,
} from "@drwr/core";
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { FRAME_SHAPES_PLUGIN_ID, frameShapesPlugin } from "../plugin";
import {
  FRAME_DEFAULT_FILL,
  FRAME_DEFAULT_STROKE,
  FRAME_MAJOR_GRID_SPAN,
  FRAME_TYPE_ID,
  createFrameNodeType,
  frameDefaultSize,
} from "./frame";

function registryWithFrame(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  frameShapesPlugin.install({ nodeRegistry: registry } as never);
  return registry;
}

function expectFrameRoundTripFields(
  original: {
    readonly type: string;
    readonly bounds: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
    readonly style: { readonly fill: string; readonly stroke: string };
    readonly label: {
      readonly text: string;
      readonly align?: string;
      readonly verticalAlign?: string;
    };
    readonly rotation: number;
  },
  restored: typeof original,
): void {
  expect(restored.type).toBe(original.type);
  expect(restored.bounds).toEqual(original.bounds);
  expect(restored.style.fill).toBe(original.style.fill);
  expect(restored.style.stroke).toBe(original.style.stroke);
  expect(restored.label.text).toBe(original.label.text);
  expect(restored.label.align).toBe(original.label.align);
  expect(restored.label.verticalAlign).toBe(original.label.verticalAlign);
  expect(restored.rotation).toBe(original.rotation);
}

describe("createFrameNodeType", () => {
  const def = createFrameNodeType();

  it("registers frame identity, Common palette, and capability flags", () => {
    expect(def.typeId).toBe(FRAME_TYPE_ID);
    expect(def.palette).toEqual({
      typeId: FRAME_TYPE_ID,
      label: "Frame",
      category: "common",
    });
    expect(def.defaultMajorGridSpan).toBe(FRAME_MAJOR_GRID_SPAN);
    expect(def.stackBand).toBe("frame");
    expect(def.supportsRotation).toBe(false);
    expect(def.supportsContextMenu).toBe(false);
    expect(def.lockLabelAlignment).toEqual({
      align: "left",
      verticalAlign: "above",
    });
    expect(def.useDocumentStyleDefaults).toBe(false);
    expect(def.scaleTemplateToMajorGrid).toBe(false);
  });

  it("creates default white/grey frame with outside-top-left label and no ports", () => {
    const node = def.createDefault({ id: asNodeId("f1") });
    expect(node.style.fill).toBe(FRAME_DEFAULT_FILL);
    expect(node.style.stroke).toBe(FRAME_DEFAULT_STROKE);
    expect(node.style.strokeWidth).toBe(1);
    expect(node.label.text).toBe("Frame");
    expect(node.label.align).toBe("left");
    expect(node.label.verticalAlign).toBe("above");
    expect(node.rotation).toBe(0);
    expect(def.getPorts(node)).toEqual([]);
    expect(node.bounds.width).toBe(frameDefaultSize(16).width);
    expect(node.bounds.height).toBe(frameDefaultSize(16).height);
  });

  it("sizes five major cells for common grid units", () => {
    expect(frameDefaultSize(16)).toEqual({ width: 480, height: 480 });
    expect(frameDefaultSize(32)).toEqual({ width: 960, height: 960 });
  });

  it("draws SVG and canvas AABB without throw", () => {
    const node = def.createDefault({
      id: asNodeId("f1"),
      label: { text: "", align: "left", verticalAlign: "above" },
    });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const localCtx = {
      document: { defaults: undefined },
      nodeRegistry: { get: () => undefined },
      connectorRegistry: { get: () => undefined },
      labelEditTarget: null,
    } as never;
    def.renderers.svg.drawLocal(group, node, localCtx);
    expect(group.querySelector("rect")).not.toBeNull();

    const canvasCtx = {
      save() {},
      restore() {},
      beginPath() {},
      rect() {},
      fillRect() {},
      fill() {},
      stroke() {},
      setLineDash() {},
      fillText() {},
      set fillStyle(_v: string) {},
      set strokeStyle(_v: string) {},
      set lineWidth(_v: number) {},
      set globalAlpha(_v: number) {},
      set font(_v: string) {},
      set textAlign(_v: string) {},
      set textBaseline(_v: string) {},
    } as unknown as CanvasRenderingContext2D;
    expect(() => def.renderers.canvas2d.drawLocal(canvasCtx, node, localCtx)).not.toThrow();
  });

  it("palette preview uses crop-mark icon with white center", () => {
    const registry = registryWithFrame();
    const svg = renderNodePreviewSvg(registry, document, FRAME_TYPE_ID);
    expect(svg.querySelector("text")).toBeNull();
    const fill = svg.querySelector('[data-frame-palette-icon="fill"]');
    expect(fill).not.toBeNull();
    // Palette tile and canvas frames both default to white fill.
    expect(fill!.getAttribute("fill")).toBe("#ffffff");
    const lines = svg.querySelectorAll('[data-frame-palette-icon="line"]');
    expect(lines.length).toBe(4);
    expect(svg.getAttribute("viewBox")).toBe("-4 -4 48 48");
  });

  it("round-trips frame through DocumentSerializer (Task 8.5)", () => {
    const nodeRegistry = registryWithFrame();
    const serializer = new DocumentSerializer(
      nodeRegistry,
      new DefaultConnectorRegistry(),
    );
    const nodeDef = nodeRegistry.get(FRAME_TYPE_ID)!;
    const node = nodeDef.createDefault({
      id: asNodeId("f1"),
      bounds: { x: 16, y: 32, width: 480, height: 480 },
    });
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node);
    const roundTripped = serializer.deserialize(serializer.serialize(store.getDocument()));
    expectFrameRoundTripFields(store.getDocument().nodes[0]!, roundTripped.nodes[0]!);
    expect(roundTripped.nodes[0]!.style.fill).toBe(FRAME_DEFAULT_FILL);
    expect(roundTripped.nodes[0]!.style.stroke).toBe(FRAME_DEFAULT_STROKE);
  });
});

describe("frameShapesPlugin", () => {
  it("registers exactly one frame type on install", () => {
    const registry = new DefaultNodeRegistry();
    frameShapesPlugin.install({
      nodeRegistry: registry,
    } as never);
    expect(FRAME_SHAPES_PLUGIN_ID).toBe("plugin-shapes-frame");
    expect(registry.get(FRAME_TYPE_ID)?.typeId).toBe(FRAME_TYPE_ID);
    expect(registry.has(FRAME_TYPE_ID)).toBe(true);
    expect(registry.getPaletteItems()).toEqual([
      { typeId: FRAME_TYPE_ID, label: "Frame", category: "common" },
    ]);
  });
});

describe("Property 1: Plugin registration and round-trip (Task 8.6)", () => {
  it("installed plugin exposes frame; created frame round-trips style and label", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        (x, y) => {
          const registry = registryWithFrame();
          expect(registry.get(FRAME_TYPE_ID)).toBeDefined();
          const store = new DocumentStore(createEmptyDocument());
          createCreateNodeCommand(registry, store, FRAME_TYPE_ID, { x, y }, {
            snapEnabled: false,
          }).apply(store);
          const created = store.getDocument().nodes[0]!;
          expect(created.type).toBe(FRAME_TYPE_ID);
          expect(created.style.fill).toBe(FRAME_DEFAULT_FILL);
          expect(created.style.stroke).toBe(FRAME_DEFAULT_STROKE);
          expect(created.label.align).toBe("left");
          expect(created.label.verticalAlign).toBe("above");
          expect(created.rotation).toBe(0);
          expect(registry.get(FRAME_TYPE_ID)!.getPorts(created)).toEqual([]);

          const serializer = new DocumentSerializer(
            registry,
            new DefaultConnectorRegistry(),
          );
          const roundTripped = serializer.deserialize(
            serializer.serialize(store.getDocument()),
          );
          expectFrameRoundTripFields(created, roundTripped.nodes[0]!);
          expect(roundTripped.nodes[0]!.style.fill).toBe(FRAME_DEFAULT_FILL);
          expect(roundTripped.nodes[0]!.style.stroke).toBe(FRAME_DEFAULT_STROKE);
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe("Property 6: No ports and no rotation (Task 9.5)", () => {
  it("for any frame createDefault: getPorts empty and rotation forced to 0", () => {
    const def = createFrameNodeType();
    fc.assert(
      fc.property(
        fc.integer({ min: -180, max: 360 }),
        fc.integer({ min: 40, max: 400 }),
        fc.integer({ min: 40, max: 400 }),
        (rotation, width, height) => {
          const node = def.createDefault({
            id: asNodeId("f1"),
            rotation: rotation as never,
            bounds: { x: 0, y: 0, width, height },
          });
          expect(def.getPorts(node)).toEqual([]);
          expect(node.rotation).toBe(0);
        },
      ),
      { numRuns: 20 },
    );
  });
});
