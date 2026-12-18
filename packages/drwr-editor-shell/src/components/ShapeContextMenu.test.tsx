// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  InMemoryTemplateCatalogStore,
  asNodeId,
  createNodeRecord,
  sortedSceneItemsForRender,
  type ContextMenuRequestedPayload,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { ShapeContextMenu } from "./ShapeContextMenu";

afterEach(() => {
  cleanup();
});

const MENU_ITEMS = [
  "Bring to Front",
  "Bring Forward",
  "Send Backward",
  "Send to Back",
  "Delete",
  "Duplicate",
] as const;

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
      zIndex: 0,
    }),
  );
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n2"),
      type: "square",
      bounds: { x: 100, y: 0, width: 80, height: 80 },
      zIndex: 1,
    }),
  );
  return engine;
}

function paintOrderIds(engine: DiagramEngine): string[] {
  return sortedSceneItemsForRender(engine.documentStore.getDocument()).map((item) =>
    item.kind === "node" ? String(item.node.id) : String(item.connector.id),
  );
}

function renderMenu(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <ShapeContextMenu />
    </EngineProvider>,
  );
}

function openMenu(
  engine: DiagramEngine,
  payload?: Partial<Extract<ContextMenuRequestedPayload, { kind: "node" }>>,
) {
  const request: ContextMenuRequestedPayload = {
    kind: "node",
    nodeId: asNodeId("n1"),
    clientX: 120,
    clientY: 80,
    ...payload,
  };
  act(() => {
    engine.eventBus.emit("contextmenu:requested", request);
  });
  return request;
}

