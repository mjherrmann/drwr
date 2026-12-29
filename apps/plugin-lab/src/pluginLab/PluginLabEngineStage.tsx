import { Component, type ErrorInfo, type ReactElement, type ReactNode } from "react";

import { EngineProvider } from "@drwr/react";

import type { PluginLabEngineState } from "./usePluginLabEngine";

interface PluginLabStageErrorBoundaryProps {
  readonly resetKey: number;
  readonly children: ReactNode;
}

interface PluginLabStageErrorBoundaryState {
  readonly error: Error | null;
}

/** Keeps diagram/editor failures in the stage column; plugin panel stays usable. */
class PluginLabStageErrorBoundary extends Component<
  PluginLabStageErrorBoundaryProps,
  PluginLabStageErrorBoundaryState
> {
  override state: PluginLabStageErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PluginLabStageErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[plugin-lab] engine stage error", error, info.componentStack);
  }

  override componentDidUpdate(prevProps: PluginLabStageErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null });
    }
  }

  override render(): ReactNode {
    if (this.state.error !== null) {
      return (
        <div className="plugin-lab-stage-error" role="alert">
          <p className="plugin-lab-stage-error__title">Engine stage error</p>
          <p className="plugin-lab-stage-error__message">{this.state.error.message}</p>
          <p className="plugin-lab-panel__hint">
            Adjust plugins in the panel, then toggle a plugin to rebuild.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface PluginLabEngineStageProps {
  readonly lab: PluginLabEngineState;
  readonly className?: string;
  readonly children: ReactNode;
}

export function PluginLabEngineStage({
  lab,
  className,
  children,
}: PluginLabEngineStageProps): ReactElement {
  let content: ReactNode;
  if (lab.error !== null) {
    content = (
      <div className="plugin-lab-stage-error" role="alert">
        <p className="plugin-lab-stage-error__title">Engine bootstrap failed</p>
        <p className="plugin-lab-stage-error__message">{lab.error.message}</p>
        <p className="plugin-lab-panel__hint">
          Change plugin selection to retry.
        </p>
      </div>
    );
  } else if (!lab.ready || lab.engine === null) {
    content = <p className="plugin-lab-panel__hint">Building engine…</p>;
  } else {
    content = (
      <PluginLabStageErrorBoundary resetKey={lab.engineSessionKey}>
        <EngineProvider key={lab.engineSessionKey} engine={lab.engine}>
          {children}
        </EngineProvider>
      </PluginLabStageErrorBoundary>
    );
  }

  return <div className={className}>{content}</div>;
}