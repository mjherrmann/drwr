import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { MAJOR_GRID_INTERVAL } from "../config";
import {
  isRectCornerSnappedToGrid,
  snapPoint,
} from "../geometry";
import { DefaultNodeRegistry } from "../plugins/NodeRegistry";
import type { NodeTypeDefinition } from "../plugins/types";
import { computeTransformOverlayRect } from "../render/transformOverlay";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { createCreateNodeCommand } from "./createNode";

function stubRenderers(): NodeTypeDefinition["renderers"] {
  return {
    svg: { drawLocal: () => {} },
    canvas2d: { drawLocal: () => {} },
    json: { serialize: () => ({}), deserialize: () => ({}) },
  };
}

function createMockShapeType(
  typeId: string,
  width: number,
  height: number,
): NodeTypeDefinition {
  return {
    typeId,
    createDefault: () =>
      createNodeRecord({
        id: asNodeId(`${typeId}-placeholder`),
        type: typeId,
        bounds: { x: 0, y: 0, width, height },
      }),
    getPorts: () => [],
    renderers: stubRenderers(),
  };
}

/** Template sizes match basic-shape defaults so scale-to-major-grid assertions stay stable. */
function registryWithShapes(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of [
    createMockShapeType("square", 80, 80),
    createMockShapeType("rectangle", 120, 80),
    createMockShapeType("triangle", 120, 100),
    createMockShapeType("cylinder", 100, 120),
    createMockShapeType("diamond", 80, 80),
    createMockShapeType("circle", 80, 80),
  ]) {
    registry.register(def);
  }
  return registry;
}

describe("createCreateNodeCommand", () => {
  it("creates a node with defaults at a snapped position", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const command = createCreateNodeCommand(registry, store, "square", { x: 25, y: 33 });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.type).toBe("square");
    expect(node.rotation).toBe(0);
    expect(node.scaleX).toBe(1);
    expect(node.scaleY).toBe(1);
    expect(Number.isInteger(node.bounds.x / 16)).toBe(true);
    expect(Number.isInteger(node.bounds.y / 16)).toBe(true);
  });

  it("snap on: unrotated template origin matches legacy snapPoint behavior", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const gridUnit = store.getDocument().grid.gridUnitPx;
    const command = createCreateNodeCommand(registry, store, "square", { x: 25, y: 33 });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    const legacy = snapPoint({ x: 25, y: 33 }, gridUnit);
    expect(node.bounds.x).toBeCloseTo(legacy.x, 6);
    expect(node.bounds.y).toBeCloseTo(legacy.y, 6);
  });

  it("snap off: places the template at the raw world position", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const command = createCreateNodeCommand(registry, store, "square", { x: 25, y: 33 }, {
      snapEnabled: false,
    });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.bounds.x).toBe(25);
    expect(node.bounds.y).toBe(33);
  });

  it("respects the document snapEnabled setting when no override is given", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({ ...doc, grid: { ...doc.grid, snapEnabled: false } });
    const command = createCreateNodeCommand(registry, store, "square", { x: 25, y: 33 });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.bounds.x).toBe(25);
    expect(node.bounds.y).toBe(33);
  });

  it("copies document defaults.strokeWidth into the new node style", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({
      ...doc,
      defaults: { fill: "#e4e4e7", stroke: "#171717", strokeWidth: 3, labelFontSize: 14,
        labelFontFamily: "sans-serif", labelFontWeight: 400, labelColor: "#111827" },
    });
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    expect(store.getDocument().nodes[0]!.style.strokeWidth).toBe(3);
  });

  it("copies document defaults.fill and stroke into the new node style", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({
      ...doc,
      defaults: {
        fill: "#ffcc00",
        stroke: "#0033aa",
        strokeWidth: 3,
        labelFontSize: 14,
        labelFontFamily: "sans-serif",
        labelFontWeight: 400,
        labelColor: "#111827",
      },
    });
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    const style = store.getDocument().nodes[0]!.style;
    expect(style.fill).toBe("#ffcc00");
    expect(style.stroke).toBe("#0033aa");
  });

  it("copies document defaults.labelFontSize into the new node label", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({
      ...doc,
      defaults: { fill: "#e4e4e7", stroke: "#171717", strokeWidth: 3, labelFontSize: 14,
        labelFontFamily: "sans-serif", labelFontWeight: 400, labelColor: "#111827" },
    });
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    expect(store.getDocument().nodes[0]!.label.fontSize).toBe(14);
  });

  it("copies document defaults.labelColor into the new node label", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({
      ...doc,
      defaults: { fill: "#e4e4e7", stroke: "#171717", strokeWidth: 3, labelFontSize: 14,
        labelFontFamily: "sans-serif", labelFontWeight: 400, labelColor: "#ff0000" },
    });
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    expect(store.getDocument().nodes[0]!.label.color).toBe("#ff0000");
  });

  it("copies document defaults.labelFontFamily into the new node label", () => {
    const registry = registryWithShapes();
    const doc = createEmptyDocument();
    const store = new DocumentStore({
      ...doc,
      defaults: {
        fill: "#e4e4e7",
        stroke: "#171717",
        strokeWidth: 3,
        labelFontSize: 14,
        labelFontFamily: "Georgia, serif",
        labelFontWeight: 400,
        labelColor: "#111827",
      },
    });
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    expect(store.getDocument().nodes[0]!.label.fontFamily).toBe("Georgia, serif");
  });

  it("scaleToMajorGrid uses MAJOR_GRID_INTERVAL × effectiveUnit when effective ≠ base", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const effectiveUnit = 32;
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 }, {
      gridUnitPx: effectiveUnit,
    });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    const majorSpan = MAJOR_GRID_INTERVAL * effectiveUnit;
    expect(node.bounds.width).toBeCloseTo(majorSpan, 6);
    expect(node.bounds.height).toBeCloseTo(majorSpan, 6);
  });

  it("snap origin uses the effective gridUnitPx option, not the persisted base unit", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const effectiveUnit = 32;
    const command = createCreateNodeCommand(registry, store, "square", { x: 25, y: 33 }, {
      gridUnitPx: effectiveUnit,
    });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    const legacy = snapPoint({ x: 25, y: 33 }, effectiveUnit);
    expect(node.bounds.x).toBeCloseTo(legacy.x, 6);
    expect(node.bounds.y).toBeCloseTo(legacy.y, 6);
    const aabb = computeTransformOverlayRect(node);
    expect(isRectCornerSnappedToGrid(aabb, effectiveUnit)).toBe(true);
  });
});

