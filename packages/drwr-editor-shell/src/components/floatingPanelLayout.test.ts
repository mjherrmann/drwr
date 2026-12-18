// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  clampPanelPosition,
  defaultStackedRightLayout,
  findBestSnap,
  panelSizeForState,
  panelsOverlap,
  resolveAttachedLayout,
  resolveStackedLayouts,
  separateOverlappingPanels,
  snapToWall,
  withHorizontalEdgeInset,
  wouldCreateStackCycle,
  FLOATING_PANEL_MARGIN_PX,
  FLOATING_PANEL_STACK_GAP_PX,
  FLOATING_PANEL_WIDTH_PX,
  FLOATING_PANEL_WALL_TAB_PX,
} from "./floatingPanelLayout";

const HOST = { width: 800, height: 600 };
const PANEL = { width: FLOATING_PANEL_WIDTH_PX, height: 80 };

describe("clampPanelPosition", () => {
  it("keeps the panel inside the host margins", () => {
    expect(clampPanelPosition(-40, -20, PANEL, HOST)).toEqual({
      x: FLOATING_PANEL_MARGIN_PX,
      y: FLOATING_PANEL_MARGIN_PX,
    });
    expect(clampPanelPosition(900, 700, PANEL, HOST)).toEqual({
      x: HOST.width - PANEL.width - FLOATING_PANEL_MARGIN_PX,
      y: HOST.height - PANEL.height - FLOATING_PANEL_MARGIN_PX,
    });
  });
});

describe("snapToWall", () => {
  it("snaps to the right wall when near the right edge", () => {
    const nearRight = HOST.width - PANEL.width - FLOATING_PANEL_MARGIN_PX - 8;
    const result = snapToWall(nearRight, 100, PANEL, HOST);
    expect(result.wall).toBe("right");
    expect(result.x).toBe(HOST.width - PANEL.width - FLOATING_PANEL_MARGIN_PX);
  });

  it("stays floating when away from all walls", () => {
    const result = snapToWall(300, 200, PANEL, HOST);
    expect(result.wall).toBeNull();
    expect(result.x).toBe(300);
    expect(result.y).toBe(200);
  });
});

describe("resolveAttachedLayout", () => {
  it("re-pins a right-wall panel after host width change", () => {
    const layout = {
      x: 600,
      y: 40,
      wall: "right" as const,
      collapsed: false,
      stack: null,
      rightInset: null,
    };
    const next = resolveAttachedLayout(layout, PANEL, { width: 1000, height: 600 });
    expect(next.wall).toBe("right");
    expect(next.x).toBe(1000 - PANEL.width - FLOATING_PANEL_MARGIN_PX);
  });

  it("keeps top-wall panels at a stable inset from the right across host width changes", () => {
    const rightInset = 40;
    const layout = withHorizontalEdgeInset(
      {
        x: HOST.width - PANEL.width - rightInset,
        y: FLOATING_PANEL_MARGIN_PX,
        wall: "top",
        collapsed: false,
        stack: null,
        rightInset: null,
      },
      PANEL,
      HOST,
    );
    expect(layout.rightInset).toBe(rightInset);

    const shrunk = resolveAttachedLayout(layout, PANEL, { width: 500, height: 600 });
    expect(shrunk.rightInset).toBe(rightInset);
    expect(shrunk.x).toBe(500 - PANEL.width - rightInset);

    const grown = resolveAttachedLayout(shrunk, PANEL, { width: 1000, height: 600 });
    expect(grown.rightInset).toBe(rightInset);
    expect(grown.x).toBe(1000 - PANEL.width - rightInset);
  });

  it("preserves top-wall rightInset when the host is too narrow and x must clamp", () => {
    const rightInset = 12;
    const layout = {
      x: 628,
      y: FLOATING_PANEL_MARGIN_PX,
      wall: "top" as const,
      collapsed: false,
      stack: null,
      rightInset,
    };
    const tiny = resolveAttachedLayout(layout, PANEL, { width: 120, height: 600 });
    expect(tiny.rightInset).toBe(rightInset);
    expect(tiny.x).toBe(FLOATING_PANEL_MARGIN_PX);

    const restored = resolveAttachedLayout(tiny, PANEL, HOST);
    expect(restored.rightInset).toBe(rightInset);
    expect(restored.x).toBe(HOST.width - PANEL.width - rightInset);
  });
});

describe("panelSizeForState", () => {
  it("collapses floating panels to a heading strip at least as wide as the card", () => {
    const size = panelSizeForState(true, null, PANEL, "Style");
    expect(size.height).toBe(FLOATING_PANEL_WALL_TAB_PX);
    expect(size.width).toBeGreaterThanOrEqual(PANEL.width);
  });

  it("keeps upright strip sizing when collapsed on left/right walls", () => {
    const right = panelSizeForState(true, "right", { width: 160, height: 40 }, "Connector");
    const left = panelSizeForState(true, "left", { width: 160, height: 40 }, "Style");
    expect(right.height).toBe(FLOATING_PANEL_WALL_TAB_PX);
    expect(left.height).toBe(FLOATING_PANEL_WALL_TAB_PX);
    expect(right.width).toBeGreaterThanOrEqual(160);
    expect(left.width).toBeGreaterThanOrEqual(160);
  });
});

