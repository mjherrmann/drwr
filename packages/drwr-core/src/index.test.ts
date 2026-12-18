import { describe, expect, it } from "vitest";

import {
  DRWR_CORE_VERSION,
  DiagramEngine,
  DocumentStore,
  SNAP_THRESHOLD_SCREEN_PX,
  adaptivePerimeterPorts,
  computeAlignmentSnap,
  computeNodeAlignmentSnap,
  createEmptyDocument,
  createTestRectNodeType,
  encodeParametricPortId,
  PORT_COINCIDENCE_EPSILON,
  resolvePortDefinition,
  unionTransformOverlayAabb,
  type AlignmentSnapResult,
  type SnapGuide,
} from "./index";

describe("@drwr/core public barrel", () => {
  it("exports a version string", () => {
    expect(typeof DRWR_CORE_VERSION).toBe("string");
  });

  it("re-exports the document store and factories as named exports", () => {
    const store = new DocumentStore(createEmptyDocument());
    expect(store.getDocument().nodes).toHaveLength(0);
  });

  it("re-exports the engine and render helpers", () => {
    const engine = new DiagramEngine();
    expect(engine.canUndo()).toBe(false);
    expect(createTestRectNodeType().typeId).toBe("platform.testRect");
  });

  it("re-exports snap guides math and threshold", () => {
    expect(SNAP_THRESHOLD_SCREEN_PX).toBe(6);
    expect(typeof computeAlignmentSnap).toBe("function");
    expect(typeof computeNodeAlignmentSnap).toBe("function");
    expect(typeof unionTransformOverlayAabb).toBe("function");
    const result: AlignmentSnapResult = computeAlignmentSnap({
      subjectAabb: { x: 1, y: 2, width: 10, height: 10 },
      peerAabbs: [],
      gridUnit: 0,
      thresholdWorld: 0,
    });
    const guides: readonly SnapGuide[] = result.guides;
    expect(guides).toEqual([]);
  });

  it("re-exports adaptive perimeter port helpers", () => {
    expect(typeof adaptivePerimeterPorts).toBe("function");
    expect(typeof resolvePortDefinition).toBe("function");
    expect(typeof encodeParametricPortId).toBe("function");
    expect(PORT_COINCIDENCE_EPSILON).toBe(1e-6);
  });
});
