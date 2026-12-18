import { describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  MAJOR_GRID_INTERVAL,
  createCreateNodeCommand,
  createNodeRecord,
  asNodeId,
  snapNodeAabbTranslationDelta,
  computeTransformOverlayRect,
} from "@drwr/core";
import {
  LINE_PALETTE_TYPE_ID,
  connectorsPlugin,
  standaloneLineMajorSpan,
} from "@drwr/plugin-connectors";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import {
  CODE_BLOCK_LANGUAGES,
  CODE_BLOCK_TYPE_ID,
  contentShapesPlugin,
  getCodeBlockPayload,
  IMAGE_TYPE_ID,
} from "@drwr/plugin-shapes-content";
import { FRAME_TYPE_ID, frameShapesPlugin } from "@drwr/plugin-shapes-frame";

import {
  computeImagePlacementPreview,
  computePlacementPreview,
  classifyTextFile,
  fileToDataUrl,
  firstDroppableFile,
  firstSupportedImageFile,
  getDragTypeId,
  handleImageFileDrop,
  handleShapeDrop,
  handleTextFileDrop,
  inferLanguageFromFilename,
  isSupportedImageFile,
  isUtf8TextBytes,
  resolveCodeBlockLanguage,
  setPaletteDragTypeId,
  TEXT_FILE_SIZE_LIMIT_BYTES,
  TEXT_FILE_TOO_LARGE_MESSAGE,
  UNSUPPORTED_FILE_DROP_MESSAGE,
  DRWR_NODE_TYPE_MIME,
} from "./dropUtils";

function hostAtOrigin(): HTMLDivElement {
  const host = document.createElement("div");
  host.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
  return host;
}

