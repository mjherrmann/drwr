// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  createNodeRecord,
  DiagramEngine,
  type DiagramPlugin,
  type NodeRecord,
  type NodeTypeDefinition,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { contentShapesPlugin } from "@drwr/plugin-shapes-content";
import { connectorsPlugin, LINE_TOOL_ID } from "@drwr/plugin-connectors";
import { EngineProvider } from "@drwr/react";

import { DRWR_NODE_TYPE_MIME } from "./dropUtils";
import { ShapeToolbar } from "./ShapeToolbar";
import {
  SHAPE_TOOLBAR_DEFAULT_WIDTH_PX,
  SHAPE_TOOLBAR_WIDTH_STORAGE_KEY,
} from "./shapeToolbarWidth";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? "";
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

afterEach(() => {
  cleanup();
  try {
    localStorage.removeItem(SHAPE_TOOLBAR_WIDTH_STORAGE_KEY);
  } catch {
    // jsdom / Node localStorage may be unavailable.
  }
  document.documentElement.classList.remove("shape-toolbar-resizing");
});

const SVG_NS = "http://www.w3.org/2000/svg";

function testNodeType(typeId: string, label: string, category: string): NodeTypeDefinition {
  return {
    typeId,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? (`${typeId}-placeholder` as NodeRecord["id"]),
        type: typeId,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: 80, height: 80 },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: () => [],
    palette: { typeId, label, category },
    renderers: {
      svg: {
        drawLocal(group, node): void {
          const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
          rect.setAttribute("width", String(node.bounds.width));
          rect.setAttribute("height", String(node.bounds.height));
          group.appendChild(rect);
        },
      },
      canvas2d: { drawLocal: () => {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

/** A plugin registering one node type per `{ typeId, label, category }` spec. */
function categoryPlugin(
  specs: readonly { typeId: string; label: string; category: string }[],
): DiagramPlugin {
  return {
    id: `test-plugin-${specs.map((s) => s.typeId).join("-")}`,
    install(ctx): void {
      for (const spec of specs) {
        ctx.nodeRegistry.register(testNodeType(spec.typeId, spec.label, spec.category));
      }
    },
  };
}

function renderWithEngine(engine: DiagramEngine, ui: React.ReactElement) {
  return render(<EngineProvider engine={engine}>{ui}</EngineProvider>);
}

describe("ShapeToolbar", () => {
  it("lists palette items from the node registry", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    renderWithEngine(engine, <ShapeToolbar />);

    expect(screen.getByRole("button", { name: "Square" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rectangle" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Diamond" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parallelogram" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Triangle" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pentagon" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hexagon" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Octagon" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Circle" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cylinder" })).toBeInTheDocument();
  });

  it("marks palette buttons as draggable with type ids", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    renderWithEngine(engine, <ShapeToolbar />);

    const square = screen.getByRole("button", { name: "Square" });
    expect(square).toHaveAttribute("draggable", "true");
    expect(square).toHaveAttribute("data-type-id", "square");
  });

  it("renders a preview svg tile per palette button", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    const square = screen.getByRole("button", { name: "Square" });
    expect(square.querySelector("svg[data-preview-type-id='square']")).not.toBeNull();
    expect(container.querySelectorAll("svg[data-preview-type-id]").length).toBeGreaterThan(0);
  });

  it("uses label-only titles without shortcut parentheticals", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    renderWithEngine(engine, <ShapeToolbar />);

    for (const label of ["Square", "Rectangle", "Diamond"]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveAttribute("title", label);
      expect(button.getAttribute("title")).not.toMatch(/\(.+\)/);
    }
  });

  it("exposes a resize handle and widens the panel on drag", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    renderWithEngine(engine, <ShapeToolbar />);

    const toolbar = screen.getByTestId("shape-toolbar");
    const handle = screen.getByTestId("shape-toolbar-resize-handle");
    expect(handle).toHaveAttribute("role", "separator");
    expect(toolbar.style.getPropertyValue("--shape-toolbar-width")).toBe(
      `${SHAPE_TOOLBAR_DEFAULT_WIDTH_PX}px`,
    );

    act(() => {
      handle.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          button: 0,
          clientX: 200,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          clientX: 280,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          clientX: 280,
        }),
      );
    });

    expect(toolbar.style.getPropertyValue("--shape-toolbar-width")).toBe(
      `${SHAPE_TOOLBAR_DEFAULT_WIDTH_PX + 80}px`,
    );
    expect(handle).toHaveAttribute(
      "aria-valuenow",
      String(SHAPE_TOOLBAR_DEFAULT_WIDTH_PX + 80),
    );
  });
});