describe("Default_Node_Size: dominant dimension spans one major grid", () => {
  const MAJOR_GRID = 6 * 16; // MAJOR_GRID_INTERVAL × default gridUnitPx

  it("scales a square to a full major grid on both axes", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const command = createCreateNodeCommand(registry, store, "square", { x: 0, y: 0 });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.bounds.width).toBeCloseTo(MAJOR_GRID, 6);
    expect(node.bounds.height).toBeCloseTo(MAJOR_GRID, 6);
  });

  it("scales the dominant dimension to a major grid and grid-aligns both axes", () => {
    const registry = registryWithShapes();
    const cases: readonly { typeId: string; width: number; height: number }[] = [
      { typeId: "rectangle", width: 96, height: 64 },
      { typeId: "triangle", width: 96, height: 80 },
      { typeId: "cylinder", width: 80, height: 96 },
    ];
    for (const { typeId, width, height } of cases) {
      const store = new DocumentStore(createEmptyDocument());
      const command = createCreateNodeCommand(registry, store, typeId, { x: 0, y: 0 });
      command.apply(store);
      const bounds = store.getDocument().nodes[0]!.bounds;
      expect(Math.max(bounds.width, bounds.height)).toBeCloseTo(MAJOR_GRID, 6);
      expect(bounds.width).toBeCloseTo(width, 6);
      expect(bounds.height).toBeCloseTo(height, 6);
    }
  });

  it("places every registered mock shape with all bounding-box corners on the grid when snap is on", () => {
    const registry = registryWithShapes();
    const gridUnit = 16;
    for (const typeId of ["square", "rectangle", "diamond", "triangle", "circle", "cylinder"]) {
      const store = new DocumentStore(createEmptyDocument());
      const command = createCreateNodeCommand(registry, store, typeId, { x: 25, y: 33 });
      command.apply(store);
      const aabb = computeTransformOverlayRect(store.getDocument().nodes[0]!);
      expect(isRectCornerSnappedToGrid(aabb, gridUnit)).toBe(true);
    }
  });
});

