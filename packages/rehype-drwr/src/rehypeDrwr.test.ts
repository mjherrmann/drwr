import { describe, expect, it } from "vitest";
import type { Element, Root } from "hast";

import { rehypeDrwr } from "./rehypeDrwr";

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

function preCode(lang: string, value: string): Element {
  return {
    type: "element",
    tagName: "pre",
    properties: {},
    children: [
      {
        type: "element",
        tagName: "code",
        properties: { className: [`language-${lang}`] },
        children: [{ type: "text", value }],
      },
    ],
  };
}

describe("rehypeDrwr", () => {
  it("replaces language-drwr pre/code with a figure containing svg", () => {
    const tree: Root = {
      type: "root",
      children: [preCode("drwr", MINIMAL_JSON)],
    };

    rehypeDrwr()(tree);

    const child = tree.children[0] as Element;
    expect(child.type).toBe("element");
    expect(child.tagName).toBe("figure");
    expect(child.properties?.className).toEqual(["drwr-diagram"]);
    const svg = child.children.find(
      (c): c is Element => c.type === "element" && c.tagName === "svg",
    );
    expect(svg).toBeDefined();
  });

  it("leaves other languages untouched", () => {
    const block = preCode("js", "console.log(1)");
    const tree: Root = { type: "root", children: [block] };

    rehypeDrwr()(tree);

    expect(tree.children[0]).toBe(block);
    expect((tree.children[0] as Element).tagName).toBe("pre");
  });
});
