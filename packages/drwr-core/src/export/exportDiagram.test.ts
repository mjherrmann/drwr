// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { computeExportBounds } from "./computeExportBounds";
import { exportDiagramPng, exportDiagramRaster } from "./exportDiagramRaster";
import { exportDiagramSvg } from "./exportDiagramSvg";
import { createExportTestEngine } from "./testFixtures";
import { DEFAULT_EXPORT_PIXEL_RATIO } from "./types";

function viewBoxFromXml(xml: string): string {
  const match = xml.match(/viewBox="([^"]+)"/);
  if (match === null) {
    throw new Error(`viewBox not found in export XML: ${xml.slice(0, 200)}`);
  }
  return match[1]!;
}

describe("exportDiagramSvg", () => {
  it("returns non-empty XML with viewBox and dimensions matching export bounds", () => {
    const { engine } = createExportTestEngine();
    const bounds = computeExportBounds(engine, "full");
    const xml = exportDiagramSvg(engine, { scope: "full" });

    expect(xml.length).toBeGreaterThan(0);
    expect(xml).toContain("<svg");
    expect(xml).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(viewBoxFromXml(xml)).toBe(
      `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
    );
    expect(Number(xml.match(/width="([^"]+)"/)?.[1])).toBe(bounds.width);
    expect(Number(xml.match(/height="([^"]+)"/)?.[1])).toBe(bounds.height);

    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
  });

  it("selection export omits unselected node elements", () => {
    const { engine, n2 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n2.id], connectorIds: [], groupIds: [] });
    const xml = exportDiagramSvg(engine, { scope: "selection" });
    expect(xml).toContain('data-node-id="n2"');
    expect(xml).not.toContain('data-node-id="n1"');
    expect(xml).not.toContain('data-node-id="n3"');
  });

  it("does not include grid lines", () => {
    const { engine } = createExportTestEngine();
    const xml = exportDiagramSvg(engine, { scope: "full" });
    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    expect(doc.querySelector("[data-grid-root] line")).toBeNull();
  });

  it("omits a background rect when backgroundColor is unset", () => {
    const { engine } = createExportTestEngine();
    const xml = exportDiagramSvg(engine, { scope: "full" });
    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    expect(doc.querySelector("[data-export-background]")).toBeNull();
  });

  it("inserts a background rect matching export bounds when backgroundColor is set", () => {
    const { engine } = createExportTestEngine();
    const bounds = computeExportBounds(engine, "full");
    const xml = exportDiagramSvg(engine, { scope: "full", backgroundColor: "#ffffff" });
    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    const rect = doc.querySelector("[data-export-background]");
    expect(rect).not.toBeNull();
    expect(rect?.getAttribute("fill")).toBe("#ffffff");
    expect(Number(rect?.getAttribute("x"))).toBe(bounds.x);
    expect(Number(rect?.getAttribute("y"))).toBe(bounds.y);
    expect(Number(rect?.getAttribute("width"))).toBe(bounds.width);
    expect(Number(rect?.getAttribute("height"))).toBe(bounds.height);
    expect(rect?.previousSibling).toBeNull();
  });
});

describe("exportDiagramPng", () => {
  it("returns a non-empty PNG blob sized to bounds × pixelRatio", async () => {
    const { engine } = createExportTestEngine();
    const bounds = computeExportBounds(engine, "full");
    const pixelRatio = DEFAULT_EXPORT_PIXEL_RATIO;
    const expectedWidth = Math.ceil(bounds.width * pixelRatio);
    const expectedHeight = Math.ceil(bounds.height * pixelRatio);

    let toBlobCanvas: HTMLCanvasElement | null = null;
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        // Track per-canvas dimensions so we assert the toBlob target was sized,
        // not a different canvas that mount/resize might have touched.
        let width = 0;
        let height = 0;
        Object.defineProperty(canvas, "width", {
          configurable: true,
          get: () => width,
          set: (value: number) => {
            width = value;
          },
        });
        Object.defineProperty(canvas, "height", {
          configurable: true,
          get: () => height,
          set: (value: number) => {
            height = value;
          },
        });
        canvas.getContext = vi.fn(() => {
          const record =
            (op: string) =>
            (...args: unknown[]): void => {
              void op;
              void args;
            };
          return {
            setTransform: record("setTransform"),
            clearRect: record("clearRect"),
            save: record("save"),
            restore: record("restore"),
            translate: record("translate"),
            rotate: record("rotate"),
            scale: record("scale"),
            beginPath: record("beginPath"),
            stroke: record("stroke"),
            moveTo: record("moveTo"),
            lineTo: record("lineTo"),
            fillRect: record("fillRect"),
            strokeRect: record("strokeRect"),
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 1,
          } as unknown as CanvasRenderingContext2D;
        }) as unknown as typeof canvas.getContext;
        canvas.toBlob = vi.fn((callback: BlobCallback) => {
          toBlobCanvas = canvas;
          callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
        }) as typeof canvas.toBlob;
      }
      return el;
    });

    const blob = await exportDiagramPng(engine, { scope: "full", pixelRatio });
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe("image/png");
    expect(toBlobCanvas).not.toBeNull();
    expect(toBlobCanvas!.width).toBe(expectedWidth);
    expect(toBlobCanvas!.height).toBe(expectedHeight);

    vi.restoreAllMocks();
  });

  it("paints the background behind content when backgroundColor is set", async () => {
    const { engine } = createExportTestEngine();
    const ops: Array<{ op: string; args: unknown[] }> = [];

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        let width = 0;
        let height = 0;
        Object.defineProperty(canvas, "width", {
          configurable: true,
          get: () => width,
          set: (value: number) => {
            width = value;
          },
        });
        Object.defineProperty(canvas, "height", {
          configurable: true,
          get: () => height,
          set: (value: number) => {
            height = value;
          },
        });
        canvas.getContext = vi.fn(() => {
          const context = {
            setTransform: (...args: unknown[]) => ops.push({ op: "setTransform", args }),
            clearRect: (...args: unknown[]) => ops.push({ op: "clearRect", args }),
            save: () => ops.push({ op: "save", args: [] }),
            restore: () => ops.push({ op: "restore", args: [] }),
            translate: () => undefined,
            rotate: () => undefined,
            scale: () => undefined,
            beginPath: () => undefined,
            stroke: () => undefined,
            moveTo: () => undefined,
            lineTo: () => undefined,
            fillRect: (...args: unknown[]) =>
              ops.push({
                op: "fillRect",
                args: [...args, context.globalCompositeOperation, context.fillStyle],
              }),
            strokeRect: () => undefined,
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 1,
            globalCompositeOperation: "source-over",
          };
          return context as unknown as CanvasRenderingContext2D;
        }) as unknown as typeof canvas.getContext;
        canvas.toBlob = vi.fn((callback: BlobCallback) => {
          callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
        }) as typeof canvas.toBlob;
      }
      return el;
    });

    await exportDiagramPng(engine, { scope: "full", backgroundColor: "#abcdef" });

    const backgroundFill = ops.find(
      (entry) =>
        entry.op === "fillRect" &&
        entry.args[4] === "destination-over" &&
        entry.args[5] === "#abcdef",
    );
    expect(backgroundFill).toBeDefined();

    vi.restoreAllMocks();
  });

  it("encodes JPEG with white background when none is provided", async () => {
    const { engine } = createExportTestEngine();
    const ops: Array<{ op: string; args: unknown[] }> = [];
    let toBlobType: string | undefined;
    let toBlobQuality: number | undefined;

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        Object.defineProperty(canvas, "width", { configurable: true, writable: true, value: 0 });
        Object.defineProperty(canvas, "height", { configurable: true, writable: true, value: 0 });
        canvas.getContext = vi.fn(() => {
          const context = {
            setTransform: () => undefined,
            clearRect: () => undefined,
            save: () => undefined,
            restore: () => undefined,
            translate: () => undefined,
            rotate: () => undefined,
            scale: () => undefined,
            beginPath: () => undefined,
            stroke: () => undefined,
            moveTo: () => undefined,
            lineTo: () => undefined,
            fillRect: (...args: unknown[]) =>
              ops.push({
                op: "fillRect",
                args: [...args, context.globalCompositeOperation, context.fillStyle],
              }),
            strokeRect: () => undefined,
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 1,
            globalCompositeOperation: "source-over",
          };
          return context as unknown as CanvasRenderingContext2D;
        }) as unknown as typeof canvas.getContext;
        canvas.toBlob = vi.fn((callback: BlobCallback, type?: string, quality?: number) => {
          toBlobType = type;
          toBlobQuality = quality;
          callback(new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" }));
        }) as typeof canvas.toBlob;
      }
      return el;
    });

    const blob = await exportDiagramRaster(engine, { scope: "full", rasterFormat: "jpeg" });
    expect(blob.type).toBe("image/jpeg");
    expect(toBlobType).toBe("image/jpeg");
    expect(toBlobQuality).toBe(0.92);
    expect(
      ops.some(
        (entry) =>
          entry.op === "fillRect" &&
          entry.args[4] === "destination-over" &&
          entry.args[5] === "#ffffff",
      ),
    ).toBe(true);

    vi.restoreAllMocks();
  });

  it("encodes WebP via toBlob with image/webp", async () => {
    const { engine } = createExportTestEngine();
    let toBlobType: string | undefined;

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        Object.defineProperty(canvas, "width", { configurable: true, writable: true, value: 0 });
        Object.defineProperty(canvas, "height", { configurable: true, writable: true, value: 0 });
        canvas.getContext = vi.fn(
          () =>
            ({
              setTransform: () => undefined,
              clearRect: () => undefined,
              save: () => undefined,
              restore: () => undefined,
              translate: () => undefined,
              rotate: () => undefined,
              scale: () => undefined,
              beginPath: () => undefined,
              stroke: () => undefined,
              moveTo: () => undefined,
              lineTo: () => undefined,
              fillRect: () => undefined,
              strokeRect: () => undefined,
              fillStyle: "",
              strokeStyle: "",
              lineWidth: 1,
              globalCompositeOperation: "source-over",
            }) as unknown as CanvasRenderingContext2D,
        ) as unknown as typeof canvas.getContext;
        canvas.toBlob = vi.fn((callback: BlobCallback, type?: string) => {
          toBlobType = type;
          callback(new Blob([new Uint8Array([0x52, 0x49])], { type: "image/webp" }));
        }) as typeof canvas.toBlob;
      }
      return el;
    });

    const blob = await exportDiagramRaster(engine, {
      scope: "full",
      rasterFormat: "webp",
    });
    expect(blob.type).toBe("image/webp");
    expect(toBlobType).toBe("image/webp");

    vi.restoreAllMocks();
  });
});

describe("export viewBox consistency", () => {
  it("selection SVG viewBox matches selection bounds", () => {
    const { engine, n1, n2 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id, n2.id], connectorIds: [], groupIds: [] });
    const bounds = computeExportBounds(engine, "selection");
    const xml = exportDiagramSvg(engine, { scope: "selection" });
    const [x, y, width, height] = viewBoxFromXml(xml).split(/\s+/).map(Number);
    expect({ x, y, width, height }).toEqual(bounds);
  });
});
