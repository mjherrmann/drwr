/**
 * Unit tests for template multi-object palette preview.
 */

// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { DefaultNodeRegistry } from "../plugins";
import type { TemplateSnapshot } from "../persistence/templates/types";
import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { renderTemplatePreviewSvg } from "./TemplatePreview";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";

function makeRegistry() {
  const registry = new DefaultNodeRegistry();
  registry.register(createTestRectNodeType());
  return registry;
}

function snapshotOf(
  nodes: Parameters<typeof createNodeRecord>[0][],
): TemplateSnapshot {
  const records = nodes.map((partial) => createNodeRecord(partial));
  return {
    nodes: records.map((node) => ({ node, adapterPayload: {} })),
    connectors: [],
    groups: [],
    topLayerRefs: records.map((node) => ({ kind: "node" as const, id: node.id })),
  };
}

describe("renderTemplatePreviewSvg", () => {
  it("returns null for an empty snapshot", () => {
    const svg = renderTemplatePreviewSvg(makeRegistry(), document, {
      nodes: [],
      connectors: [],
      groups: [],
      topLayerRefs: [],
    });
    expect(svg).toBeNull();
  });

  it("draws actual node geometry for each snapshot member", () => {
    const registry = makeRegistry();
    const snapshot = snapshotOf([
      {
        id: asNodeId("a"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
        style: {
          fill: "#ff0000",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
      {
        id: asNodeId("b"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 40, y: 10, width: 20, height: 20 },
        style: {
          fill: "#00ff00",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
    ]);

    const svg = renderTemplatePreviewSvg(registry, document, snapshot);
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("data-preview-kind")).toBe("template");
    expect(svg!.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");

    const rects = svg!.querySelectorAll("rect");
    expect(rects.length).toBeGreaterThanOrEqual(2);
    const fills = [...rects].map((rect) => rect.getAttribute("fill"));
    expect(fills).toContain("#ff0000");
    expect(fills).toContain("#00ff00");

    const viewBox = svg!.getAttribute("viewBox")!;
    const parts = viewBox.split(/\s+/).map(Number);
    expect(parts[2]).toBeGreaterThan(20);
    expect(parts[3]).toBeGreaterThan(20);
  });

  it("draws fallback geometry for unregistered types instead of returning null", () => {
    const registry = makeRegistry();
    const snapshot = snapshotOf([
      {
        id: asNodeId("ghost"),
        type: "not-registered",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      },
    ]);
    const svg = renderTemplatePreviewSvg(registry, document, snapshot);
    expect(svg).not.toBeNull();
    expect(svg!.querySelectorAll("rect").length).toBeGreaterThanOrEqual(1);
  });

  it("omits node label text from palette thumbs", () => {
    const registry = makeRegistry();
    const snapshot = snapshotOf([
      {
        id: asNodeId("labeled"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 40, height: 20 },
        label: { text: "Template 3" },
      },
    ]);
    const svg = renderTemplatePreviewSvg(registry, document, snapshot);
    expect(svg).not.toBeNull();
    expect(svg!.textContent ?? "").not.toContain("Template 3");
  });

  it("regenerates an independent icon per snapshot (no shared local-id bleed)", () => {
    const registry = makeRegistry();
    const three = snapshotOf([
      {
        id: asNodeId("tmpl_snap_1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
        style: {
          fill: "#ff0000",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
      {
        id: asNodeId("tmpl_snap_2"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 30, y: 0, width: 20, height: 20 },
        style: {
          fill: "#00ff00",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
      {
        id: asNodeId("tmpl_snap_3"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 60, y: 0, width: 20, height: 20 },
        style: {
          fill: "#0000ff",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
    ]);
    const two = snapshotOf([
      {
        id: asNodeId("tmpl_snap_1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
        style: {
          fill: "#ff0000",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
      {
        id: asNodeId("tmpl_snap_2"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 30, y: 0, width: 20, height: 20 },
        style: {
          fill: "#00ff00",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      },
    ]);

    const svgThree = renderTemplatePreviewSvg(registry, document, three);
    const svgTwo = renderTemplatePreviewSvg(registry, document, two);
    expect(svgThree!.querySelectorAll("[data-node-id]")).toHaveLength(3);
    expect(svgTwo!.querySelectorAll("[data-node-id]")).toHaveLength(2);
    const twoIds = [...svgTwo!.querySelectorAll("[data-node-id]")].map((el) =>
      el.getAttribute("data-node-id"),
    );
    expect(twoIds.every((id) => id?.startsWith("preview_"))).toBe(true);
    expect(new Set(twoIds).size).toBe(2);
  });
});
