// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DrwrDiagram } from "./DrwrDiagram";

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

describe("DrwrDiagram", () => {
  it("renders a figure with inline svg for valid source", () => {
    const { container } = render(<DrwrDiagram source={MINIMAL_JSON} />);
    const figure = container.querySelector("figure.drwr-diagram");
    expect(figure).not.toBeNull();
    expect(figure?.querySelector("svg")).not.toBeNull();
  });

  it("renders an error pre for invalid JSON", () => {
    const { container } = render(<DrwrDiagram source="{ bad" />);
    const pre = container.querySelector("pre.drwr-error");
    expect(pre).not.toBeNull();
    expect(pre?.textContent ?? "").toMatch(/Invalid drwr JSON/i);
  });
});
