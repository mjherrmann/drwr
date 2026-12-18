// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DefaultConnectorRegistry,
  DefaultNodeRegistry,
  DiagramEngine,
  DocumentSerializer,
  DocumentStore,
  asNodeId,
  createEmptyDocument,
  documentsDeepEqual,
  isReduceCommand,
} from "@drwr/core";

import { IMAGE_DECODED_SIZE_LIMIT_BYTES } from "../config";
import {
  createCreateCodeBlockCommand,
  createCreateImageNodeCommand,
  createSetCodeBlockContentCommand,
  createSetImagePayloadCommand,
} from "../index";
import { contentShapesPlugin, createContentShapeNodeTypes, hydrateContentPayloadsFromDocument } from "../plugin";
import {
  CODE_BLOCK_TYPE_ID,
  emptyCodePlaceholderFontSize,
  getCodeBlockPayload,
  setCodeBlockPayload,
} from "../shapes/codeBlock";
import {
  IMAGE_TYPE_ID,
  assetIdFromSrc,
  getImagePayload,
  isAssetReference,
  payloadFromNodeData,
  setImagePayload,
} from "../shapes/image";

/** Tiny 1×1 PNG as a data URL (well under the size limit). */
const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function registryWithContent(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of createContentShapeNodeTypes()) {
    registry.register(def);
  }
  return registry;
}

describe("content shapes — serializer round-trip", () => {
  it("round-trips image payload through DocumentSerializer", () => {
    const nodeRegistry = registryWithContent();
    const connectorRegistry = new DefaultConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);

    const def = nodeRegistry.get(IMAGE_TYPE_ID)!;
    const node = {
      ...def.createDefault({
        id: asNodeId("img-1"),
        bounds: { x: 16, y: 32, width: 96, height: 64 },
      }),
      data: {
        src: TINY_PNG_DATA_URL,
        naturalWidth: 1,
        naturalHeight: 1,
      },
    };
    setImagePayload(String(node.id), {
      src: TINY_PNG_DATA_URL,
      naturalWidth: 1,
      naturalHeight: 1,
    });

    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node);
    const serialized = serializer.serialize(store.getDocument());

    setImagePayload("img-1", { src: "", naturalWidth: 0, naturalHeight: 0 });
    const roundTripped = serializer.deserialize(serialized);
    expect(documentsDeepEqual(store.getDocument(), roundTripped)).toBe(true);
    expect(getImagePayload("img-1")).toEqual({
      src: TINY_PNG_DATA_URL,
      naturalWidth: 1,
      naturalHeight: 1,
    });
  });

  it("round-trips thin Asset_Reference image payload (Property 3)", () => {
    const nodeRegistry = registryWithContent();
    const connectorRegistry = new DefaultConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);
    const thin = {
      src: "drwr-asset://550e8400-e29b-41d4-a716-446655440000",
      contentHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      mime: "image/png",
      naturalWidth: 640,
      naturalHeight: 480,
    };
    expect(isAssetReference(thin.src)).toBe(true);
    expect(assetIdFromSrc(thin.src)).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(payloadFromNodeData(thin)).toEqual(thin);

    const def = nodeRegistry.get(IMAGE_TYPE_ID)!;
    const node = {
      ...def.createDefault({
        id: asNodeId("img-asset"),
        bounds: { x: 0, y: 0, width: 96, height: 64 },
      }),
      data: { ...thin },
    };
    setImagePayload(String(node.id), thin);
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node);
    const serialized = serializer.serialize(store.getDocument());
    setImagePayload("img-asset", { src: "", naturalWidth: 0, naturalHeight: 0 });
    const roundTripped = serializer.deserialize(serialized);
    expect(getImagePayload("img-asset")).toEqual(thin);
    const serializedNode = roundTripped.nodes.find((n) => String(n.id) === "img-asset");
    expect(serializedNode?.data).toMatchObject(thin);
    expect(JSON.stringify(serialized)).not.toContain("data:image");
  });

  it("createCreateImageNodeCommand accepts thin Asset_Reference payload", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const thin = {
      src: "drwr-asset://asset-xyz",
      contentHash: "deadbeef",
      mime: "image/png" as const,
      naturalWidth: 32,
      naturalHeight: 16,
    };
    const command = createCreateImageNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      { x: 0, y: 0 },
      thin,
      undefined,
      { snapEnabled: false },
    );
    expect(isReduceCommand(command)).toBe(true);
    engine.execute(command);
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(IMAGE_TYPE_ID);
    expect(getImagePayload(String(node.id))).toMatchObject(thin);
    expect(node.data).toMatchObject(thin);
  });

  it("round-trips code-block payload through DocumentSerializer", () => {
    const nodeRegistry = registryWithContent();
    const connectorRegistry = new DefaultConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);

    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const node = {
      ...def.createDefault({
        id: asNodeId("code-1"),
        bounds: { x: 0, y: 0, width: 192, height: 144 },
      }),
      data: {
        content: 'console.log("hi");',
        language: "typescript",
      },
    };
    setCodeBlockPayload(String(node.id), {
      content: 'console.log("hi");',
      language: "typescript",
    });

    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node);
    const serialized = serializer.serialize(store.getDocument());

    setCodeBlockPayload("code-1", { content: "" });
    const restored = serializer.deserialize(serialized);
    expect(documentsDeepEqual(store.getDocument(), restored)).toBe(true);
    expect(getCodeBlockPayload("code-1")).toEqual({
      content: 'console.log("hi");',
      language: "typescript",
    });
  });
});