describe("handleShapeDrop", () => {
  it("creates a node at the snapped grid position inside the host", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const executeSpy = vi.spyOn(engine, "execute");

    const host = hostAtOrigin();

    const created = await handleShapeDrop(engine, host, "square", { clientX: 50, clientY: 40 });

    expect(created).toBe(true);
    expect(executeSpy).toHaveBeenCalledTimes(1);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe("square");
    // Always-on AABB grid snap: (50, 40) → (48, 48)
    expect(node.bounds.x).toBe(48);
    expect(node.bounds.y).toBe(48);
    expect(engine.getSelection().nodeIds).toEqual([node.id]);
  });

  it("places a free–free Line diagonal across one major grid cell", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(connectorsPlugin);
    const host = hostAtOrigin();
    const position = { clientX: 50, clientY: 40 };

    const preview = computePlacementPreview(engine, host, LINE_PALETTE_TYPE_ID, position);
    expect(preview).not.toBeNull();
    const span = standaloneLineMajorSpan(engine.getEffectiveGridUnit());
    expect(preview!.rect.width).toBe(span);
    expect(preview!.rect.height).toBe(span);
    expect(span).toBe(MAJOR_GRID_INTERVAL * engine.getEffectiveGridUnit());

    const created = await handleShapeDrop(engine, host, LINE_PALETTE_TYPE_ID, position);
    expect(created).toBe(true);
    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    const line = connectors[0]!;
    expect(line.source.kind).toBe("free");
    expect(line.target.kind).toBe("free");
    if (line.source.kind !== "free" || line.target.kind !== "free") {
      throw new Error("expected free endpoints");
    }
    expect(line.source.position).toEqual({
      x: preview!.rect.x,
      y: preview!.rect.y + span,
    });
    expect(line.target.position).toEqual({
      x: preview!.rect.x + span,
      y: preview!.rect.y,
    });
    expect(engine.getSelection().connectorIds).toEqual([line.id]);
  });

  it("places a frame below existing shapes and connectors when snap remakes the node", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.registerPlugin(frameShapesPlugin);
    const a = asNodeId("a");
    const b = asNodeId("b");
    engine.documentStore.addNode(
      createNodeRecord({
        id: a,
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: b,
        type: "square",
        bounds: { x: 120, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: "line",
      source: { kind: "port", nodeId: a },
      target: { kind: "port", nodeId: b },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
      label: { text: "" },
    });

    const host = hostAtOrigin();
    // Snap is on by default; placement alignment yields a new node object and
    // previously dropped frame-band rest bumps — leaving the frame on top.
    const created = await handleShapeDrop(engine, host, FRAME_TYPE_ID, {
      clientX: 50,
      clientY: 40,
    });
    expect(created).toBe(true);

    const doc = engine.documentStore.getDocument();
    const frame = doc.nodes.find((n) => n.type === FRAME_TYPE_ID)!;
    const shapeA = doc.nodes.find((n) => n.id === a)!;
    const connector = doc.connectors.find((c) => c.id === connectorId)!;
    expect(frame.zIndex).toBeLessThan(shapeA.zIndex);
    expect(frame.zIndex).toBeLessThan(connector.zIndex);
  });

  it("matches placement preview snap pose on drop", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
    const position = { clientX: 50, clientY: 40 };

    const preview = computePlacementPreview(engine, host, "square", position);
    expect(preview).not.toBeNull();

    await handleShapeDrop(engine, host, "square", position);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.bounds.x).toBe(preview!.node!.bounds.x);
    expect(node.bounds.y).toBe(preview!.node!.bounds.y);
    expect(node.bounds.width).toBe(preview!.node!.bounds.width);
    expect(node.bounds.height).toBe(preview!.node!.bounds.height);
  });

  it("matches preview when snap is disabled", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.setGridSnapEnabled(false);
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
    const position = { clientX: 53, clientY: 41 };

    const preview = computePlacementPreview(engine, host, "circle", position);
    await handleShapeDrop(engine, host, "circle", position);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.bounds.x).toBe(preview!.node!.bounds.x);
    expect(node.bounds.y).toBe(preview!.node!.bounds.y);
  });

  it("rejects drops outside the host bounds", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const executeSpy = vi.spyOn(engine, "execute");

    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300 }) as DOMRect;

    const created = await handleShapeDrop(engine, host, "square", { clientX: 10, clientY: 10 });

    expect(created).toBe(false);
    expect(executeSpy).not.toHaveBeenCalled();
  });

  it("at zoom 0.15 snaps drop placement to the 64-unit effective grid", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.15 });
    expect(engine.getEffectiveGridUnit()).toBe(64);

    const executeSpy = vi.spyOn(engine, "execute");
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const created = await handleShapeDrop(engine, host, "square", { clientX: 50, clientY: 40 });

    expect(created).toBe(true);
    expect(executeSpy).toHaveBeenCalledTimes(1);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.bounds.x % 64).toBeCloseTo(0, 6);
    expect(node.bounds.y % 64).toBeCloseTo(0, 6);
  });

  it("creates an empty image placeholder from the Image palette type", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(contentShapesPlugin);

    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const created = await handleShapeDrop(engine, host, IMAGE_TYPE_ID, { clientX: 50, clientY: 40 });

    expect(created).toBe(true);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(IMAGE_TYPE_ID);
  });

  it("creates a dark code-block at template size and requests edit on drop", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(contentShapesPlugin);

    const editPayloads: unknown[] = [];
    engine.eventBus.on("code-block:editRequested", (payload) => editPayloads.push(payload));

    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const created = await handleShapeDrop(engine, host, "code-block", { clientX: 50, clientY: 40 });

    expect(created).toBe(true);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe("code-block");
    expect(node.style.fill).toBe("#1e1e1e");
    expect(node.bounds.width).toBe(288);
    expect(node.bounds.height).toBe(288);
    expect(editPayloads).toHaveLength(1);
    expect(engine.getSelection().nodeIds).toEqual([node.id]);
  });
});

describe("getDragTypeId", () => {
  it("prefers custom MIME, then in-memory id, then text/plain", () => {
    setPaletteDragTypeId(null);
    const withCustom = {
      getData: (mime: string) => (mime === DRWR_NODE_TYPE_MIME ? "square" : ""),
    } as DataTransfer;
    expect(getDragTypeId(withCustom)).toBe("square");

    const empty = { getData: () => "" } as unknown as DataTransfer;
    setPaletteDragTypeId("circle");
    expect(getDragTypeId(empty)).toBe("circle");
    setPaletteDragTypeId(null);

    const plainOnly = {
      getData: (mime: string) => (mime === "text/plain" ? "diamond" : ""),
    } as DataTransfer;
    expect(getDragTypeId(plainOnly)).toBe("diamond");
  });
});

