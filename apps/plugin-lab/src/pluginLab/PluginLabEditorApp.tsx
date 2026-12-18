import { useEffect, type ReactElement } from "react";

import { EngineProvider } from "@drwr/react";

import { OpenDocumentSetProvider } from "@drwr/editor-shell";
import { EditorLayout } from "@drwr/editor-shell";
import { registerHooks, deregisterHooks } from "@drwr/editor-shell";
import { PluginTogglePanel } from "./PluginTogglePanel";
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

  if (lab.error !== null) {
    return (
      <div className="plugin-lab-message" role="alert">
        Plugin lab failed: {lab.error.message}
      </div>
    );
  }

  return (
    <div className="plugin-lab-shell plugin-lab-shell--editor">
      <PluginTogglePanel
        mode="editor"
        ready={lab.ready}
        engine={lab.engine}
        enabledPluginIds={lab.enabledPluginIds}
        builtinToolsEnabled={lab.builtinToolsEnabled}
        onTogglePlugin={lab.togglePluginId}
        onBuiltinToolsChange={lab.setBuiltinToolsEnabled}
      />
      <div className="plugin-lab-stage">
        {!lab.ready || lab.engine === null ? (
          <p className="plugin-lab-panel__hint">Building engine…</p>
        ) : (
          <EngineProvider key={lab.engineSessionKey} engine={lab.engine}>
            <OpenDocumentSetProvider initialIds={lab.initialOpenIds}>
              <EditorLayout />
            </OpenDocumentSetProvider>
          </EngineProvider>
        )}
      </div>
    </div>
  );
}