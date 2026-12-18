/**
 * Shared export preparation: scope filtering, bounds, and scene context.
 */

import type { IDiagramEngine } from "../engine/types";
import type { SceneRenderContext } from "../render/types";
import type { DiagramDocument } from "../types";
import { computeExportBoundsFromDocument } from "./computeExportBounds";
import { resolveExportScope } from "./exportScope";
import { DEFAULT_EXPORT_PADDING_PX, type ExportOptions } from "./types";

export interface PreparedExport {
  readonly bounds: ReturnType<typeof computeExportBoundsFromDocument>;
  readonly scene: SceneRenderContext;
}

/** Resolve scope, bounds, and a minimal scene context for offscreen rendering. */
export function prepareExport(engine: IDiagramEngine, options: ExportOptions): PreparedExport {
  const paddingPx = options.paddingPx ?? DEFAULT_EXPORT_PADDING_PX;
  const document = engine.documentStore.getDocument();
  const scoped = resolveExportScope(document, engine.getSelection(), options.scope);
  const subset: DiagramDocument = {
    ...document,
    nodes: scoped.nodes,
    connectors: scoped.connectors,
  };
  const bounds = computeExportBoundsFromDocument(
    subset,
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
    paddingPx,
  );
  const scene: SceneRenderContext = {
    document: subset,
    nodeRegistry: engine.pluginHost.nodeRegistry,
    connectorRegistry: engine.pluginHost.connectorRegistry,
    labelEditTarget: null,
    codeBlockEditTarget: null,
  };
  return { bounds, scene };
}