describe("ShapeToolbar — palette groups and drag integration", () => {
  function engineWithBasicAndFlowchart(): DiagramEngine {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(
      categoryPlugin([{ typeId: "flow-process", label: "Process", category: "flowchart" }]),
    );
    return engine;
  }

  it("renders one section per palette category", () => {
    const engine = engineWithBasicAndFlowchart();
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    expect(container.querySelectorAll("details.shape-toolbar__group")).toHaveLength(3);
  });

  it("places basic then common before other groups in DOM order", () => {
    const engine = engineWithBasicAndFlowchart();
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    const headers = [...container.querySelectorAll("summary.shape-toolbar__group-header")].map(
      (el) => el.textContent,
    );
    expect(headers).toEqual(["Basic", "Common", "Flowchart"]);
  });

  it("opens basic and common groups by default", () => {
    const engine = engineWithBasicAndFlowchart();
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    const sections = [...container.querySelectorAll<HTMLDetailsElement>(
      "details.shape-toolbar__group",
    )];
    const basicSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Basic",
    )!;
    const commonSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Common",
    )!;
    const flowSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Flowchart",
    )!;

    expect(basicSection.open).toBe(true);
    expect(commonSection.open).toBe(true);
    expect(flowSection.open).toBe(false);
  });

  it("expands only the toggled non-pinned group", () => {
    const engine = engineWithBasicAndFlowchart();
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    const sections = [...container.querySelectorAll<HTMLDetailsElement>(
      "details.shape-toolbar__group",
    )];
    const basicSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Basic",
    )!;
    const commonSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Common",
    )!;
    const flowSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Flowchart",
    )!;

    fireEvent.click(within(flowSection).getByText("Flowchart"));

    expect(flowSection.open).toBe(true);
    expect(basicSection.open).toBe(true);
    expect(commonSection.open).toBe(true);
  });

  it("exposes accessible names on palette buttons", () => {
    const engine = engineWithBasicAndFlowchart();
    renderWithEngine(engine, <ShapeToolbar />);

    expect(screen.getByRole("button", { name: "Square" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Process" })).toBeInTheDocument();
  });

  it("renders a preview svg matching each item type id", () => {
    const engine = engineWithBasicAndFlowchart();
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    for (const item of engine.pluginHost.nodeRegistry.getPaletteItems()) {
      const button = container.querySelector<HTMLButtonElement>(
        `button[data-type-id='${item.typeId}']`,
      )!;
      expect(button).not.toBeNull();
      expect(button.querySelector(`svg[data-preview-type-id='${item.typeId}']`)).not.toBeNull();
    }
  });

  it("places a shape via touch pointer drag onto the diagram drop host", () => {
    if (typeof globalThis.PointerEvent === "undefined") {
      class PointerEventPolyfill extends MouseEvent {
        readonly pointerId: number;
        readonly pointerType: string;
        constructor(type: string, params: PointerEventInit = {}) {
          super(type, params);
          this.pointerId = params.pointerId ?? 1;
          this.pointerType = params.pointerType ?? "";
        }
      }
      globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
    }

    const engine = engineWithBasicAndFlowchart();
    const host = document.createElement("div");
    host.setAttribute("data-testid", "diagram-drop-host");
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
    document.body.appendChild(host);

    const onPlace = vi.fn();
    renderWithEngine(engine, <ShapeToolbar onPlaceGestureEnd={onPlace} />);
    const square = screen.getByRole("button", { name: "Square" });
    (square as HTMLButtonElement).setPointerCapture = vi.fn();

    square.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        clientX: 10,
        clientY: 10,
        button: 0,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        clientX: 40,
        clientY: 40,
      }),
    );
    expect(onPlace).toHaveBeenCalledTimes(0);

    window.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        clientX: 200,
        clientY: 150,
      }),
    );

    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.documentStore.getDocument().nodes[0]!.type).toBe("square");
    host.remove();
  });

  it("preserves draggable attributes and drag payload mime type", () => {
    const engine = engineWithBasicAndFlowchart();
    renderWithEngine(engine, <ShapeToolbar />);

    const square = screen.getByRole("button", { name: "Square" });
    expect(square).toHaveAttribute("draggable", "true");
    expect(square).toHaveAttribute("data-type-id", "square");

    const setData = vi.fn();
    fireEvent.dragStart(square, {
      dataTransfer: {
        setData,
        setDragImage: vi.fn(),
        effectAllowed: "",
        types: [],
      },
    });
    expect(setData).toHaveBeenCalledWith(DRWR_NODE_TYPE_MIME, "square");
    expect(setData).toHaveBeenCalledWith("text/plain", "square");
  });

  it("keeps the Image palette tile draggable (empty placeholder on canvas drop)", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(contentShapesPlugin);
    renderWithEngine(engine, <ShapeToolbar />);

    const image = screen.getByRole("button", { name: "Image" });
    expect(image).toHaveAttribute("draggable", "true");
    expect(image).toHaveAttribute("title", "Image");

    const setData = vi.fn();
    fireEvent.dragStart(image, {
      dataTransfer: {
        setData,
        setDragImage: vi.fn(),
        effectAllowed: "",
        types: [],
      },
    });
    expect(setData).toHaveBeenCalledWith(DRWR_NODE_TYPE_MIME, "image");
  });

  it("keeps the Line palette tile draggable and click activates draw-line", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    renderWithEngine(engine, <ShapeToolbar />);

    const line = screen.getByRole("button", { name: "Line" });
    expect(line).toHaveAttribute("draggable", "true");
    expect(line).toHaveAttribute("data-type-id", "line");

    const setData = vi.fn();
    fireEvent.dragStart(line, {
      dataTransfer: {
        setData,
        setDragImage: vi.fn(),
        effectAllowed: "",
        types: [],
      },
    });
    expect(setData).toHaveBeenCalledWith(DRWR_NODE_TYPE_MIME, "line");
    expect(setData).toHaveBeenCalledWith("text/plain", "line");

    fireEvent.click(line);
    expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe(LINE_TOOL_ID);
  });
});

