import { useEffect, type ReactElement } from "react";

import type { DiagramEngine } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import {
  installErrorListeners,
  resolveAndConfigureAnonymousUser,
} from "../analytics";
import { EditorLayout, type EditorLayoutProps } from "../EditorLayout";
import "../styles/index.css";
import { OpenDocumentSetProvider } from "./OpenDocumentSetProvider";
import {
  useDiagramEngineBootstrap,
  type DiagramEngineBootstrapOptions,
} from "./useDiagramEngineBootstrap";

export type EditorShellProps = DiagramEngineBootstrapOptions &
  EditorLayoutProps & {
    /** Fired once when the shell mounts (e.g. product analytics). */
    readonly onShellMount?: () => void;
  };

/** Full editor mount: engine bootstrap, tabs, canvas chrome, and toolbars. */
export function EditorShell({
  beforeChrome,
  onEngineReady,
  onShellMount,
  ...bootstrapOptions
}: EditorShellProps): ReactElement {
  const { engine, ready, error, initialOpenIds } =
    useDiagramEngineBootstrap(bootstrapOptions);

  useEffect(() => {
    installErrorListeners();
    void resolveAndConfigureAnonymousUser();
    onShellMount?.();
  }, [onShellMount]);

  if (error !== null) {
    return (
      <div className="app-shell app-shell--loading" role="alert">
        <p className="app-shell__message">Failed to load diagrams: {error.message}</p>
      </div>
    );
  }

  if (!ready || engine === null) {
    return (
      <div className="app-shell app-shell--loading" aria-busy="true">
        <p className="app-shell__message">Loading…</p>
      </div>
    );
  }

  return (
    <EngineProvider engine={engine}>
      <OpenDocumentSetProvider initialIds={initialOpenIds}>
        <EditorLayout
          {...(beforeChrome !== undefined ? { beforeChrome } : {})}
          {...(onEngineReady !== undefined ? { onEngineReady } : {})}
        />
      </OpenDocumentSetProvider>
    </EngineProvider>
  );
}

export type { DiagramEngine };