describe("ShapeContextMenu (Task 7.5)", () => {
  it("renders null when no context menu request is active", () => {
    const engine = setupEngine();
    renderMenu(engine);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("renders six menu items when a request is active", () => {
    const engine = setupEngine();
    renderMenu(engine);
    openMenu(engine);

    const menu = screen.getByRole("menu");
    expect(menu).toHaveClass("context-menu");
    expect(menu).toHaveStyle({ left: "120px", top: "80px" });

    for (const label of MENU_ITEMS) {
      expect(screen.getByRole("menuitem", { name: label })).toBeInTheDocument();
    }
    expect(screen.getAllByRole("menuitem")).toHaveLength(6);
  });

  it("dispatches z-order commands through engine.execute", () => {
    const cases = [
      { label: "Bring to Front" as const, nodeId: asNodeId("n1"), setup: () => setupEngine() },
      { label: "Bring Forward" as const, nodeId: asNodeId("n1"), setup: () => setupEngine() },
      {
        label: "Send Backward" as const,
        nodeId: asNodeId("n2"),
        setup: () => setupEngine(),
      },
      { label: "Send to Back" as const, nodeId: asNodeId("n2"), setup: () => setupEngine() },
    ] as const;

    for (const { label, nodeId, setup } of cases) {
      const engine = setup();
      const execute = vi.spyOn(engine, "execute");
      renderMenu(engine);
      openMenu(engine, { nodeId });

      act(() => {
        fireEvent.click(screen.getByRole("menuitem", { name: label }));
      });
      expect(execute).toHaveBeenCalledTimes(1);
      expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "zIndexScene" });
      cleanup();
    }
  });

  it("keeps the menu open on pointerdown over menuitem text so z-order click runs", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderMenu(engine);
    openMenu(engine, { nodeId: asNodeId("n2") });

    const item = screen.getByRole("menuitem", { name: "Send to Back" });
    const textNode = item.firstChild;
    expect(textNode).not.toBeNull();
    expect(textNode).toBeInstanceOf(Text);

    act(() => {
      fireEvent.pointerDown(textNode as Text);
    });
    expect(screen.getByRole("menu")).toBeInTheDocument();

    act(() => {
      fireEvent.click(item);
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "zIndexScene" });
    expect(paintOrderIds(engine)).toEqual(["n2", "n1"]);
  });

  it("dispatches delete through engine.execute", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    renderMenu(engine);
    openMenu(engine);

    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "removeNode" });
  });

  it("dispatches multi-delete through deleteSelection command", () => {
    const engine = setupEngine();
    engine.setSelection({ nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] });
    const execute = vi.spyOn(engine, "execute");
    const setSelection = vi.spyOn(engine, "setSelection");
    renderMenu(engine);
    openMenu(engine);

    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "deleteSelection" });
    expect(setSelection).toHaveBeenCalledWith({ nodeIds: [], connectorIds: [], groupIds: [] });
  });

  it("dispatches duplicate and re-selects the clone", () => {
    const engine = setupEngine();
    const execute = vi.spyOn(engine, "execute");
    const setSelection = vi.spyOn(engine, "setSelection");
    renderMenu(engine);
    openMenu(engine);

    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "addNode" });
    expect(setSelection).toHaveBeenCalledWith(
      expect.objectContaining({ connectorIds: [] }),
    );
  });

  it("dispatches multi-duplicate and re-selects all clones", () => {
    const engine = setupEngine();
    engine.setSelection({ nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] });
    const execute = vi.spyOn(engine, "execute");
    const setSelection = vi.spyOn(engine, "setSelection");
    renderMenu(engine);
    openMenu(engine);

    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toMatchObject({ kind: "duplicateSelection" });
    expect(setSelection).toHaveBeenCalledWith(
      expect.objectContaining({ connectorIds: [], nodeIds: expect.any(Array) }),
    );
    expect(setSelection.mock.calls[0]![0].nodeIds).toHaveLength(2);
  });

  it("closes the menu when a command factory returns null", () => {
    const engine = setupEngine();
    renderMenu(engine);
    openMenu(engine, { nodeId: asNodeId("missing") });

    fireEvent.click(screen.getByRole("menuitem", { name: "Bring to Front" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Escape", () => {
    const engine = setupEngine();
    renderMenu(engine);
    openMenu(engine);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on pointerdown outside the menu", () => {
    const engine = setupEngine();
    renderMenu(engine);
    openMenu(engine);

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not close on pointerdown inside the menu", () => {
    const engine = setupEngine();
    renderMenu(engine);
    openMenu(engine);

    fireEvent.pointerDown(screen.getByRole("menu"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});

describe("Property 11: Menu lifecycle (Task 7.6)", () => {
  it("item activate, Escape, or outside click closes the menu", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("item", "escape", "outside") as fc.Arbitrary<"item" | "escape" | "outside">,
        (closeKind) => {
          const engine = setupEngine();
          renderMenu(engine);
          openMenu(engine);
          expect(screen.getByRole("menu")).toBeInTheDocument();

          if (closeKind === "item") {
            act(() => {
              fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
            });
          } else if (closeKind === "escape") {
            act(() => {
              fireEvent.keyDown(window, { key: "Escape" });
            });
          } else {
            act(() => {
              fireEvent.pointerDown(document.body);
            });
          }

          expect(screen.queryByRole("menu")).not.toBeInTheDocument();
          cleanup();
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe("Save as Template (Tasks 7.1–7.2)", () => {
  function setupWithCatalog(): {
    engine: DiagramEngine;
    catalog: InMemoryTemplateCatalogStore;
  } {
    const catalog = new InMemoryTemplateCatalogStore();
    const engine = new DiagramEngine({ templateCatalog: catalog });
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: "square",
        bounds: { x: 100, y: 0, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    return { engine, catalog };
  }

  it("shows Save as Template for non-empty selection and hides when empty", () => {
    const { engine } = setupWithCatalog();
    renderMenu(engine);
    openMenu(engine);
    expect(screen.queryByRole("menuitem", { name: "Save as Template" })).not.toBeInTheDocument();

    act(() => {
      engine.setSelection({
        nodeIds: [asNodeId("n1")],
        connectorIds: [],
        groupIds: [],
      });
    });
    expect(screen.getByRole("menuitem", { name: "Save as Template" })).toBeInTheDocument();
  });

  it("saves a catalog entry without adding document groups or clearing selection", async () => {
    const { engine, catalog } = setupWithCatalog();
    const selection = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    act(() => {
      engine.setSelection(selection);
    });
    renderMenu(engine);
    openMenu(engine);

    const groupsBefore = [...(engine.documentStore.getDocument().groups ?? [])];
    const execute = vi.spyOn(engine, "execute");

    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Save as Template" }));
    });

    expect(await catalog.list()).toHaveLength(1);
    expect((await catalog.list())[0]!.name).toBe("Template 1");
    expect(engine.documentStore.getDocument().groups ?? []).toEqual(groupsBefore);
    expect(engine.getSelection()).toEqual(selection);
    expect(execute).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