describe("content shapes — renderer smoke", () => {
  it("SVG image renderer appends bordered rect and <image>", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(IMAGE_TYPE_ID)!;
    const node = def.createDefault({ id: asNodeId("img-svg") });
    setImagePayload(String(node.id), {
      src: TINY_PNG_DATA_URL,
      naturalWidth: 1,
      naturalHeight: 1,
    });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.querySelector("rect")).not.toBeNull();
    expect(group.querySelector("image")).not.toBeNull();
    expect(group.querySelector("image")!.getAttribute("href")).toBe(TINY_PNG_DATA_URL);
  });

  it("SVG code-block renderer appends bordered rect and SVG text", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const node = def.createDefault({ id: asNodeId("code-svg") });
    setCodeBlockPayload(String(node.id), { content: "const x = 1;" });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.querySelector("rect")).not.toBeNull();
    expect(group.querySelector("foreignObject")).toBeNull();
    const texts = [...group.querySelectorAll("text")];
    expect(texts.some((t) => t.textContent === "const x = 1;")).toBe(true);
  });

  it.each([IMAGE_TYPE_ID, CODE_BLOCK_TYPE_ID] as const)(
    "canvas2d %s applies fillOpacity/strokeOpacity via globalAlpha (incl. zero)",
    (typeId) => {
      const nodeRegistry = registryWithContent();
      const def = nodeRegistry.get(typeId)!;
      const fillOpacity = 0;
      const strokeOpacity = 0.55;
      const node = def.createDefault({
        id: asNodeId(`${typeId}-opacity`),
        style: {
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity,
          strokeOpacity,
        },
      });

      const fillAlphas: number[] = [];
      const strokeAlphas: number[] = [];
      const ctx = {
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 0,
        globalAlpha: 1,
        lineJoin: "miter" as CanvasLineJoin,
        lineCap: "butt" as CanvasLineCap,
        font: "",
        textAlign: "left" as CanvasTextAlign,
        textBaseline: "top" as CanvasTextBaseline,
        setLineDash: () => {},
        beginPath: () => {},
        rect: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        quadraticCurveTo: () => {},
        arc: () => {},
        arcTo: () => {},
        ellipse: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        scale: () => {},
        clip: () => {},
        fillText: () => {},
        measureText: () => ({ width: 0 }),
        fillRect: () => {
          fillAlphas.push(ctx.globalAlpha);
        },
        strokeRect: () => {
          strokeAlphas.push(ctx.globalAlpha);
        },
        fill: () => {
          fillAlphas.push(ctx.globalAlpha);
        },
        stroke: () => {
          strokeAlphas.push(ctx.globalAlpha);
        },
        drawImage: () => {},
      } as unknown as CanvasRenderingContext2D;

      def.renderers.canvas2d.drawLocal(ctx, node, {
        document: createEmptyDocument(),
        nodeRegistry,
        connectorRegistry: new DefaultConnectorRegistry(),
      });

      expect(fillAlphas.length).toBeGreaterThan(0);
      expect(fillAlphas[0]).toBe(fillOpacity);
      expect(strokeAlphas.length).toBeGreaterThan(0);
      expect(strokeAlphas[0]).toBe(strokeOpacity);
      expect(ctx.globalAlpha).toBe(1);
    },
  );

  it("SVG empty code-block draws placeholder line bars", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const node = def.createDefault({ id: asNodeId("code-empty") });
    setCodeBlockPayload(String(node.id), { content: "" });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.querySelector("foreignObject")).toBeNull();
    // Outer rounded frame + placeholder bars
    expect(group.querySelectorAll("rect").length).toBeGreaterThanOrEqual(5);
    expect(group.querySelector("rect")!.getAttribute("rx")).toBe("8");
  });

  it("SVG empty code-block placeholder font scales with frame size", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const large = def.createDefault({
      id: asNodeId("code-empty-lg"),
      bounds: { x: 0, y: 0, width: 384, height: 384 },
    });
    const small = def.createDefault({
      id: asNodeId("code-empty-sm"),
      bounds: { x: 0, y: 0, width: 96, height: 96 },
    });
    setCodeBlockPayload(String(large.id), { content: "" });
    setCodeBlockPayload(String(small.id), { content: "" });

    const groupLarge = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const groupSmall = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const ctx = {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    };
    def.renderers.svg.drawLocal(groupLarge, large, ctx);
    def.renderers.svg.drawLocal(groupSmall, small, ctx);

    const fontLarge = Number(groupLarge.querySelector("text")?.getAttribute("font-size"));
    const fontSmall = Number(groupSmall.querySelector("text")?.getAttribute("font-size"));
    expect(fontLarge).toBeGreaterThan(fontSmall);
    expect(fontLarge).toBe(emptyCodePlaceholderFontSize(384, 384));
    expect(fontLarge).toBeGreaterThan(40);
  });

  it("SVG code-block with content draws line-number gutter by default", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const node = def.createDefault({ id: asNodeId("code-gutter") });
    setCodeBlockPayload(String(node.id), { content: "a\nb" });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    const texts = [...group.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toContain("1");
    expect(texts).toContain("2");
    expect(texts).toContain("a");
    expect(texts).toContain("b");
  });

  it("SVG code-block text font stays constant under node scale", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID)!;
    const unscaled = def.createDefault({
      id: asNodeId("code-scale-1"),
      scaleX: 1,
      scaleY: 1,
    });
    const scaled = def.createDefault({
      id: asNodeId("code-scale-2"),
      scaleX: 2,
      scaleY: 2,
    });
    setCodeBlockPayload(String(unscaled.id), { content: "hi", fontSize: 12 });
    setCodeBlockPayload(String(scaled.id), { content: "hi", fontSize: 12 });

    const groupA = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const groupB = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const ctx = {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    };
    def.renderers.svg.drawLocal(groupA, unscaled, ctx);
    def.renderers.svg.drawLocal(groupB, scaled, ctx);

    const fontA = Number(
      [...groupA.querySelectorAll("text")].find((t) => t.textContent === "hi")?.getAttribute(
        "font-size",
      ),
    );
    const fontB = Number(
      [...groupB.querySelectorAll("text")].find((t) => t.textContent === "hi")?.getAttribute(
        "font-size",
      ),
    );
    expect(fontA).toBe(12);
    // Local font is halved so the node scale(2) yields the same world size.
    expect(fontB).toBe(6);
  });

  it("SVG empty image draws landscape placeholder glyph", () => {
    const nodeRegistry = registryWithContent();
    const def = nodeRegistry.get(IMAGE_TYPE_ID)!;
    const node = def.createDefault({ id: asNodeId("img-empty") });
    setImagePayload(String(node.id), { src: "", naturalWidth: 0, naturalHeight: 0 });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.querySelector("image")).toBeNull();
    expect(group.querySelector("circle")).not.toBeNull();
    expect(group.querySelector("polyline")).not.toBeNull();
  });
});

