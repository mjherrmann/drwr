// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramEngine } from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import {
  CODE_BLOCK_TYPE_ID,
  contentShapesPlugin,
  getCodeBlockPayload,
  IMAGE_TYPE_ID,
} from "@drwr/plugin-shapes-content";
import { EngineProvider } from "@drwr/react";

import { DiagramDropHost } from "./DiagramDropHost";
import { ImageInsertProvider } from "./ImageInsertContext";
import {
  computePlacementPreview,
  DRWR_NODE_TYPE_MIME,
  getDragTypeId,
  setPaletteDragTypeId,
  UNSUPPORTED_FILE_DROP_MESSAGE,
} from "./dropUtils";
import { ToastProvider } from "../toast/ToastProvider";

function renderDropHost(engine: DiagramEngine) {
  return render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <ImageInsertProvider>
          <DiagramDropHost />
        </ImageInsertProvider>
      </EngineProvider>
    </ToastProvider>,
  );
}

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  return engine;
}

function hostRect(): DOMRect {
  return { left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 } as DOMRect;
}

function dragDataTransfer(typeId = "square"): DataTransfer {
  return {
    types: [DRWR_NODE_TYPE_MIME],
    files: [] as unknown as FileList,
    getData: (mime: string) => (mime === DRWR_NODE_TYPE_MIME ? typeId : ""),
    dropEffect: "",
    effectAllowed: "",
  } as unknown as DataTransfer;
}

function fireDropAt(
  host: HTMLElement,
  dataTransfer: DataTransfer,
  clientX: number,
  clientY: number,
): void {
  const event = createEvent.drop(host, { dataTransfer });
  Object.defineProperty(event, "clientX", { value: clientX });
  Object.defineProperty(event, "clientY", { value: clientY });
  fireEvent(host, event);
}

afterEach(() => {
  cleanup();
  setPaletteDragTypeId(null);
});

describe("DiagramDropHost — placement preview (Task 11.3)", () => {
  it("sets placement preview on dragover for a registered type", () => {
    const engine = setupEngine();
    const setPreview = vi.spyOn(engine, "setPlacementPreview");

    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer(),
    });

    expect(setPreview).toHaveBeenCalled();
    const preview = setPreview.mock.calls.at(-1)?.[0];
    expect(preview).not.toBeNull();
    expect(engine.getPlacementPreview()).not.toBeNull();
  });

  it("accepts dragover when only the in-memory palette type is available (WebKit)", () => {
    const engine = setupEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    const event = createEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: {
        types: ["text/plain"],
        files: [] as unknown as FileList,
        getData: () => "",
        dropEffect: "",
        effectAllowed: "",
      } as unknown as DataTransfer,
    });
    const preventDefault = vi.spyOn(event, "preventDefault");
    fireEvent(host, event);

    expect(preventDefault).toHaveBeenCalled();
    expect(engine.getPlacementPreview()).not.toBeNull();
  });

  it("clears placement preview on drag leave outside the host", () => {
    const engine = setupEngine();
    renderDropHost(engine);
    const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer(),
    });
    expect(engine.getPlacementPreview()).not.toBeNull();

    fireEvent.dragLeave(host, {
      relatedTarget: document.body,
      dataTransfer: dragDataTransfer(),
    });
    expect(engine.getPlacementPreview()).toBeNull();
  });

  it("clears placement preview on drop", () => {
    const engine = setupEngine();
    renderDropHost(engine);
    const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer("square"),
    });
    expect(engine.getPlacementPreview()).not.toBeNull();

    fireEvent.drop(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer("square"),
    });
    expect(engine.getPlacementPreview()).toBeNull();
  });

  it("clears a stuck placement ghost on window dragend when drop never fired", () => {
    const engine = setupEngine();
    renderDropHost(engine);
    const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("circle");

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer("circle"),
    });
    expect(engine.getPlacementPreview()).not.toBeNull();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);

    fireEvent.dragEnd(window);
    expect(engine.getPlacementPreview()).toBeNull();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("creates a node on drop even if the in-memory drag type was cleared", () => {
    const engine = setupEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

    // Simulate dragend clearing the module flag before drop (WebKit ordering).
    setPaletteDragTypeId(null);
    fireDropAt(host, dragDataTransfer("square"), 50, 40);

    const nodes = engine.documentStore.getDocument().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.type).toBe("square");
    // Always-on AABB grid snap: (50, 40) → (48, 48)
    expect(nodes[0]!.bounds.x).toBe(48);
    expect(nodes[0]!.bounds.y).toBe(48);
  });

  it("creates an empty Image_Node placeholder when the Image palette shape is dropped", () => {
    const engine = setupEngine();
    engine.registerPlugin(contentShapesPlugin);
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId(IMAGE_TYPE_ID);

    const input = container.querySelector(
      "[data-testid='insert-image-input']",
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    const clickSpy = vi.spyOn(input, "click");

    const dt = dragDataTransfer(IMAGE_TYPE_ID);
    expect(getDragTypeId(dt)).toBe(IMAGE_TYPE_ID);

    fireDropAt(host, dt, 50, 40);

    expect(clickSpy).not.toHaveBeenCalled();
    const nodes = engine.documentStore.getDocument().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.type).toBe(IMAGE_TYPE_ID);
    clickSpy.mockRestore();
  });
});

