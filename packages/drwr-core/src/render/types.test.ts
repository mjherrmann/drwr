import { describe, expect, it } from "vitest";

import type { NodeRecord } from "../types";
import type {
  SceneRenderContext,
  SnapGuidesRenderContext,
  TransformOverlayRenderContext,
} from "./types";

describe("SceneRenderContext transformOverlay contract", () => {
  it("accepts an optional transformOverlay field", () => {
    const overlay: TransformOverlayRenderContext = {
      rect: { x: 0, y: 0, width: 100, height: 60 },
      snapped: true,
    };
    const ctx = {
      document: {} as SceneRenderContext["document"],
      nodeRegistry: {} as SceneRenderContext["nodeRegistry"],
      connectorRegistry: {} as SceneRenderContext["connectorRegistry"],
      transformOverlay: overlay,
    } satisfies SceneRenderContext;
    expect(ctx.transformOverlay).toEqual(overlay);
  });

  it("allows transformOverlay to be omitted", () => {
    const ctx: SceneRenderContext = {
      document: {} as SceneRenderContext["document"],
      nodeRegistry: {} as SceneRenderContext["nodeRegistry"],
      connectorRegistry: {} as SceneRenderContext["connectorRegistry"],
    };
    expect(ctx.transformOverlay).toBeUndefined();
  });

  it("accepts an optional placementGhost field", () => {
    const ghost = { id: "preview" } as unknown as NodeRecord;
    const ctx = {
      document: {} as SceneRenderContext["document"],
      nodeRegistry: {} as SceneRenderContext["nodeRegistry"],
      connectorRegistry: {} as SceneRenderContext["connectorRegistry"],
      placementGhost: ghost,
    } satisfies SceneRenderContext;
    expect(ctx.placementGhost).toBe(ghost);
  });
});

describe("SceneRenderContext snapGuides contract", () => {
  it("accepts an optional snapGuides field", () => {
    const snapGuides: SnapGuidesRenderContext = {
      guides: [
        { kind: "grid", axis: "x", position: 64 },
        { kind: "center", axis: "y", position: 120.5 },
      ],
    };
    const ctx = {
      document: {} as SceneRenderContext["document"],
      nodeRegistry: {} as SceneRenderContext["nodeRegistry"],
      connectorRegistry: {} as SceneRenderContext["connectorRegistry"],
      snapGuides,
    } satisfies SceneRenderContext;
    expect(ctx.snapGuides).toEqual(snapGuides);
  });

  it("allows snapGuides to be omitted", () => {
    const ctx: SceneRenderContext = {
      document: {} as SceneRenderContext["document"],
      nodeRegistry: {} as SceneRenderContext["nodeRegistry"],
      connectorRegistry: {} as SceneRenderContext["connectorRegistry"],
    };
    expect(ctx.snapGuides).toBeUndefined();
  });
});
