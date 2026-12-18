/**
 * Collect undecorated connector paths and run the registry crossing-prepare hook.
 * Surfaces call this once before the interleaved scene loop when crossings are enabled.
 */

import { shouldHideConnectorForConnectPreview } from "../events/eventMap";
import type {
  ConnectorCrossingPathInput,
  DecoratedConnectorStroke,
  NodeRegistry,
  ConnectorRegistry,
} from "../plugins";
import type { ConnectPreviewState } from "../events/eventMap";
import { effectiveConnectorCrossing, type ConnectorId, type DiagramDocument } from "../types";
import { buildRoutingContext } from "./scene";

export interface PrepareConnectorCrossingStrokesInput {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly connectPreview?: ConnectPreviewState | null | undefined;
}

/**
 * Returns a decoration map when the registry hook is registered and mode ≠ `"none"`.
 * Otherwise `undefined` (surfaces keep today's undecorated draw path).
 */
export function prepareConnectorCrossingStrokes(
  input: PrepareConnectorCrossingStrokesInput,
): ReadonlyMap<ConnectorId, DecoratedConnectorStroke> | undefined {
  const prepare = input.connectorRegistry.getPrepareConnectorCrossings();
  if (prepare === undefined) return undefined;
  if (effectiveConnectorCrossing(input.document) === "none") return undefined;

  const paths = new Map<ConnectorId, ConnectorCrossingPathInput>();
  for (let documentIndex = 0; documentIndex < input.document.connectors.length; documentIndex++) {
    const connector = input.document.connectors[documentIndex]!;
    if (shouldHideConnectorForConnectPreview(connector.id, input.connectPreview)) {
      continue;
    }
    const def = input.connectorRegistry.get(connector.type);
    if (def === undefined) continue;
    const routing = buildRoutingContext(input.document, input.nodeRegistry, connector);
    if (routing === null) continue;
    const path = def.computePath(routing);
    paths.set(connector.id, {
      points: path.points,
      strokeWidth: connector.style.strokeWidth,
      zIndex: connector.zIndex,
      documentIndex,
    });
  }

  return prepare(input.document, paths);
}
