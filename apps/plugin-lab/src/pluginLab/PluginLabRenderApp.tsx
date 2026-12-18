import type { ReactElement } from "react";

import { DiagramHost, EngineProvider } from "@drwr/react";

import { PluginTogglePanel } from "./PluginTogglePanel";
import { usePluginLabEngine } from "./usePluginLabEngine";
import "./PluginLab.css";

/**
 * Minimal harness: {@link DiagramHost} only (core surface + interaction), no SPA chrome.
 */
export function PluginLabRenderApp(): ReactElement {
  const lab = usePluginLabEngine({ mode: "render", installSelectionToolUi: false });

  if (lab.error !== null) {
    return (
      <div className="plugin-lab-message" role="alert">
        Plugin lab failed: {lab.error.message}
      </div>
    );
  }

  return (
    <div className="plugin-lab-shell">
      <PluginTogglePanel
        mode="render"
        ready={lab.ready}
        engine={lab.engine}
        enabledPluginIds={lab.enabledPluginIds}
        builtinToolsEnabled={lab.builtinToolsEnabled}
        onTogglePlugin={lab.togglePluginId}
        onBuiltinToolsChange={lab.setBuiltinToolsEnabled}
      />
      <div className="plugin-lab-stage plugin-lab-stage--render">
        {!lab.ready || lab.engine === null ? (
          <p className="plugin-lab-panel__hint">Building engine…</p>
        ) : (
          <EngineProvider key={lab.engineSessionKey} engine={lab.engine}>
            <DiagramHost className="plugin-lab-render-host" />
          </EngineProvider>
        )}
      </div>
    </div>
  );
}