/**
 * Renderer-triad validation for node and connector type registrations.
 *
 * Every type must supply all three adapters (`svg`, `canvas2d`, `json`). These
 * helpers throw a descriptive error listing exactly which adapter keys are
 * missing so a partial registration fails loudly at install time (Requirement
 * 3.8, 10.6).
 */

import type { ConnectorTypeDefinition, NodeTypeDefinition } from "./types";

const REQUIRED_ADAPTERS = ["svg", "canvas2d", "json"] as const;

function missingAdapterKeys(renderers: Record<string, unknown> | undefined): string[] {
  if (renderers === undefined || renderers === null) {
    return [...REQUIRED_ADAPTERS];
  }
  return REQUIRED_ADAPTERS.filter((key) => renderers[key] === undefined || renderers[key] === null);
}

export function assertNodeTriad(def: NodeTypeDefinition): void {
  const missing = missingAdapterKeys(def.renderers as unknown as Record<string, unknown>);
  if (missing.length > 0) {
    throw new Error(
      `node type '${def.typeId}' registration failed: missing renderer adapter(s) [${missing.join(", ")}]; a complete svg/canvas2d/json triad is required`,
    );
  }
}

export function assertConnectorTriad(def: ConnectorTypeDefinition): void {
  const missing = missingAdapterKeys(def.renderers as unknown as Record<string, unknown>);
  if (missing.length > 0) {
    throw new Error(
      `connector type '${def.typeId}' registration failed: missing renderer adapter(s) [${missing.join(", ")}]; a complete svg/canvas2d/json triad is required`,
    );
  }
}
