import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  DocumentStore,
  computeTransformOverlayRect,
  createEmptyDocument,
  isRectCornerSnappedToGrid,
  snapPoint,
  MAJOR_GRID_INTERVAL,
} from "@drwr/core";

import { createCreateNodeCommand } from "./createNode";
import { createBasicShapeNodeTypes } from "../shapes";
import { DefaultNodeRegistry } from "@drwr/core";

function registryWithShapes(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of createBasicShapeNodeTypes()) {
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
      { typeId: "parallelogram", width: 96, height: 64 },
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

  it("places every basic shape with all bounding-box corners on the grid when snap is on", () => {
    const registry = registryWithShapes();
    const gridUnit = 16;
    for (const typeId of [
      "square",
      "rectangle",
      "diamond",
      "parallelogram",
      "triangle",
      "pentagon",
      "hexagon",
      "octagon",
      "circle",
      "cylinder",
      "stickman",
      "postit",
      "text",
    ]) {
      const store = new DocumentStore(createEmptyDocument());
      const command = createCreateNodeCommand(registry, store, typeId, { x: 25, y: 33 });
      command.apply(store);
      const aabb = computeTransformOverlayRect(store.getDocument().nodes[0]!);
      expect(isRectCornerSnappedToGrid(aabb, gridUnit)).toBe(true);
    }
  });

  it("keeps postit template fill instead of document style defaults", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const command = createCreateNodeCommand(registry, store, "postit", { x: 0, y: 0 });
    command.apply(store);
    expect(store.getDocument().nodes[0]!.style.fill).toBe("#fde68a");
  });

  it("keeps text transparent opacities instead of document style defaults", () => {
    const registry = registryWithShapes();
    const store = new DocumentStore(createEmptyDocument());
    const command = createCreateNodeCommand(registry, store, "text", { x: 0, y: 0 });
    command.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.style.fill).toBe("#ffffff");
    expect(node.style.fillOpacity).toBe(0);
    expect(node.style.strokeOpacity).toBe(0);
    expect(node.label.text).toBe("Text");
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
