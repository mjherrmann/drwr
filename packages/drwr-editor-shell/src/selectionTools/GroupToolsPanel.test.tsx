// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  asNodeId,
  createGroupSelectionCommand,
  createLockSelectionCommand,
  createNodeRecord,
} from "@drwr/core";
import { selectionAlignPlugin } from "@drwr/plugin-selection-align";
import { selectionGroupsPlugin } from "@drwr/plugin-selection-groups";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { FloatingToolPanelHost } from "../components/FloatingToolPanelHost";
import { installSelectionToolUi } from "./installSelectionToolUi";
import { LOCK_HOLD_MS } from "./useLongPressHold";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

afterEach(() => {
  cleanup();
  document.querySelector('[data-testid="diagram-host"]')?.remove();
  vi.useRealTimers();
});

function mountDiagramHost(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('[data-testid="diagram-host"]');
  if (existing !== null) return existing;

  const host = document.createElement("div");
  host.className = "diagram-host-inner";
  host.setAttribute("data-testid", "diagram-host");
  host.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(host);
  return host;
}

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(selectionGroupsPlugin);
  engine.registerPlugin(selectionAlignPlugin);
  installSelectionToolUi(
    engine.pluginHost.selectionToolUiRegistry,
    engine.pluginHost.toolRegistry,
  );
  return engine;
}

function seedSquare(
  engine: DiagramEngine,
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
) {
  const nodeId = asNodeId(id);
  engine.documentStore.addNode(
    createNodeRecord({
      id: nodeId,
      type: "square",
      bounds,
    }),
  );
  return nodeId;
}

function renderHost(engine: DiagramEngine) {
  mountDiagramHost();
  return render(
    <EngineProvider engine={engine}>
      <FloatingToolPanelHost />
    </EngineProvider>,
  );
}

describe("GroupToolsPanel enablement", () => {
  it("shows Lock for a single node (Group disabled)", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1], connectorIds: [], groupIds: [] });

    renderHost(engine);

    expect(screen.getByTestId("selection-panel")).toBeInTheDocument();
    expect(screen.getByLabelText("Group selection")).toBeDisabled();
    expect(screen.getByLabelText("Lock selection")).toBeEnabled();
    expect(screen.getByLabelText("Unlock selection")).toBeDisabled();
  });

  it("enables Group for two or more top-layer targets", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderHost(engine);

    const panel = screen.getByTestId("selection-panel");
    expect(panel).toBeInTheDocument();
    expect(screen.getByTestId("group-tools-controls")).toBeInTheDocument();
    expect(screen.getByLabelText("Group selection")).toBeEnabled();
    expect(screen.getByLabelText("Ungroup selection")).toBeDisabled();
    expect(screen.getByLabelText("Lock selection")).toBeEnabled();
    expect(screen.getByLabelText("Unlock selection")).toBeDisabled();
  });

  it("enables Ungroup for a single top-layer group unit", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const selection = { nodeIds: [n1, n2], connectorIds: [] as const, groupIds: [] as const };
    engine.setSelection(selection);
    engine.execute(createGroupSelectionCommand(engine.documentStore, selection));

    renderHost(engine);

    expect(screen.getByLabelText("Group selection")).toBeDisabled();
    expect(screen.getByLabelText("Ungroup selection")).toBeEnabled();
    expect(screen.getByLabelText("Lock selection")).toBeEnabled();
    expect(screen.getByLabelText("Unlock selection")).toBeDisabled();
  });

  it("disables Ungroup for a templateInstance group unit", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    const selection = { nodeIds: [n1, n2], connectorIds: [] as const, groupIds: [] as const };
    engine.setSelection(selection);
    engine.execute(createGroupSelectionCommand(engine.documentStore, selection));
    const groupId = engine.getSelection().groupIds[0]!;
    const group = engine.documentStore.getGroup(groupId)!;
    engine.documentStore.removeGroup(groupId);
    engine.documentStore.addGroup({ ...group, templateInstance: true });
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [groupId] });

    renderHost(engine);

    expect(screen.getByLabelText("Ungroup selection")).toBeDisabled();
  });

  it("enables Unlock and disables Lock for a locked unit", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const selection = { nodeIds: [n1], connectorIds: [] as const, groupIds: [] as const };
    engine.setSelection(selection);
    engine.execute(createLockSelectionCommand(engine.documentStore, selection)!);

    renderHost(engine);

    expect(screen.getByLabelText("Lock selection")).toBeDisabled();
    expect(screen.getByLabelText("Unlock selection")).toBeEnabled();
  });

  it("Group click creates a unit selection", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderHost(engine);
    fireEvent.click(screen.getByLabelText("Group selection"));

    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups).toHaveLength(1);
    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [groups[0]!.id],
    });
  });
});

describe("GroupToolsPanel Lock/Unlock long-press", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("short press on Lock does nothing; hold commits once", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1], connectorIds: [], groupIds: [] });

    renderHost(engine);
    const lockBtn = screen.getByTestId("lock-selection");

    lockBtn.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }),
    );
    act(() => {
      vi.advanceTimersByTime(200);
    });
    lockBtn.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1 }),
    );
    expect(engine.documentStore.getDocument().groups ?? []).toHaveLength(0);

    lockBtn.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 2 }),
    );
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(engine.documentStore.getDocument().groups ?? []).toHaveLength(1);
    expect(engine.documentStore.getDocument().groups![0]!.locked).toBe(true);
  });

  it("hold Unlock clears the locked unit", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const selection = { nodeIds: [n1], connectorIds: [] as const, groupIds: [] as const };
    engine.setSelection(selection);
    engine.execute(createLockSelectionCommand(engine.documentStore, selection)!);

    renderHost(engine);
    const unlockBtn = screen.getByTestId("unlock-selection");

    unlockBtn.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }),
    );
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });

    expect(engine.documentStore.getDocument().groups ?? []).toHaveLength(0);
    expect(engine.getSelection().nodeIds).toEqual([n1]);
  });
});

describe("GroupToolsPanel dock and isolation", () => {
  it("sits beside the align panel in the top dock when both are visible", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 20, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    renderHost(engine);

    const dock = screen.getByTestId("floating-selection-toolbar-dock");
    const groupPanel = screen.getByTestId("selection-panel");
    const alignPanel = screen.getByTestId("alignment-panel");
    expect(dock).toContainElement(alignPanel);
    expect(dock).toContainElement(groupPanel);
    const children = [...dock.children];
    expect(children.indexOf(groupPanel)).toBeLessThan(children.indexOf(alignPanel));
  });

  it("pointer isolation stops host propagation (no marquee start)", () => {
    const engine = makeEngine();
    const n1 = seedSquare(engine, "n1", { x: 0, y: 0, width: 40, height: 40 });
    const n2 = seedSquare(engine, "n2", { x: 100, y: 0, width: 40, height: 40 });
    engine.setSelection({ nodeIds: [n1, n2], connectorIds: [], groupIds: [] });

    const host = mountDiagramHost();
    let hostSawPointerDown = false;
    host.addEventListener("pointerdown", () => {
      hostSawPointerDown = true;
    });

    render(
      <EngineProvider engine={engine}>
        <FloatingToolPanelHost />
      </EngineProvider>,
    );

    const panel = screen.getByTestId("selection-panel");
    act(() => {
      panel.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
      );
    });

    expect(hostSawPointerDown).toBe(false);
  });
});