describe("Property 2: toolbar drop snap", () => {
  it("created node AABB has all corners on the grid", () => {
    const registry = registryWithShapes();
    fc.assert(
      fc.property(
        fc.double({ min: -500, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -500, max: 500, noNaN: true, noDefaultInfinity: true }),
        (x, y) => {
          const store = new DocumentStore(createEmptyDocument());
          const gridUnit = store.getDocument().grid.gridUnitPx;
          const command = createCreateNodeCommand(registry, store, "triangle", { x, y });
          command.apply(store);
          const node = store.getDocument().nodes[0]!;
          const aabb = computeTransformOverlayRect(node);
          expect(isRectCornerSnappedToGrid(aabb, gridUnit)).toBe(true);
        },
      ),
    );
  });
});

function createFrameStubType(): NodeTypeDefinition {
  return {
    typeId: "frame",
    scaleTemplateToMajorGrid: false,
    defaultMajorGridSpan: 5,
    stackBand: "frame",
    supportsRotation: false,
    createDefault: () =>
      createNodeRecord({
        id: asNodeId("frame-placeholder"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 45,
      }),
    getPorts: () => [],
    renderers: stubRenderers(),
  };
}

describe("createCreateNodeCommand frame sizing and z", () => {
  it("sizes five major cells for gridUnit 16 and 32", () => {
    const registry = new DefaultNodeRegistry();
    registry.register(createFrameStubType());

    for (const gridUnit of [16, 32] as const) {
      const store = new DocumentStore(createEmptyDocument());
      const command = createCreateNodeCommand(
        registry,
        store,
        "frame",
        { x: 0, y: 0 },
        { gridUnitPx: gridUnit, snapEnabled: false },
      );
      command.apply(store);
      const expected = 5 * MAJOR_GRID_INTERVAL * gridUnit;
      const node = store.getDocument().nodes[0]!;
      expect(node.bounds.width).toBe(expected);
      expect(node.bounds.height).toBe(expected);
    }
  });

  it("places frame zIndex below an existing non-frame node", () => {
    const registry = new DefaultNodeRegistry();
    registry.register(createFrameStubType());
    registry.register(createMockShapeType("rectangle", 80, 80));
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("shape"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 3,
      }),
    );
    createCreateNodeCommand(registry, store, "frame", { x: 0, y: 0 }, {
      snapEnabled: false,
    }).apply(store);
    const frame = store.getDocument().nodes.find((n) => n.type === "frame")!;
    expect(frame.zIndex).toBeLessThan(3);
  });

  it("forces rotation 0 when supportsRotation is false", () => {
    const registry = new DefaultNodeRegistry();
    registry.register(createFrameStubType());
    const store = new DocumentStore(createEmptyDocument());
    createCreateNodeCommand(registry, store, "frame", { x: 0, y: 0 }, {
      snapEnabled: false,
    }).apply(store);
    expect(store.getDocument().nodes[0]!.rotation).toBe(0);
  });
});

describe("Property 2: Default size is five major cells", () => {
  it("created frame width/height equal 5 × MAJOR × gridUnit after snap", () => {
    const registry = new DefaultNodeRegistry();
    registry.register(createFrameStubType());
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 64 }), (gridUnit) => {
        const store = new DocumentStore(createEmptyDocument());
        createCreateNodeCommand(registry, store, "frame", { x: 0, y: 0 }, {
          gridUnitPx: gridUnit,
          snapEnabled: false,
        }).apply(store);
        const expected = 5 * MAJOR_GRID_INTERVAL * gridUnit;
        const node = store.getDocument().nodes[0]!;
        expect(node.bounds.width).toBe(expected);
        expect(node.bounds.height).toBe(expected);
      }),
      { numRuns: 30 },
    );
  });
});