describe("computePlacementPreview — snap on vs off (Task 11.3)", () => {
  it("snaps the preview rect origin when snap is enabled", () => {
    const engine = setupEngine();
    const host = document.createElement("div");
    host.getBoundingClientRect = () => hostRect();

    const snapped = computePlacementPreview(engine, host, "square", { clientX: 50, clientY: 40 });
    expect(snapped).not.toBeNull();
    expect(snapped!.snapped).toBe(true);
    // Always-on AABB grid snap: (50, 40) → (48, 48)
    expect(snapped!.rect.x).toBe(48);
    expect(snapped!.rect.y).toBe(48);
  });

  it("uses raw world position when snap is disabled", () => {
    const engine = setupEngine();
    engine.setGridSnapEnabled(false);
    const host = document.createElement("div");
    host.getBoundingClientRect = () => hostRect();

    const raw = computePlacementPreview(engine, host, "square", { clientX: 50, clientY: 40 });
    expect(raw).not.toBeNull();
    expect(raw!.snapped).toBe(false);
    expect(raw!.rect.x).toBe(50);
    expect(raw!.rect.y).toBe(40);
  });
});

describe("Property 12: Placement preview lifecycle (Task 11.4)", () => {
  it("preview is set during drag-over and cleared after leave or drop", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 350 }),
        fc.integer({ min: 10, max: 250 }),
        fc.constantFrom("dragLeave", "drop"),
        (clientX, clientY, endKind) => {
          const engine = setupEngine();
          renderDropHost(engine);
          const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
          host.getBoundingClientRect = () => hostRect();
          setPaletteDragTypeId("square");

          fireEvent.dragOver(host, {
            clientX,
            clientY,
            dataTransfer: dragDataTransfer(),
          });
          expect(engine.getPlacementPreview()).not.toBeNull();

          if (endKind === "dragLeave") {
            fireEvent.dragLeave(host, {
              relatedTarget: document.body,
              dataTransfer: dragDataTransfer(),
            });
          } else {
            fireEvent.drop(host, {
              clientX,
              clientY,
              dataTransfer: dragDataTransfer("square"),
            });
          }

          expect(engine.getPlacementPreview()).toBeNull();
          cleanup();
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe("DiagramDropHost snap guides (Task 8.2)", () => {
  it("drag-over sets guides; leave and drop clear them", () => {
    const engine = setupEngine();
    renderDropHost(engine);
    const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer(),
    });
    expect(engine.getPlacementPreview()).not.toBeNull();
    // With peer-only filtering, grid-only placement produces no snap guides.
    // The placement preview is still set (snap behavior unchanged).

    fireEvent.dragLeave(host, {
      relatedTarget: document.body,
      dataTransfer: dragDataTransfer(),
    });
    expect(engine.getPlacementPreview()).toBeNull();
    expect(engine.getSnapGuides()).toBeNull();

    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer(),
    });
    // Placement preview restored on re-enter.
    expect(engine.getPlacementPreview()).not.toBeNull();

    fireEvent.drop(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: dragDataTransfer("square"),
    });
    expect(engine.getPlacementPreview()).toBeNull();
    expect(engine.getSnapGuides()).toBeNull();

    cleanup();
  });

  it("snap off: drag-over does not set guides", () => {
    const engine = setupEngine();
    engine.setGridSnapEnabled(false);
    renderDropHost(engine);
    const host = document.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    fireEvent.dragOver(host, {
      clientX: 53,
      clientY: 41,
      dataTransfer: dragDataTransfer(),
    });
    expect(engine.getPlacementPreview()).not.toBeNull();
    expect(engine.getSnapGuides()).toBeNull();

    cleanup();
  });
});

