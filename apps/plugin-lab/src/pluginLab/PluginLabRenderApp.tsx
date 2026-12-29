import type { ReactElement } from "react";

import { DiagramHost } from "@drwr/react";

import { PluginTogglePanel } from "./PluginTogglePanel";
import { PluginLabEngineStage } from "./PluginLabEngineStage";
import { usePluginLabEngine } from "./usePluginLabEngine";
import "./PluginLab.css";

/**
 * Minimal harness: {@link DiagramHost} only (core surface + interaction), no SPA chrome.
 */
export function PluginLabRenderApp(): ReactElement {
  const lab = usePluginLabEngine({ mode: "render", installSelectionToolUi: false });

  return (
    <div className="plugin-lab-shell">
      <PluginTogglePanel
        mode="render"
        ready={lab.ready}
        engine={lab.engine}
        enabledPluginIds={lab.enabledPluginIds}
        onTogglePlugin={lab.togglePluginId}
      />
      <PluginLabEngineStage
        lab={lab}
        className="plugin-lab-stage plugin-lab-stage--render"
      >
        <DiagramHost className="plugin-lab-render-host" />
      </PluginLabEngineStage>
    </div>
  );
}