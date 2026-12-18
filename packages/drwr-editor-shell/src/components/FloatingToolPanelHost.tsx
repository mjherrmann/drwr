/**
 * Floating_Panel_Host: mounts every Applicable_Tool with a floatingPanel surface
 * into a top-locked dock inside the clipped Diagram_Host.
 */

import { useCallback, useLayoutEffect, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";

import {
  asReactSelectionToolBinding,
  useApplicableSelectionTools,
  useDiagramEngine,
  useSelection,
  type SelectionToolUiProps,
} from "@drwr/react";

import { installSelectionToolUi } from "../selectionTools/installSelectionToolUi";
import { useDiagramHostElement } from "./diagramHostDom";
import "./FloatingSelectionToolbarDock.css";

/**
 * Compute left offset so the dock is viewport-centered horizontally
 * while remaining absolutely positioned inside the diagram host.
 */
function useViewportCenterLeft(host: HTMLElement | null): number | undefined {
  const [left, setLeft] = useState<number | undefined>(undefined);

  const compute = useCallback(() => {
    if (host === null) return;
    const hostRect = host.getBoundingClientRect();
    setLeft(window.innerWidth / 2 - hostRect.left);
  }, [host]);

  useLayoutEffect(() => {
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [compute]);

  return left;
}

/** Selection panel on top, align-distribute below in the vertical dock. */
const FLOATING_DOCK_ORDER: Readonly<Record<string, number>> = {
  "group-tools": 0,
  "align-distribute": 1,
};

function floatingDockOrder(toolId: string): number {
  return FLOATING_DOCK_ORDER[toolId] ?? 100;
}

export function FloatingToolPanelHost() {
  const engine = useDiagramEngine();
  installSelectionToolUi(
    engine.pluginHost.selectionToolUiRegistry,
    engine.pluginHost.toolRegistry,
  );
  const selection = useSelection();
  const { applicableTools } = useApplicableSelectionTools();
  const uiRegistry = engine.pluginHost.selectionToolUiRegistry;
  const host = useDiagramHostElement();
  const centerLeft = useViewportCenterLeft(host);

  const floatingTools = applicableTools
    .filter((tool) => tool.surfaces.includes("floatingPanel"))
    .slice()
    .sort((a, b) => floatingDockOrder(a.toolId) - floatingDockOrder(b.toolId));

  if (host === null || floatingTools.length === 0) return null;

  return createPortal(
    <div
      className="floating-selection-toolbar-dock"
      data-testid="floating-selection-toolbar-dock"
      style={
        centerLeft !== undefined
          ? { left: centerLeft, transform: "translateX(-50%)" }
          : { left: "50%", transform: "translateX(-50%)" }
      }
    >
      {floatingTools.map((tool) => {
        const binding = asReactSelectionToolBinding(uiRegistry.get(tool.toolId));
        const Component = binding?.FloatingPanel as
          | ComponentType<SelectionToolUiProps>
          | undefined;
        if (Component === undefined) return null;
        const props: SelectionToolUiProps = {
          tool,
          selection,
          applyMode: tool.applyMode ?? "selectionAsUnit",
          engine,
        };
        return <Component key={tool.toolId} {...props} />;
      })}
    </div>,
    host,
  );
}
