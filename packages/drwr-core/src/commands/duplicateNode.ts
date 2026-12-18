/**
 * Duplicate command — clone a Node_Record into a new AddNodeCommand.
 *
 * The clone preserves transform, style, label, and type-specific payload
 * fields (including adapter-owned side-map state via Node_Json_Adapter),
 * receives a fresh id, an offset applied to its bounds, and a `zIndex` of
 * `max + 1` so it renders on top. Frame-band sources use the frame band and
 * bump rest items when the gap is closed. Connectors are not copied.
 */

import type { AddNodeCommand } from "./nodeCommands";
import { copyAdapterOwnedNodePayload } from "./copyAdapterOwnedNodePayload";
import { maxDocumentZIndex } from "./documentZIndex";
import { isFrameStackNode, planFrameBandInsert } from "./frameZBand";
import { createAddNodeCommand } from "./factories";
import type { NodeRegistry } from "../plugins/types";
import type { IDocumentStore } from "../store";
import type { NodeId, NodeRecord, Point } from "../types";

export function createDuplicateNodeCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  nodeId: NodeId,
  offset: Point,
): AddNodeCommand | null {
  const source = store.getDocument().nodes.find((n) => n.id === nodeId);
  if (source === undefined) return null;

  const framePlan = isFrameStackNode(source, nodeRegistry)
    ? planFrameBandInsert(store.getDocument(), nodeRegistry, 1)
    : null;
  const zIndex =
    framePlan !== null ? framePlan.firstZ : maxDocumentZIndex(store) + 1;

  const clone: NodeRecord = {
    ...source,
    id: store.createNodeId(),
    bounds: {
      ...source.bounds,
      x: source.bounds.x + offset.x,
      y: source.bounds.y + offset.y,
    },
    zIndex,
    style: { ...source.style },
    label: { ...source.label },
  };

  copyAdapterOwnedNodePayload(nodeRegistry, source, clone.id);

  return createAddNodeCommand(clone, "Add node", framePlan?.restBumps ?? []);
}

export function defaultDuplicateOffset(gridUnitPx: number): Point {
  return { x: gridUnitPx, y: gridUnitPx };
}
