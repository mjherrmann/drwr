import { describe, expect, it, afterEach } from "vitest";

import { DiagramEngine } from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import {
  beginPalettePointerPlace,
  commitPalettePointerPlace,
  endPalettePointerPlace,
  findDiagramDropHost,
  updatePalettePointerPreview,
  usesPalettePointerPlace,
} from "./palettePointerPlace";
import { getDragTypeId } from "./dropUtils";

describe("palettePointerPlace", () => {
  afterEach(() => {
    endPalettePointerPlace();
    document.body.replaceChildren();
  });

  it("uses pointer place for touch and pen, not mouse", () => {
    expect(usesPalettePointerPlace("touch")).toBe(true);
    expect(usesPalettePointerPlace("pen")).toBe(true);
    expect(usesPalettePointerPlace("mouse")).toBe(false);
  });

  it("sets drag type id and html class while placing", () => {
    beginPalettePointerPlace("square");
    expect(document.documentElement.classList.contains("palette-pointer-placing")).toBe(
      true,
    );
    expect(
      getDragTypeId({
        types: [],
        getData: () => "",
      } as unknown as DataTransfer),
    ).toBe("square");
    endPalettePointerPlace();
    expect(document.documentElement.classList.contains("palette-pointer-placing")).toBe(
      false,
    );
  });

  it("places a shape when released over the diagram drop host", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    const host = document.createElement("div");
    host.setAttribute("data-testid", "diagram-drop-host");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
    document.body.appendChild(host);

    expect(findDiagramDropHost()).toBe(host);

    beginPalettePointerPlace("square");
    updatePalettePointerPreview(engine, "square", 100, 80);
    expect(engine.getPlacementPreview()).not.toBeNull();

    const placed = await commitPalettePointerPlace(engine, "square", 100, 80);
    expect(placed).toBe(true);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.getPlacementPreview()).toBeNull();
  });
});
