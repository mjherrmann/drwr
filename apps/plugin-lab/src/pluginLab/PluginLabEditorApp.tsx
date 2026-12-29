import { useEffect, type ReactElement } from "react";

import { OpenDocumentSetProvider } from "@drwr/editor-shell";
import { EditorLayout } from "@drwr/editor-shell";
import { registerHooks, deregisterHooks } from "@drwr/editor-shell";
import { PluginTogglePanel } from "./PluginTogglePanel";
import { PluginLabEngineStage } from "./PluginLabEngineStage";
import { usePluginLabEngine } from "./usePluginLabEngine";
import { useToast } from "@drwr/editor-shell";
import "./PluginLab.css";

/** Full editor harness: {@link EditorLayout} with plugin toggles. */
export function PluginLabEditorApp(): ReactElement {
  const { showToast } = useToast();
  const lab = usePluginLabEngine({ mode: "editor", installSelectionToolUi: true });

  useEffect(() => {
    registerHooks({ showToast, getEngine: () => lab.engine });
    return () => {
      deregisterHooks("showToast");
    };
  }, [lab.engine, showToast]);

  return (
    <div className="plugin-lab-shell plugin-lab-shell--editor">
      <PluginTogglePanel
        mode="editor"
        ready={lab.ready}
        engine={lab.engine}
        enabledPluginIds={lab.enabledPluginIds}
        onTogglePlugin={lab.togglePluginId}
      />
      <PluginLabEngineStage lab={lab} className="plugin-lab-stage">
        <OpenDocumentSetProvider initialIds={lab.initialOpenIds}>
          <EditorLayout />
        </OpenDocumentSetProvider>
      </PluginLabEngineStage>
    </div>
  );
}