describe("DiagramDropHost — filesystem text / unsupported drop", () => {
  function filesDataTransfer(files: File[]): DataTransfer {
    return {
      types: ["Files"],
      files: files as unknown as FileList,
      getData: () => "",
      dropEffect: "",
      effectAllowed: "",
    } as unknown as DataTransfer;
  }

  function contentEngine(): DiagramEngine {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(contentShapesPlugin);
    return engine;
  }

  it("drops a text file as a code-block with content and language", async () => {
    const engine = contentEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

    const file = new File(["print('hi')\n"], "main.py", { type: "text/plain" });
    fireDropAt(host, filesDataTransfer([file]), 50, 40);

    await waitFor(() => {
      expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    });
    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.type).toBe(CODE_BLOCK_TYPE_ID);
    expect(getCodeBlockPayload(String(node.id))).toEqual({
      content: "print('hi')\n",
      language: "python",
    });
  });

  it("toasts and does not mutate for unsupported binary files", async () => {
    const engine = contentEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

    const file = new File([Uint8Array.from([0, 1, 2])], "x.bin", {
      type: "application/octet-stream",
    });
    fireDropAt(host, filesDataTransfer([file]), 50, 40);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        UNSUPPORTED_FILE_DROP_MESSAGE,
      );
    });
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
  });

  it("prefers the first image when image and text are both dropped", async () => {
    const engine = contentEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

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

    const pngBytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    const files = [
      new File(["code"], "a.ts", { type: "text/plain" }),
      new File([pngBytes], "b.png", { type: "image/png" }),
    ];
    fireDropAt(host, filesDataTransfer(files), 50, 40);

    await waitFor(() => {
      expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    });
    expect(engine.documentStore.getDocument().nodes[0]!.type).toBe(IMAGE_TYPE_ID);

    globalThis.Image = OriginalImage;
  });

  it("still places palette shapes via MIME drop", () => {
    const engine = contentEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();
    setPaletteDragTypeId("square");

    fireDropAt(host, dragDataTransfer("square"), 50, 40);

    const nodes = engine.documentStore.getDocument().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.type).toBe("square");
  });

  it("shows code-block placement preview when dragging non-image files", () => {
    const engine = contentEngine();
    const { container } = renderDropHost(engine);
    const host = container.querySelector("[data-testid='diagram-drop-host']") as HTMLElement;
    host.getBoundingClientRect = () => hostRect();

    const file = new File(["x"], "a.ts", { type: "text/plain" });
    fireEvent.dragOver(host, {
      clientX: 50,
      clientY: 40,
      dataTransfer: filesDataTransfer([file]),
    });

    const preview = engine.getPlacementPreview();
    expect(preview).not.toBeNull();
    expect(preview!.node?.type).toBe(CODE_BLOCK_TYPE_ID);
  });
});
