// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import {
  DIAGRAM_CLIPBOARD_MIME,
  PasteSelectionCommand,
  SELECTION_CLIPBOARD_VERSION,
  buildSelectionClipboardPayload,
  createNodeRecord,
  DiagramEngine,
  asNodeId,
} from "@drwr/core";
import {
  CODE_BLOCK_TYPE_ID,
  contentShapesPlugin,
  createCreateCodeBlockCommand,
  getCodeBlockPayload,
  IMAGE_TYPE_ID,
} from "@drwr/plugin-shapes-content";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import {
  clipboardHasSupportedImage,
  clipboardTypesHintImage,
  handleDiagramPaste,
  inferCodeLanguage,
  readImageFileViaClipboardApi,
  resolveInsertionPoint,
  type PasteEventLike,
} from "./diagramPasteHandler";

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(contentShapesPlugin);
  return engine;
}

function makePasteEvent(options: {
  target?: EventTarget | null;
  text?: string;
  imageFile?: File | null;
  diagramMime?: string;
}): { event: PasteEventLike; preventDefault: ReturnType<typeof vi.fn> } {
  const preventDefault = vi.fn();
  const items: DataTransferItem[] = [];
  const types: string[] = [];

  if (options.imageFile !== undefined && options.imageFile !== null) {
    const file = options.imageFile;
    items.push({
      kind: "file",
      type: file.type,
      getAsFile: () => file,
      getAsString: () => {},
      webkitGetAsEntry: () => null,
    } as DataTransferItem);
    types.push(file.type, "Files");
  }

  if (options.diagramMime !== undefined) {
    types.push(DIAGRAM_CLIPBOARD_MIME);
  }

  if (options.text !== undefined) {
    types.push("text/plain");
  }

  const dataTransfer = {
    items,
    types,
    files: options.imageFile !== null && options.imageFile !== undefined
      ? ([options.imageFile] as unknown as FileList)
      : ([] as unknown as FileList),
    getData: (mime: string) => {
      if (mime === DIAGRAM_CLIPBOARD_MIME) return options.diagramMime ?? "";
      if (mime === "text/plain") return options.text ?? "";
      return "";
    },
  } as unknown as DataTransfer;

  return {
    preventDefault,
    event: {
      clipboardData: dataTransfer,
      target: options.target ?? document.body,
      preventDefault,
    },
  };
}

function selectionPayloadJson(engine: DiagramEngine): string {
  const payload = buildSelectionClipboardPayload(
    engine.pluginHost.nodeRegistry,
    engine.documentStore.getDocument(),
    engine.getSelection(),
  );
  if (payload === null) {
    throw new Error("expected non-empty selection payload");
  }
  return JSON.stringify(payload);
}

function tinyPngFile(): File {
  // 1×1 PNG
  const bytes = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    ),
    (c) => c.charCodeAt(0),
  );
  return new File([bytes], "pixel.png", { type: "image/png" });
}

describe("inferCodeLanguage", () => {
  it("returns json when text parses as JSON", () => {
    expect(inferCodeLanguage('{"a":1}')).toBe("json");
    expect(inferCodeLanguage("[1,2]")).toBe("json");
  });

  it("returns undefined for non-JSON text", () => {
    expect(inferCodeLanguage("hello")).toBeUndefined();
    expect(inferCodeLanguage("")).toBeUndefined();
  });
});

describe("clipboardHasSupportedImage", () => {
  it("detects supported image items", () => {
    const { event } = makePasteEvent({ imageFile: tinyPngFile() });
    expect(clipboardHasSupportedImage(event.clipboardData)).toBe(true);
  });

  it("returns false for text-only clipboard", () => {
    const { event } = makePasteEvent({ text: "hi" });
    expect(clipboardHasSupportedImage(event.clipboardData)).toBe(false);
  });

  it("detects images exposed only via the files list", () => {
    const file = tinyPngFile();
    const dataTransfer = {
      items: [],
      types: ["Files", "image/png"],
      files: [file] as unknown as FileList,
      getData: () => "",
    } as unknown as DataTransfer;
    expect(clipboardHasSupportedImage(dataTransfer)).toBe(true);
  });
});

