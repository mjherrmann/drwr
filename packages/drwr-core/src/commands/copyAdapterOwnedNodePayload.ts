/**
 * Re-bind adapter-owned node fields (e.g. corner radius, image/code-block
 * payloads) from a source node onto a clone id via Node_Json_Adapter.
 */

import type { NodeRegistry } from "../plugins/types";
import type { NodeId, NodeRecord } from "../types";

/**
 * Serialize the source node's type payload and deserialize it under `cloneId`
 * so side-map / adapter-owned state follows the new identity.
 * No-ops when the type is not registered.
 */
export function copyAdapterOwnedNodePayload(
  nodeRegistry: NodeRegistry,
  source: NodeRecord,
  cloneId: NodeId,
): void {
  const def = nodeRegistry.get(source.type);
  if (def === undefined) return;
  const payload = def.renderers.json.serialize(source);
  def.renderers.json.deserialize(payload, { nodeId: String(cloneId) });
}