describe("computePlacementPreview", () => {
  it("at zoom 0.15 preview rect aligns to the effective 64-unit grid", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.15 });
    expect(engine.getEffectiveGridUnit()).toBe(64);

    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const preview = computePlacementPreview(engine, host, "square", { clientX: 50, clientY: 40 });
    expect(preview).not.toBeNull();
    expect(preview!.snapped).toBe(true);
    expect(preview!.rect.x % 64).toBeCloseTo(0, 6);
    expect(preview!.rect.y % 64).toBeCloseTo(0, 6);
    expect(preview!.node).toBeDefined();
    expect(preview!.node!.type).toBe("square");
  });
});

describe("Placement snap guides (Task 8.2)", () => {
  function host(): HTMLElement {
    const el = document.createElement("div");
    el.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
    return el;
  }

  it("preview path sets snap guides", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const preview = computePlacementPreview(engine, host(), "square", {
      clientX: 50,
      clientY: 40,
    });
    expect(preview).not.toBeNull();
    expect(preview!.snapped).toBe(true);
    // With peer-only guide filtering, grid-only snaps produce no visible guides.
    const guides = engine.getSnapGuides();
    expect(guides === null || guides.length === 0).toBe(true);
  });

  it("snap off → unsnapped preview and no guides", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.setGridSnapEnabled(false);
    const preview = computePlacementPreview(engine, host(), "square", {
      clientX: 53,
      clientY: 41,
    });
    expect(preview).not.toBeNull();
    expect(preview!.snapped).toBe(false);
    expect(preview!.rect.x).toBe(53);
    expect(preview!.rect.y).toBe(41);
    expect(engine.getSnapGuides()).toBeNull();
  });

  it("drop clears guides after commit", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    computePlacementPreview(engine, host(), "square", { clientX: 50, clientY: 40 });
    expect(engine.getSnapGuides()).not.toBeNull();

    await handleShapeDrop(engine, host(), "square", { clientX: 50, clientY: 40 });
    expect(engine.getSnapGuides()).toBeNull();
  });

  it("grid-winning placement origin matches snapNodeAabbTranslationDelta", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    // No peers → grid always wins; mid-cell Y still snaps (Δ=8 > screen threshold).
    const preview = computePlacementPreview(engine, host(), "square", {
      clientX: 50,
      clientY: 40,
    });
    expect(preview).not.toBeNull();

    const unsnapped = createCreateNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      "square",
      { x: 50, y: 40 },
      { gridUnitPx: engine.getEffectiveGridUnit(), snapEnabled: false },
    ).node;
    const legacy = snapNodeAabbTranslationDelta(unsnapped, engine.getEffectiveGridUnit());

    expect(preview!.node!.bounds.x).toBeCloseTo(unsnapped.bounds.x + legacy.dx, 6);
    expect(preview!.node!.bounds.y).toBeCloseTo(unsnapped.bounds.y + legacy.dy, 6);
    expect(computeTransformOverlayRect(preview!.node!)).toEqual(preview!.rect);
  });

  it("center snap against an existing peer publishes center guides", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    // Dropping a square at (82,40) yields ~96×96 AABB (major-grid scaled), center ≈ 130.
    // Peer center 129 is off-grid and closer than origin grid snap.
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("peer"),
        type: "square",
        bounds: { x: 97, y: 200, width: 64, height: 64 },
      }),
    );
    const preview = computePlacementPreview(engine, host(), "square", {
      clientX: 82,
      clientY: 40,
    });
    expect(preview).not.toBeNull();
    const guides = engine.getSnapGuides();
    expect(guides).not.toBeNull();
    expect(guides!.some((g) => g.kind === "center" && g.axis === "x")).toBe(true);
  });
});

describe("Property 2: toolbar drop snap", () => {
  it("createCreateNodeCommand matches grid snap at drop coordinates", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    const command = createCreateNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      "circle",
      { x: 41, y: 57 },
    );
    command.apply(engine.documentStore);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.bounds.x).toBe(48);
    expect(node.bounds.y).toBe(64);
  });
});

