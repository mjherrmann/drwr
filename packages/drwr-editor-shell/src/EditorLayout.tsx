import { useEffect, useState, type ReactNode } from "react";

import type { DiagramEngine } from "@drwr/core";
import { useDiagramEngine } from "@drwr/react";

import { DiagramDropHost } from "./components/DiagramDropHost";
import { CodeBlockEditor } from "./components/CodeBlockEditor";
import { CodeBlockFormatToolbar } from "./components/CodeBlockFormatToolbar";
import { FloatingToolPanelHost } from "./components/FloatingToolPanelHost";
import { ImageInsertProvider } from "./components/ImageInsertContext";
import { LabelEditor } from "./components/LabelEditor";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { SaveErrorNotifier } from "./components/SaveErrorNotifier";
import { ShapeContextMenu } from "./components/ShapeContextMenu";
import { ShapeToolbar } from "./components/ShapeToolbar";
import { DocumentTabs } from "./components/DocumentTabs";
import { TopBar } from "./components/TopBar";
import { UiSlotHost } from "./components/uiSlots/UiSlotHost";
import { registerHooks, deregisterHooks } from "./features/pluginHookRegistry";
import { useToast } from "./toast/ToastProvider";
import { useActiveToolCursor } from "./components/useActiveToolCursor";
import { useDiagramUrlSync } from "./bootstrap/useDiagramUrlSync";
import { useBeforeUnloadFlush } from "./hooks/useBeforeUnloadFlush";
import { useDiagramClipboardShortcuts } from "./shortcuts/useDiagramClipboardShortcuts";
import { useDiagramDeleteShortcut } from "./shortcuts/useDiagramDeleteShortcut";
import { useDiagramKeyboardShortcuts } from "./shortcuts/useDiagramKeyboardShortcuts";

/**
 * Editor chrome: top bar, left shape toolbar, center diagram host with
 * portaled RHS floating properties. Mounts editor-wide undo/redo keyboard
 * shortcuts once (Requirement 10.1, 14.1).
 *
 * At tablet/phone breakpoints, shapes sit behind a side edge tab; the
 * Properties tab toggles the floating properties dock. Desktop shows the dock
 * always. Opening/closing is React UI state only (Requirement 9).
 */
export interface EditorLayoutProps {
  /** Product-only chrome above the top bar (e.g. locked join banner). */
  readonly beforeChrome?: ReactNode;
  /** Private app hooks (e.g. diagram asset bridge via plugin registry). */
  readonly onEngineReady?: (engine: DiagramEngine) => void | (() => void);
}

export function EditorLayout({
  beforeChrome,
  onEngineReady,
}: EditorLayoutProps = {}) {
  const engine = useDiagramEngine();
  const { showToast } = useToast();
  useDiagramKeyboardShortcuts(engine);
  useDiagramDeleteShortcut(engine);
  useDiagramClipboardShortcuts(engine);
  useBeforeUnloadFlush(engine);
  useDiagramUrlSync(engine);
  useActiveToolCursor();
  // Sync bind so restore/install initialize() always sees the live engine.
  registerHooks({ getEngine: () => engine });
  useEffect(() => {
    registerHooks({ showToast });
    // Do not deregister getEngine here — Strict Mode / showToast churn would
    // clear it while restore/initialize or paste still need the live engine.
    return () => {
      deregisterHooks("showToast");
    };
  }, [showToast]);

  useEffect(() => {
    if (onEngineReady === undefined) return;
    return onEngineReady(engine) ?? undefined;
  }, [engine, onEngineReady]);

  const [shapesDrawerOpen, setShapesDrawerOpen] = useState(false);
  const [propertiesDrawerOpen, setPropertiesDrawerOpen] = useState(false);

  const layoutClassName = [
    "editor-layout",
    shapesDrawerOpen ? "editor-layout--shapes-open" : "",
    propertiesDrawerOpen ? "editor-layout--properties-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  function closeDrawers(): void {
    setShapesDrawerOpen(false);
    setPropertiesDrawerOpen(false);
  }

  return (
    <ImageInsertProvider>
      <div className="app-shell">
        <SaveErrorNotifier />
        {beforeChrome}
        <TopBar />
        <div className={layoutClassName}>
          <div className="chrome-side-rail chrome-side-rail--shapes">
            <button
              type="button"
              className="chrome-side-tab chrome-side-tab--shapes"
              aria-expanded={shapesDrawerOpen}
              aria-controls="shape-toolbar"
              onClick={() => setShapesDrawerOpen((open) => !open)}
            >
              Shapes
            </button>
            <ShapeToolbar onPlaceGestureEnd={closeDrawers} />
          </div>
          <div className="editor-main">
            <div className="editor-workspace">
              <div className="editor-canvas-column">
                <DocumentTabs />
                <div className="editor-canvas-stack">
                  <DiagramDropHost className="diagram-host" />
                  <UiSlotHost slot="canvas.overlay" showToast={showToast} />
                  <UiSlotHost slot="canvas.chrome" showToast={showToast} />
                  <PropertiesPanel open={propertiesDrawerOpen} />
                </div>
              </div>
              <div className="chrome-side-rail chrome-side-rail--properties">
                <button
                  type="button"
                  className="chrome-side-tab chrome-side-tab--properties"
                  aria-expanded={propertiesDrawerOpen}
                  aria-controls="properties-panel"
                  onClick={() => setPropertiesDrawerOpen((open) => !open)}
                >
                  Properties
                </button>
              </div>
            </div>
          </div>
        </div>
        <ShapeContextMenu />
        <LabelEditor />
        <CodeBlockEditor />
        <CodeBlockFormatToolbar />
        <FloatingToolPanelHost />
      </div>
    </ImageInsertProvider>
  );
}
