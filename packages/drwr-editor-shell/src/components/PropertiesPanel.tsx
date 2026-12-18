import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useDiagramEngine, useSelection } from "@drwr/react";

import { installSelectionToolUi } from "../selectionTools/installSelectionToolUi";
import { useDiagramHostElement } from "./diagramHostDom";
import { UnifiedPropertyPanels } from "./UnifiedPropertyPanels";
import "./PropertiesPanel.css";

export type PropertiesPanelProps = {
  /** When false at tablet/phone breakpoints, the dock is hidden (Properties tab). */
  readonly open?: boolean;
};

/**
 * Floating Properties_Host: always mounts the same Style / Label / Connector
 * movable panels. Fields dual-mode between document defaults and selection.
 */
export function PropertiesPanel({ open = true }: PropertiesPanelProps) {
  const engine = useDiagramEngine();
  installSelectionToolUi(
    engine.pluginHost.selectionToolUiRegistry,
    engine.pluginHost.toolRegistry,
  );
  useSelection();
  const host = useDiagramHostElement();
  const [, setRevision] = useState(0);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    const events = [
      "node:styled",
      "node:rotated",
      "node:scaled",
      "node:zChanged",
      "connector:routingChanged",
      "document:defaultsChanged",
      "history:changed",
      "selection:changed",
    ] as const;
    for (const event of events) {
      engine.eventBus.on(event, bump);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, bump);
      }
    };
  }, [engine]);

  if (host === null) return null;

  const dockClassName = [
    "floating-properties-dock",
    open ? "floating-properties-dock--open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return createPortal(
    <div
      id="properties-panel"
      className={dockClassName}
      data-testid="floating-properties-dock"
      aria-label="Properties"
    >
      <UnifiedPropertyPanels host={host} />
    </div>,
    host,
  );
}