describe("content shapes — commands", () => {
  it("createCreateImageNodeCommand sets payload and rejects oversized images", () => {
    const registry = registryWithContent();
    const store = new DocumentStore(createEmptyDocument());

    const cmd = createCreateImageNodeCommand(
      registry,
      store,
      { x: 10, y: 20 },
      TINY_PNG_DATA_URL,
      { width: 100, height: 50 },
      { snapEnabled: false },
    );
    cmd.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.type).toBe(IMAGE_TYPE_ID);
    expect(getImagePayload(String(node.id)).src).toBe(TINY_PNG_DATA_URL);
    expect(getImagePayload(String(node.id)).naturalWidth).toBe(100);

    const padLen = Math.ceil((IMAGE_DECODED_SIZE_LIMIT_BYTES * 4) / 3) + 16;
    const oversized = `data:image/png;base64,${"A".repeat(padLen)}`;
    expect(() =>
      createCreateImageNodeCommand(
        registry,
        store,
        { x: 0, y: 0 },
        oversized,
        { width: 10, height: 10 },
      ),
    ).toThrow(/size limit/i);
  });

  it("createSetImagePayloadCommand assigns payload, resizes, and reverts", () => {
    const registry = registryWithContent();
    const store = new DocumentStore(createEmptyDocument());
    const def = registry.get(IMAGE_TYPE_ID)!;
    const placeholder = def.createDefault({
      id: asNodeId("img-empty"),
      bounds: { x: 10, y: 20, width: 80, height: 80 },
    });
    store.addNode(placeholder);

    const setCmd = createSetImagePayloadCommand(
      store,
      placeholder.id,
      TINY_PNG_DATA_URL,
      { width: 200, height: 100 },
      { gridUnitPx: 16 },
    );
    expect(setCmd.isNoOp()).toBe(false);
    setCmd.apply(store);

    const after = store.getDocument().nodes[0]!;
    expect(getImagePayload(String(after.id)).src).toBe(TINY_PNG_DATA_URL);
    expect(getImagePayload(String(after.id)).naturalWidth).toBe(200);
    expect(after.bounds.x).toBe(10);
    expect(after.bounds.y).toBe(20);
    expect(after.bounds.width).toBeGreaterThan(80);
    expect(after.bounds.height).toBeGreaterThan(0);

    setCmd.revert(store);
    const reverted = store.getDocument().nodes[0]!;
    expect(getImagePayload(String(reverted.id)).src).toBe("");
    expect(reverted.bounds).toEqual({ x: 10, y: 20, width: 80, height: 80 });
  });

  it("createCreateCodeBlockCommand sets payload", () => {
    const registry = registryWithContent();
    const store = new DocumentStore(createEmptyDocument());
    const cmd = createCreateCodeBlockCommand(
      registry,
      store,
      { x: 0, y: 0 },
      "hello",
      "text",
      { snapEnabled: false },
    );
    cmd.apply(store);
    const node = store.getDocument().nodes[0]!;
    expect(node.type).toBe(CODE_BLOCK_TYPE_ID);
    expect(node.style.fill).toBe("#1e1e1e");
    expect(node.bounds.width).toBe(288);
    expect(node.bounds.height).toBe(288);
    expect(getCodeBlockPayload(String(node.id))).toEqual({
      content: "hello",
      language: "text",
    });
  });

  it("SetCodeBlockContentCommand apply/revert restores content", () => {
    const registry = registryWithContent();
    const store = new DocumentStore(createEmptyDocument());
    const add = createCreateCodeBlockCommand(
      registry,
      store,
      { x: 0, y: 0 },
      "before",
      "json",
      { snapEnabled: false },
    );
    add.apply(store);
    const nodeId = store.getDocument().nodes[0]!.id;

    const setCmd = createSetCodeBlockContentCommand(store, nodeId, "after", "typescript");
    expect(setCmd.isNoOp()).toBe(false);
    setCmd.apply(store);
    expect(getCodeBlockPayload(String(nodeId))).toEqual({
      content: "after",
      language: "typescript",
    });
    setCmd.revert(store);
    expect(getCodeBlockPayload(String(nodeId))).toEqual({
      content: "before",
      language: "json",
    });

    const noOp = createSetCodeBlockContentCommand(store, nodeId, "before", "json");
    expect(noOp.isNoOp()).toBe(true);
  });

  it("SetCodeBlockContentCommand reduce path undoes payload via engine", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const add = createCreateCodeBlockCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      { x: 0, y: 0 },
      "before",
      "json",
      { snapEnabled: false },
    );
    engine.execute(add);
    const nodeId = engine.documentStore.getDocument().nodes[0]!.id;

    const setCmd = createSetCodeBlockContentCommand(
      engine.documentStore,
      nodeId,
      "after",
      "typescript",
    );
    expect(isReduceCommand(setCmd)).toBe(true);
    engine.execute(setCmd);
    expect(getCodeBlockPayload(String(nodeId)).content).toBe("after");

    engine.undo();
    expect(getCodeBlockPayload(String(nodeId))).toEqual({
      content: "before",
      language: "json",
    });
  });

  it("hydrateContentPayloadsFromDocument restores Maps from node.data (remote sync)", () => {
    const codeId = asNodeId("remote-code");
    const imageId = asNodeId("remote-img");
    setCodeBlockPayload(String(codeId), { content: "" });
    setImagePayload(String(imageId), { src: "", naturalWidth: 0, naturalHeight: 0 });

    hydrateContentPayloadsFromDocument([
      {
        id: codeId,
        type: CODE_BLOCK_TYPE_ID,
        data: { content: "console.log(1)", language: "javascript" },
      },
      {
        id: imageId,
        type: IMAGE_TYPE_ID,
        data: {
          srcChunkCount: 2,
          srcChunk0: "data:image/png;base64,",
          srcChunk1: "AAAA",
          naturalWidth: 2,
          naturalHeight: 2,
        },
      },
    ]);

    expect(getCodeBlockPayload(String(codeId))).toEqual({
      content: "console.log(1)",
      language: "javascript",
    });
    expect(getImagePayload(String(imageId))).toEqual({
      src: "data:image/png;base64,AAAA",
      naturalWidth: 2,
      naturalHeight: 2,
    });
  });

  it("document:loaded hydrates content payloads via the plugin", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const nodeId = asNodeId("synced-code");
    engine.documentStore.replaceDocument({
      ...engine.documentStore.getDocument(),
      nodes: [
        {
          id: nodeId,
          type: CODE_BLOCK_TYPE_ID,
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 0,
          style: {
            fill: "#1e1e1e",
            stroke: "#3f3f46",
            strokeWidth: 1,
            strokeDasharray: "solid",
            fillOpacity: 1,
            strokeOpacity: 1,
          },
          label: { text: "" },
          data: { content: "remote body", language: "python" },
        },
      ],
    });
    // Clear any accidental cache, then simulate remote document.sync paint.
    setCodeBlockPayload(String(nodeId), { content: "" });
    engine.eventBus.emit("document:loaded", { documentId: engine.documentStore.getDocument().id });
    expect(getCodeBlockPayload(String(nodeId))).toEqual({
      content: "remote body",
      language: "python",
    });
  });
});
