import { describe, expect, it } from "vitest";
import type { Code, Html, Root } from "mdast";

import { remarkDrwr } from "./remarkDrwr";

const MINIMAL_JSON = JSON.stringify({
  id: "doc-1",
  name: "Test",
  version: 1,
  viewport: { panX: 0, panY: 0, zoom: 1 },
  grid: { gridUnitPx: 16, snapEnabled: true },
  nodes: [
    {
      id: "n1",
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 120, height: 80 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: {
        fill: "#e4e4e7",
        stroke: "#171717",
        strokeWidth: 1,
        strokeDasharray: "solid",
        fillOpacity: 1,
        strokeOpacity: 1,
      },
      label: { text: "A" },
      payload: { width: 120, height: 80 },
    },
  ],
  connectors: [],
});

describe("remarkDrwr", () => {
  it("replaces drwr fences with figure HTML containing svg", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "drwr",
          value: MINIMAL_JSON,
        },
      ],
    };

    remarkDrwr()(tree);

    const child = tree.children[0] as Html;
    expect(child.type).toBe("html");
    expect(child.value).toContain('class="drwr-diagram"');
    expect(child.value).toContain("<svg");
  });

  it("leaves non-drwr fences untouched", () => {
    const code: Code = { type: "code", lang: "js", value: "console.log(1)" };
    const tree: Root = { type: "root", children: [code] };

    remarkDrwr()(tree);

    expect(tree.children[0]).toBe(code);
    expect((tree.children[0] as Code).type).toBe("code");
  });

  it("emits drwr-error HTML for invalid JSON", () => {
    const tree: Root = {
      type: "root",
      children: [{ type: "code", lang: "drwr", value: "{ bad" }],
    };

    remarkDrwr()(tree);

    const child = tree.children[0] as Html;
    expect(child.type).toBe("html");
    expect(child.value).toContain('class="drwr-error"');
  });
});