describe("clipboardTypesHintImage", () => {
  it("is true when types advertise image MIME without a File", () => {
    const dataTransfer = {
      items: [],
      types: ["image/png"],
      files: [] as unknown as FileList,
      getData: () => "",
    } as unknown as DataTransfer;
    expect(clipboardTypesHintImage(dataTransfer)).toBe(true);
    expect(clipboardHasSupportedImage(dataTransfer)).toBe(false);
  });
});

describe("resolveInsertionPoint", () => {
  it("prefers last pointer world when provided", () => {
    const engine = setupEngine();
    expect(resolveInsertionPoint(engine, { x: 12, y: 34 })).toEqual({ x: 12, y: 34 });
  });

  it("falls back to viewport center in world space", () => {
    const engine = setupEngine();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });
    expect(resolveInsertionPoint(engine, null, { width: 200, height: 100 })).toEqual({
      x: 100,
      y: 50,
    });
  });
});

describe("handleDiagramPaste", () => {
  it("Property 2: does not intercept when a text input has focus", () => {
    const engine = setupEngine();
    const executeSpy = vi.spyOn(engine, "execute");
    const input = document.createElement("textarea");
    document.body.appendChild(input);
    const { event, preventDefault } = makePasteEvent({
      target: input,
      text: "should not paste",
      diagramMime: JSON.stringify({
        version: SELECTION_CLIPBOARD_VERSION,
        nodes: [],
        connectors: [],
      }),
    });

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } })).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(executeSpy).not.toHaveBeenCalled();
    input.remove();
  });

  it("pastes diagram MIME selection, updates selection, and executes once", () => {
    const source = setupEngine();
    source.registerPlugin(basicShapesPlugin);
    source.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("src"),
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    source.setSelection({ nodeIds: [asNodeId("src")], connectorIds: [], groupIds: [] });
    const mime = selectionPayloadJson(source);

    const engine = setupEngine();
    engine.registerPlugin(basicShapesPlugin);
    const execute = vi.spyOn(engine, "execute");
    const { event, preventDefault } = makePasteEvent({ diagramMime: mime });

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } })).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(PasteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    const cloneId = engine.documentStore.getDocument().nodes[0]!.id;
    expect(cloneId).not.toBe(asNodeId("src"));
    expect(engine.getSelection()).toEqual({
      nodeIds: [cloneId],
      connectorIds: [], groupIds: []
    });
  });

  it("prefers diagram MIME over image and text", async () => {
    const source = setupEngine();
    source.registerPlugin(basicShapesPlugin);
    source.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("src"),
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    source.setSelection({ nodeIds: [asNodeId("src")], connectorIds: [], groupIds: [] });
    const mime = selectionPayloadJson(source);

    const engine = setupEngine();
    engine.registerPlugin(basicShapesPlugin);
    const execute = vi.spyOn(engine, "execute");
    const { event } = makePasteEvent({
      diagramMime: mime,
      text: "should not become code-block",
      imageFile: tinyPngFile(),
    });

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } })).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(PasteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.documentStore.getDocument().nodes[0]!.type).toBe("square");
    expect(
      engine.documentStore.getDocument().nodes.some((n) => n.type === IMAGE_TYPE_ID),
    ).toBe(false);
    expect(
      engine.documentStore.getDocument().nodes.some((n) => n.type === CODE_BLOCK_TYPE_ID),
    ).toBe(false);
  });

  it("claims corrupt diagram MIME without execute or text fallthrough", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    const { event, preventDefault } = makePasteEvent({
      diagramMime: "{not-valid",
      text: "would create code-block",
    });

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } })).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("creates a code-block from plain text", () => {
    const engine = setupEngine();
    const { event, preventDefault } = makePasteEvent({ text: "console.log(1)" });

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 16, y: 32 } })).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(CODE_BLOCK_TYPE_ID);
    expect(getCodeBlockPayload(String(node.id)).content).toBe("console.log(1)");
    expect(getCodeBlockPayload(String(node.id)).language).toBeUndefined();
  });

  it("tags language json when pasted text is JSON", () => {
    const engine = setupEngine();
    const { event } = makePasteEvent({ text: '{"ok":true}' });

    handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } });
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(getCodeBlockPayload(String(node.id)).language).toBe("json");
  });

  it("updates a single selected code-block in place", () => {
    const engine = setupEngine();
    const createCmd = createCreateCodeBlockCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      { x: 0, y: 0 },
      "old",
      "typescript",
    );
    engine.execute(createCmd);
    const nodeId = engine.documentStore.getDocument().nodes[0]!.id;
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    const { event, preventDefault } = makePasteEvent({ text: "new content" });
    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 99, y: 99 } })).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(getCodeBlockPayload(String(nodeId))).toEqual({
      content: "new content",
      language: "typescript",
    });
  });

  it("in-place paste sets language json when text is JSON", () => {
    const engine = setupEngine();
    const createCmd = createCreateCodeBlockCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      { x: 0, y: 0 },
      "old",
      "typescript",
    );
    engine.execute(createCmd);
    const nodeId = engine.documentStore.getDocument().nodes[0]!.id;
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });

    const { event } = makePasteEvent({ text: "[1]" });
    handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } });
    expect(getCodeBlockPayload(String(nodeId)).language).toBe("json");
  });

  it("Property 5: prefers image over text when both are present", async () => {
    const engine = setupEngine();
    const onError = vi.fn();
    const { event, preventDefault } = makePasteEvent({
      text: "ignored text",
      imageFile: tinyPngFile(),
    });

    // Mock Image decode for jsdom
    const OriginalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 1;
      naturalHeight = 1;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 10, y: 20 }, onError })).toBe(
      true,
    );
    expect(preventDefault).toHaveBeenCalled();

    await vi.waitFor(() => {
      expect(engine.documentStore.getDocument().nodes.length).toBe(1);
    });

    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(IMAGE_TYPE_ID);
    expect(onError).not.toHaveBeenCalled();

    globalThis.Image = OriginalImage;
  });

  it("falls back to Clipboard API when paste event only hints image MIME", async () => {
    const engine = setupEngine();
    const onError = vi.fn();
    const file = tinyPngFile();
    const preventDefault = vi.fn();
    const dataTransfer = {
      items: [],
      types: ["image/png"],
      files: [] as unknown as FileList,
      getData: () => "",
    } as unknown as DataTransfer;

    const OriginalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 1;
      naturalHeight = 1;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const clipboard = {
      read: vi.fn(async () => [
        {
          types: ["image/png"],
          getType: async () => file,
        },
      ]),
    };
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard,
    });

    expect(
      handleDiagramPaste({
        engine,
        event: { clipboardData: dataTransfer, target: document.body, preventDefault },
        insertionPoint: { x: 5, y: 6 },
        onError,
      }),
    ).toBe(true);
    expect(preventDefault).toHaveBeenCalled();

    await vi.waitFor(() => {
      expect(engine.documentStore.getDocument().nodes.length).toBe(1);
    });
    expect(engine.documentStore.getDocument().nodes[0]!.type).toBe(IMAGE_TYPE_ID);
    expect(onError).not.toHaveBeenCalled();
    expect(clipboard.read).toHaveBeenCalled();

    vi.unstubAllGlobals();
    globalThis.Image = OriginalImage;
  });

  it("readImageFileViaClipboardApi returns null when read is unavailable", async () => {
    expect(await readImageFileViaClipboardApi(null)).toBeNull();
    expect(await readImageFileViaClipboardApi({} as Clipboard)).toBeNull();
  });

  it("returns false for empty clipboard", () => {
    const engine = setupEngine();
    const { event, preventDefault } = makePasteEvent({ text: "" });
    expect(handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } })).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("does not update non-code-block selection; creates a new code-block", () => {
    const engine = setupEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    const { event } = makePasteEvent({ text: "fresh" });
    handleDiagramPaste({ engine, event, insertionPoint: { x: 0, y: 0 } });
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);
    const code = engine.documentStore.getDocument().nodes.find((n) => n.type === CODE_BLOCK_TYPE_ID);
    expect(code).toBeDefined();
  });
});
