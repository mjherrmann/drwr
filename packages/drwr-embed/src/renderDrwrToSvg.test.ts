import { describe, expect, it } from "vitest";

import { ensureDom } from "./ensureDom";
import {
  isDrwrFenceLang,
  renderDrwrToSvg,
  tryRenderDrwrToSvg,
} from "./renderDrwrToSvg";
import { MINIMAL_RECTANGLE_DOCUMENT, MINIMAL_RECTANGLE_JSON } from "./testFixtures";

describe("ensureDom", () => {
  it("installs document and XMLSerializer in Node", () => {
    ensureDom();
    expect(typeof document).toBe("object");
    expect(typeof XMLSerializer).toBe("function");
    expect(() => ensureDom()).not.toThrow();
  });
});

describe("renderDrwrToSvg", () => {
  it("renders a minimal rectangle document to SVG with viewBox", () => {
    const svg = renderDrwrToSvg(MINIMAL_RECTANGLE_JSON);
    expect(svg).toContain("<svg");
    expect(svg).toContain("viewBox=");
    expect(svg.toLowerCase()).toContain("svg");
  });

  it("accepts a SerializedDiagramDocument object", () => {
    const svg = renderDrwrToSvg(MINIMAL_RECTANGLE_DOCUMENT);
    expect(svg).toContain("<svg");
  });

  it("tryRender returns ok for valid JSON", () => {
    const result = tryRenderDrwrToSvg(MINIMAL_RECTANGLE_JSON);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.svg).toContain("<svg");
    }
  });

  it("tryRender returns error for bad JSON", () => {
    const result = tryRenderDrwrToSvg("{ not json");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Invalid drwr JSON/i);
    }
  });

  it("tryRender returns error for unknown shape type", () => {
    const bad = {
      ...MINIMAL_RECTANGLE_DOCUMENT,
      nodes: [
        {
          ...MINIMAL_RECTANGLE_DOCUMENT.nodes[0]!,
          type: "not-a-real-shape",
        },
      ],
    };
    const result = tryRenderDrwrToSvg(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.length).toBeGreaterThan(0);
    }
  });
});

describe("isDrwrFenceLang", () => {
  it("accepts drwr and drwr.json", () => {
    expect(isDrwrFenceLang("drwr")).toBe(true);
    expect(isDrwrFenceLang("drwr.json")).toBe(true);
    expect(isDrwrFenceLang("DRWR")).toBe(true);
    expect(isDrwrFenceLang("js")).toBe(false);
    expect(isDrwrFenceLang(null)).toBe(false);
  });
});