const categoryArb = fc.uniqueArray(
  fc
    .string({ minLength: 1, maxLength: 6 })
    .filter(
      (s) =>
        s.trim().length > 0 && s !== "basic" && s !== "common" && s !== "content",
    ),
  { minLength: 1, maxLength: 4 },
);

describe("Property 5: All groups visible", () => {
  it("renders one details section per distinct category with all items", () => {
    fc.assert(
      fc.property(categoryArb, (categories) => {
        const specs = [
          { typeId: "basic-a", label: "Basic A", category: "basic" },
          ...categories.map((category, index) => ({
            typeId: `type-${index}`,
            label: `Type ${index}`,
            category,
          })),
        ];

        const engine = new DiagramEngine();
        engine.registerPlugin(categoryPlugin(specs));
        const { container } = renderWithEngine(engine, <ShapeToolbar />);

        const distinctCategories = new Set(specs.map((s) => s.category));
        expect(container.querySelectorAll("details.shape-toolbar__group")).toHaveLength(
          distinctCategories.size,
        );
        for (const spec of specs) {
          expect(
            container.querySelector(`button[data-type-id='${spec.typeId}']`),
          ).not.toBeNull();
        }

        cleanup();
      }),
      { numRuns: 25 },
    );
  });
});

describe("Property 7: Default disclosure state", () => {
  it("opens basic, common, and content groups on first render", () => {
    fc.assert(
      fc.property(categoryArb, (categories) => {
        const specs = [
          { typeId: "basic-a", label: "Basic A", category: "basic" },
          { typeId: "common-a", label: "Common A", category: "common" },
          { typeId: "content-a", label: "Content A", category: "content" },
          ...categories.map((category, index) => ({
            typeId: `type-${index}`,
            label: `Type ${index}`,
            category,
          })),
        ];

        const engine = new DiagramEngine();
        engine.registerPlugin(categoryPlugin(specs));
        const { container } = renderWithEngine(engine, <ShapeToolbar />);

        const sections = [...container.querySelectorAll<HTMLDetailsElement>(
          "details.shape-toolbar__group",
        )];
        for (const section of sections) {
          const header = section.querySelector("summary")?.textContent ?? "";
          if (header === "Basic" || header === "Common" || header === "Content") {
            expect(section.open).toBe(true);
          } else {
            expect(section.open).toBe(false);
          }
        }

        cleanup();
      }),
      { numRuns: 25 },
    );
  });
});

describe("Property 8: Independent group toggle", () => {
  it("toggling one group leaves the other groups' open state unchanged", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(
      categoryPlugin([
        { typeId: "basic-a", label: "Basic A", category: "basic" },
        { typeId: "flow-a", label: "Flow A", category: "flowchart" },
      ]),
    );
    const { container } = renderWithEngine(engine, <ShapeToolbar />);

    const sections = [...container.querySelectorAll<HTMLDetailsElement>(
      "details.shape-toolbar__group",
    )];
    const basicSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Basic",
    )!;
    const flowSection = sections.find(
      (s) => s.querySelector("summary")?.textContent === "Flowchart",
    )!;

    expect(basicSection.open).toBe(true);
    expect(flowSection.open).toBe(false);

    fireEvent.click(within(flowSection).getByText("Flowchart"));

    expect(flowSection.open).toBe(true);
    expect(basicSection.open).toBe(true);
  });
});

describe("Property 9: Drag contract preserved", () => {
  it("keeps draggable, data-type-id, and accessible name per entry", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }).filter((s) => s.trim().length > 0), {
          minLength: 1,
          maxLength: 4,
        }),
        (labels) => {
          const specs = labels.map((label, index) => ({
            typeId: `type-${index}`,
            label,
            category: "basic",
          }));

          const engine = new DiagramEngine();
          engine.registerPlugin(categoryPlugin(specs));
          const { container } = renderWithEngine(engine, <ShapeToolbar />);

          for (const spec of specs) {
            const button = container.querySelector<HTMLButtonElement>(
              `button[data-type-id='${spec.typeId}']`,
            )!;
            expect(button).not.toBeNull();
            expect(button.getAttribute("draggable")).toBe("true");
            expect(button.getAttribute("data-type-id")).toBe(spec.typeId);
            expect(button.getAttribute("aria-label")).toBe(spec.label);
          }

          cleanup();
        },
      ),
      { numRuns: 25 },
    );
  });
});