describe("image file helpers", () => {
  it("isSupportedImageFile accepts png/jpeg/gif/webp only", () => {
    expect(isSupportedImageFile(new File([], "a.png", { type: "image/png" }))).toBe(true);
    expect(isSupportedImageFile(new File([], "a.jpg", { type: "image/jpeg" }))).toBe(true);
    expect(isSupportedImageFile(new File([], "a.gif", { type: "image/gif" }))).toBe(true);
    expect(isSupportedImageFile(new File([], "a.webp", { type: "image/webp" }))).toBe(true);
    expect(isSupportedImageFile(new File([], "a.svg", { type: "image/svg+xml" }))).toBe(false);
    expect(isSupportedImageFile(new File([], "a.txt", { type: "text/plain" }))).toBe(false);
  });

  it("firstSupportedImageFile returns the first supported image only", () => {
    const files = [
      new File([], "a.txt", { type: "text/plain" }),
      new File([], "b.png", { type: "image/png" }),
      new File([], "c.jpg", { type: "image/jpeg" }),
    ];
    const first = firstSupportedImageFile(files);
    expect(first?.name).toBe("b.png");
  });

  it("fileToDataUrl reads a File as a data URL", async () => {
    const file = new File([Uint8Array.from([1, 2, 3])], "x.png", { type: "image/png" });
    const url = await fileToDataUrl(file);
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("computeImagePlacementPreview scales natural size to major grid", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const preview = computeImagePlacementPreview(
      engine,
      host,
      { width: 200, height: 100 },
      { clientX: 50, clientY: 40 },
    );
    expect(preview.rect.width).toBeGreaterThan(0);
    expect(preview.rect.height).toBeGreaterThan(0);
    expect(preview.rect.width / preview.rect.height).toBeCloseTo(2, 1);
    expect(preview.node).toBeDefined();
    expect(preview.node!.type).toBe("image");
  });

  it("handleImageFileDrop creates an image node", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;

    const OriginalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 64;
      naturalHeight = 32;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    const file = new File([bytes], "pixel.png", { type: "image/png" });
    const created = await handleImageFileDrop(engine, host, file, {
      clientX: 50,
      clientY: 40,
    });

    expect(created).toBe(true);
    expect(engine.documentStore.getDocument().nodes[0]!.type).toBe(IMAGE_TYPE_ID);

    globalThis.Image = OriginalImage;
  });
});