describe("defaultStackedRightLayout", () => {
  it("stacks panels down the right edge as floating (upright collapse)", () => {
    const a = defaultStackedRightLayout(0, HOST);
    const b = defaultStackedRightLayout(1, HOST);
    const c = defaultStackedRightLayout(2, HOST);
    expect(a.wall).toBeNull();
    expect(b.wall).toBeNull();
    expect(b.y).toBeGreaterThan(a.y);
    expect(c.y).toBeGreaterThan(b.y);
    expect(a.x).toBe(HOST.width - FLOATING_PANEL_WIDTH_PX - FLOATING_PANEL_MARGIN_PX);
    expect(b.y).toBeGreaterThanOrEqual(a.y + 140);
    expect(a.rightInset).toBeNull();
  });
});

describe("resolveStackedLayouts", () => {
  it("places a below-stack child under its peer and shifts when peer height changes", () => {
    const style = {
      id: "style",
      layout: {
        x: 628,
        y: 12,
        wall: null,
        collapsed: false,
        stack: null,
        rightInset: null,
      },
      size: { width: 160, height: 120 },
    };
    const label = {
      id: "label",
      layout: {
        x: 0,
        y: 0,
        wall: null,
        collapsed: false,
        stack: { peerId: "style", side: "below" as const },
        rightInset: null,
      },
      size: { width: 160, height: 100 },
    };
    const placed = resolveStackedLayouts([style, label], HOST);
    const nextLabel = placed.find((p) => p.id === "label")!;
    expect(nextLabel.layout.y).toBe(12 + 120 + FLOATING_PANEL_STACK_GAP_PX);
    expect(nextLabel.layout.x).toBe(628);

    const collapsedStyle = {
      ...style,
      size: { width: 160, height: 28 },
    };
    const afterCollapse = resolveStackedLayouts([collapsedStyle, label], HOST);
    const shifted = afterCollapse.find((p) => p.id === "label")!;
    expect(shifted.layout.y).toBe(12 + 28 + FLOATING_PANEL_STACK_GAP_PX);
  });
});

describe("findBestSnap", () => {
  it("snaps below a peer and returns a labeled guide", () => {
    const peer = {
      id: "style",
      layout: {
        x: 628,
        y: 12,
        wall: null,
        collapsed: false,
        stack: null,
        rightInset: null,
      },
      size: { width: 160, height: 120 },
    };
    const targetY = 12 + 120 + FLOATING_PANEL_STACK_GAP_PX;
    const snap = findBestSnap(
      "label",
      628,
      targetY + 6,
      PANEL,
      [peer],
      HOST,
      { style: "Style" },
    );
    expect(snap.stack).toEqual({ peerId: "style", side: "below" });
    expect(snap.guide?.kind).toBe("peer");
    expect(snap.guide?.label).toBe("Style · bottom");
    expect(snap.y).toBe(targetY);
  });

  it("rejects cyclic peer snaps", () => {
    expect(
      wouldCreateStackCycle(
        [
          {
            id: "style",
            layout: {
              x: 0,
              y: 0,
              wall: null,
              collapsed: false,
              stack: null,
              rightInset: null,
            },
            size: PANEL,
          },
          {
            id: "label",
            layout: {
              x: 0,
              y: 0,
              wall: null,
              collapsed: false,
              stack: { peerId: "style", side: "below" },
              rightInset: null,
            },
            size: PANEL,
          },
        ],
        "style",
        "label",
      ),
    ).toBe(true);
  });
});

describe("separateOverlappingPanels", () => {
  it("pushes a second right-wall panel below the first", () => {
    const separated = separateOverlappingPanels(
      [
        {
          id: "style",
          layout: {
            x: 628,
            y: 12,
            wall: "right",
            collapsed: false,
            stack: null,
            rightInset: null,
          },
          size: { width: 160, height: 120 },
        },
        {
          id: "label",
          layout: {
            x: 628,
            y: 40,
            wall: "right",
            collapsed: false,
            stack: null,
            rightInset: null,
          },
          size: { width: 160, height: 120 },
        },
      ],
      HOST,
      { anchoredId: "style" },
    );
    const style = separated.find((p) => p.id === "style")!;
    const label = separated.find((p) => p.id === "label")!;
    expect(style.layout.y).toBe(12);
    expect(label.layout.y).toBeGreaterThanOrEqual(style.layout.y + 120);
    expect(
      panelsOverlap(
        { x: style.layout.x, y: style.layout.y, width: style.size.width, height: style.size.height },
        { x: label.layout.x, y: label.layout.y, width: label.size.width, height: label.size.height },
      ),
    ).toBe(false);
  });

  it("keeps stacked partners gap-aligned instead of shoving them apart", () => {
    const separated = separateOverlappingPanels(
      [
        {
          id: "style",
          layout: {
            x: 628,
            y: 12,
            wall: null,
            collapsed: false,
            stack: null,
            rightInset: null,
          },
          size: { width: 160, height: 120 },
        },
        {
          id: "label",
          layout: {
            x: 628,
            y: 20,
            wall: null,
            collapsed: false,
            stack: { peerId: "style", side: "below" },
            rightInset: null,
          },
          size: { width: 160, height: 100 },
        },
      ],
      HOST,
      { anchoredId: "style" },
    );
    const label = separated.find((p) => p.id === "label")!;
    expect(label.layout.stack).toEqual({ peerId: "style", side: "below" });
    expect(label.layout.y).toBe(12 + 120 + FLOATING_PANEL_STACK_GAP_PX);
  });
});
