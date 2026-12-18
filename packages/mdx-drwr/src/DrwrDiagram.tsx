/**
 * React component that renders a serialized drwr document as inline SVG.
 */

import {
  ensureDom,
  tryRenderDrwrToSvg,
  type RenderDrwrOptions,
  type SerializedDiagramDocument,
} from "@drwr/embed";
import type { CSSProperties, ReactElement } from "react";

export interface DrwrDiagramProps extends RenderDrwrOptions {
  readonly source: string | SerializedDiagramDocument;
  readonly className?: string;
  readonly errorClassName?: string;
  readonly style?: CSSProperties;
}

/**
 * Renders a drwr document to an inline SVG figure.
 * Safe for SSR when linkedom/`ensureDom` can run (called automatically).
 */
export function DrwrDiagram(props: DrwrDiagramProps): ReactElement {
  const {
    source,
    className = "drwr-diagram",
    errorClassName = "drwr-error",
    style,
    backgroundColor,
    paddingPx,
  } = props;

  ensureDom();
  const renderOptions: RenderDrwrOptions = {
    ...(backgroundColor !== undefined ? { backgroundColor } : {}),
    ...(paddingPx !== undefined ? { paddingPx } : {}),
  };

  const result = tryRenderDrwrToSvg(source, renderOptions);

  if (!result.ok) {
    return (
      <pre className={errorClassName} style={style}>
        {result.error}
      </pre>
    );
  }

  return (
    <figure
      className={className}
      style={style}
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  );
}