describe("text file classifier", () => {
  it("isUtf8TextBytes accepts UTF-8 and rejects NUL", () => {
    expect(isUtf8TextBytes(new TextEncoder().encode("hello"))).toBe(true);
    expect(isUtf8TextBytes(new Uint8Array([0x61, 0x00, 0x62]))).toBe(false);
    expect(isUtf8TextBytes(new Uint8Array([0xff, 0xfe]))).toBe(false);
  });

  it("classifyTextFile accepts valid UTF-8 text", async () => {
    const file = new File(["const x = 1;\n"], "a.ts", { type: "text/plain" });
    const result = await classifyTextFile(file);
    expect(result).toEqual({ ok: true, text: "const x = 1;\n" });
  });

  it("classifyTextFile rejects binary with NUL", async () => {
    const file = new File([Uint8Array.from([1, 0, 2])], "bin.dat", {
      type: "application/octet-stream",
    });
    const result = await classifyTextFile(file);
    expect(result).toEqual({ ok: false, reason: "binary" });
  });

  it("classifyTextFile rejects oversize files", async () => {
    const big = "a".repeat(TEXT_FILE_SIZE_LIMIT_BYTES + 1);
    const file = new File([big], "big.txt", { type: "text/plain" });
    const result = await classifyTextFile(file);
    expect(result).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("inferLanguageFromFilename / resolveCodeBlockLanguage", () => {
  it.each([
    ["a.ts", "typescript"],
    ["a.tsx", "typescript"],
    ["a.js", "javascript"],
    ["a.py", "python"],
    ["a.json", "json"],
    ["a.sh", "bash"],
    ["a.bash", "bash"],
    ["a.html", "html"],
    ["a.css", "css"],
    ["a.sql", "sql"],
    ["a.unknown", "text"],
    ["README", "text"],
  ] as const)("maps %s → %s", (name, language) => {
    expect(inferLanguageFromFilename(name)).toBe(language);
    expect(CODE_BLOCK_LANGUAGES.includes(language)).toBe(true);
  });

  it("resolveCodeBlockLanguage uses extension over content", () => {
    const file = new File(['{"a":1}'], "script.ts", { type: "text/plain" });
    expect(resolveCodeBlockLanguage(file, '{"a":1}')).toBe("typescript");
  });

  it("resolveCodeBlockLanguage uses content hint when extension unknown", () => {
    const file = new File(['{"a":1}'], "data.bin", { type: "text/plain" });
    expect(resolveCodeBlockLanguage(file, '{"a":1}')).toBe("json");
  });
});

describe("firstDroppableFile", () => {
  it("prefers the first supported image over later text", async () => {
    const files = [
      new File(["hello"], "a.txt", { type: "text/plain" }),
      new File([], "b.png", { type: "image/png" }),
      new File(["more"], "c.ts", { type: "text/plain" }),
    ];
    const picked = await firstDroppableFile(files);
    expect(picked?.kind).toBe("image");
    expect(picked?.file.name).toBe("b.png");
  });

  it("picks the first UTF-8 text when no image is present", async () => {
    const files = [
      new File([Uint8Array.from([0, 1])], "bin.dat", {
        type: "application/octet-stream",
      }),
      new File(["code"], "a.ts", { type: "text/plain" }),
      new File(["other"], "b.py", { type: "text/plain" }),
    ];
    const picked = await firstDroppableFile(files);
    expect(picked?.kind).toBe("text");
    expect(picked?.file.name).toBe("a.ts");
  });

  it("returns null when only binary files are present", async () => {
    const files = [
      new File([Uint8Array.from([0, 1, 2])], "a.bin", {
        type: "application/octet-stream",
      }),
    ];
    expect(await firstDroppableFile(files)).toBeNull();
  });

  it("returns too-large text candidate when no accepted text exists", async () => {
    const big = "x".repeat(TEXT_FILE_SIZE_LIMIT_BYTES + 1);
    const files = [new File([big], "huge.txt", { type: "text/plain" })];
    const picked = await firstDroppableFile(files);
    expect(picked?.kind).toBe("text");
    expect(picked?.file.name).toBe("huge.txt");
  });
});

describe("handleTextFileDrop", () => {
  function hostElement(): HTMLDivElement {
    const host = document.createElement("div");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) as DOMRect;
    return host;
  }

  it("creates a code-block node with content and language and does not open the editor", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const emitSpy = vi.spyOn(engine.eventBus, "emit");
    const host = hostElement();
    const file = new File(["export const n = 1;\n"], "app.ts", {
      type: "text/plain",
    });

    const created = await handleTextFileDrop(engine, host, file, {
      clientX: 50,
      clientY: 40,
    });

    expect(created).toBe(true);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(CODE_BLOCK_TYPE_ID);
    expect(getCodeBlockPayload(String(node.id))).toEqual({
      content: "export const n = 1;\n",
      language: "typescript",
    });
    expect(engine.getSelection().nodeIds).toEqual([node.id]);
    expect(emitSpy).not.toHaveBeenCalledWith(
      "code-block:editRequested",
      expect.anything(),
    );
  });

  it("calls onError for oversize and does not mutate the document", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const onError = vi.fn();
    const host = hostElement();
    const big = "a".repeat(TEXT_FILE_SIZE_LIMIT_BYTES + 1);
    const file = new File([big], "big.txt", { type: "text/plain" });

    const created = await handleTextFileDrop(
      engine,
      host,
      file,
      { clientX: 50, clientY: 40 },
      { onError },
    );

    expect(created).toBe(false);
    expect(onError).toHaveBeenCalledWith(TEXT_FILE_TOO_LARGE_MESSAGE);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("calls onError for binary and does not mutate the document", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const onError = vi.fn();
    const host = hostElement();
    const file = new File([Uint8Array.from([0, 1])], "x.bin", {
      type: "application/octet-stream",
    });

    const created = await handleTextFileDrop(
      engine,
      host,
      file,
      { clientX: 50, clientY: 40 },
      { onError },
    );

    expect(created).toBe(false);
    expect(onError).toHaveBeenCalledWith(UNSUPPORTED_FILE_DROP_MESSAGE);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });
});
