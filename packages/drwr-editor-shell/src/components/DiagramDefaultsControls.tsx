import { useEffect, useState } from "react";

import { useDiagramEngine } from "@drwr/react";

import { useDiagramHostElement } from "./diagramHostDom";
import { UnifiedPropertyPanels } from "./UnifiedPropertyPanels";

/**
 * Standalone document-defaults chrome (tests / embeds). Product hosts the same
 * Style / Label / Connector panels via PropertiesPanel → UnifiedPropertyPanels.
 */
export function DiagramDefaultsControls() {
  const engine = useDiagramEngine();
  const host = useDiagramHostElement();
  const [, setRevision] = useState(0);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    engine.eventBus.on("document:defaultsChanged", bump);
    engine.eventBus.on("history:changed", bump);
    engine.eventBus.on("selection:changed", bump);
    return () => {
      engine.eventBus.off("document:defaultsChanged", bump);
      engine.eventBus.off("history:changed", bump);
      engine.eventBus.off("selection:changed", bump);
    };
  }, [engine]);

  if (host === null) return null;
  return <UnifiedPropertyPanels host={host} />;
}
