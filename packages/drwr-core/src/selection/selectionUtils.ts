/**
 * Selection state helpers for click, toggle, merge, and group bounds.
 */

import { boundingBoxOfPoints, pointInRect } from "../geometry";
import type { SelectionState } from "../engine/types";
import type { HitTarget } from "../plugins/types";
import { getSelectionCorners } from "../tools/selectionGeometry";
import type {
  ConnectorId,
  DiagramDocument,
  GroupId,
  GroupMemberRef,
  NodeId,
  NodeRecord,
  Point,
  Rect,
} from "../types";
import { buildGroupIndex, documentGroups, leafKey } from "./groupIndex";

function leafFromHit(
  hit: HitTarget,
): { kind: "node"; id: NodeId } | { kind: "connector"; id: ConnectorId } {
  if (hit.kind === "node") return { kind: "node", id: hit.nodeId };
  return { kind: "connector", id: hit.connectorId };
}

/** Drop leaf ids that belong to any selected group (avoids member+group contradiction). */
export function selectionWithoutCoveredLeaves(
  selection: SelectionState,
  doc: DiagramDocument,
): SelectionState {
  if (selection.groupIds.length === 0) return selection;
  const index = buildGroupIndex(doc);
  const covered = new Set<string>();

  const markGroup = (groupId: GroupId): void => {
    const group = index.byId.get(groupId);
    if (group === undefined) return;
    for (const ref of group.memberRefs) {
      if (ref.kind === "group") markGroup(ref.id);
      else covered.add(leafKey(ref.kind, ref.id));
    }
  };
  for (const groupId of selection.groupIds) markGroup(groupId);

  return {
    nodeIds: selection.nodeIds.filter((id) => !covered.has(leafKey("node", id))),
    connectorIds: selection.connectorIds.filter(
      (id) => !covered.has(leafKey("connector", id)),
    ),
    groupIds: selection.groupIds,
  };
}

/**
 * Map leaf rect/point hits to unique top-layer units (outermost groups or ungrouped leaves).
 * Surface-agnostic Group_Promotion helper for marquee and shared select paths.
 */
export function promoteLeafHitsToTopLayerUnits(
  doc: DiagramDocument,
  hits: {
    readonly nodeIds: readonly NodeId[];
    readonly connectorIds: readonly ConnectorId[];
  },
): SelectionState {
  const nodeIds: NodeId[] = [];
  const connectorIds: ConnectorId[] = [];
  const groupIds: GroupId[] = [];
  const seenNodes = new Set<string>();
  const seenConnectors = new Set<string>();
  const seenGroups = new Set<string>();

  for (const id of hits.nodeIds) {
    const outermost = outermostGroupIdForLeaf(doc, { kind: "node", id });
    if (outermost !== null) {
      if (!seenGroups.has(outermost)) {
        seenGroups.add(outermost);
        groupIds.push(outermost);
      }
      continue;
    }
    if (!seenNodes.has(id)) {
      seenNodes.add(id);
      nodeIds.push(id);
    }
  }

  for (const id of hits.connectorIds) {
    const outermost = outermostGroupIdForLeaf(doc, { kind: "connector", id });
    if (outermost !== null) {
      if (!seenGroups.has(outermost)) {
        seenGroups.add(outermost);
        groupIds.push(outermost);
      }
      continue;
    }
    if (!seenConnectors.has(id)) {
      seenConnectors.add(id);
      connectorIds.push(id);
    }
  }

  return { nodeIds, connectorIds, groupIds };
}

/**
 * Replace selection from a point hit (empty hit clears leaf and group lists).
 * When `doc` is provided, applies Group_Promotion to the outermost Top_Layer group.
 */
export function replaceSelectionFromHit(
  hit: HitTarget | null,
  doc?: DiagramDocument,
): SelectionState {
  if (hit === null) {
    return { nodeIds: [], connectorIds: [], groupIds: [] };
  }
  if (doc !== undefined) {
    const outermost = outermostGroupIdForLeaf(doc, leafFromHit(hit));
    if (outermost !== null) {
      return { nodeIds: [], connectorIds: [], groupIds: [outermost] };
    }
  }
  if (hit.kind === "node") {
    return { nodeIds: [hit.nodeId], connectorIds: [], groupIds: [] };
  }
  return { nodeIds: [], connectorIds: [hit.connectorId], groupIds: [] };
}

/**
 * Toggle one hit target in the current selection (additive modifier).
 * When `doc` is provided, toggles the outermost group unit (or leaf if ungrouped).
 */
export function toggleInSelection(
  current: SelectionState,
  hit: HitTarget,
  doc?: DiagramDocument,
): SelectionState {
  if (doc !== undefined) {
    const outermost = outermostGroupIdForLeaf(doc, leafFromHit(hit));
    if (outermost !== null) {
      const has = current.groupIds.includes(outermost);
      return selectionWithoutCoveredLeaves(
        {
          nodeIds: current.nodeIds,
          connectorIds: current.connectorIds,
          groupIds: has
            ? current.groupIds.filter((id) => id !== outermost)
            : [...current.groupIds, outermost],
        },
        doc,
      );
    }
  }

  if (hit.kind === "node") {
    const has = current.nodeIds.includes(hit.nodeId);
    return {
      nodeIds: has
        ? current.nodeIds.filter((id) => id !== hit.nodeId)
        : [...current.nodeIds, hit.nodeId],
      connectorIds: current.connectorIds,
      groupIds: current.groupIds,
    };
  }
  const has = current.connectorIds.includes(hit.connectorId);
  return {
    nodeIds: current.nodeIds,
    connectorIds: has
      ? current.connectorIds.filter((id) => id !== hit.connectorId)
      : [...current.connectorIds, hit.connectorId],
    groupIds: current.groupIds,
  };
}

/** Merge rect-hit ids into the current selection with deduplication (and optional promotion). */
export function mergeSelection(
  current: SelectionState,
  added: {
    readonly nodeIds: readonly NodeId[];
    readonly connectorIds: readonly ConnectorId[];
    readonly groupIds?: readonly GroupId[];
  },
  doc?: DiagramDocument,
): SelectionState {
  const promoted =
    doc !== undefined
      ? promoteLeafHitsToTopLayerUnits(doc, added)
      : {
          nodeIds: added.nodeIds,
          connectorIds: added.connectorIds,
          groupIds: added.groupIds ?? [],
        };

  const nodeIds = [...current.nodeIds];
  for (const id of promoted.nodeIds) {
    if (!nodeIds.includes(id)) nodeIds.push(id);
  }
  const connectorIds = [...current.connectorIds];
  for (const id of promoted.connectorIds) {
    if (!connectorIds.includes(id)) connectorIds.push(id);
  }
  const groupIds = [...current.groupIds];
  for (const id of promoted.groupIds) {
    if (!groupIds.includes(id)) groupIds.push(id);
  }

  const merged = { nodeIds, connectorIds, groupIds };
  return doc !== undefined ? selectionWithoutCoveredLeaves(merged, doc) : merged;
}

/** Union AABB of padded selection corners for the given nodes. */
export function computeGroupBounds(nodes: readonly NodeRecord[], zoom = 1, gridUnit = 0): Rect {
  const corners = nodes.flatMap((node) => getSelectionCorners(node, zoom, gridUnit));
  return boundingBoxOfPoints(corners);
}

/** Resolve selected nodes from ids, preserving selection order. */
export function resolveSelectedNodes(
  selection: SelectionState,
  nodes: readonly NodeRecord[],
): readonly NodeRecord[] {
  return selection.nodeIds
    .map((id) => nodes.find((node) => node.id === id))
    .filter((node): node is NodeRecord => node !== undefined);
}

/** True when two or more resolved selection leaves are selected and `point` lies in their group AABB. */
export function isPointInMultiNodeSelectionBounds(
  point: Point,
  selection: SelectionState,
  doc: DiagramDocument,
  zoom = 1,
): boolean {
  const selectedNodes = resolveSelectionLeafNodes(selection, doc);
  if (selectedNodes.length < 2) return false;
  return pointInRect(point, computeGroupBounds(selectedNodes, zoom));
}

/** Expand top-layer selection to leaf nodes (nested groups flattened for transform). */
export function resolveSelectionLeafNodes(
  selection: SelectionState,
  doc: DiagramDocument,
): readonly NodeRecord[] {
  const byId = new Map(doc.nodes.map((node) => [node.id, node] as const));
  const index = buildGroupIndex(doc);
  const seen = new Set<NodeId>();
  const result: NodeRecord[] = [];

  const addNode = (id: NodeId): void => {
    if (seen.has(id)) return;
    const node = byId.get(id);
    if (node === undefined) return;
    seen.add(id);
    result.push(node);
  };

  const collectFromGroup = (groupId: GroupId): void => {
    const group = index.byId.get(groupId);
    if (group === undefined) return;
    for (const ref of group.memberRefs) {
      if (ref.kind === "node") addNode(ref.id);
      else if (ref.kind === "group") collectFromGroup(ref.id);
    }
  };

  for (const id of selection.nodeIds) addNode(id);
  for (const id of selection.groupIds) collectFromGroup(id);
  return result;
}

/** Outermost Top_Layer group containing a leaf, or null. */
export function outermostGroupIdForLeaf(
  doc: DiagramDocument,
  leaf: { kind: "node"; id: NodeId } | { kind: "connector"; id: ConnectorId },
): GroupId | null {
  const index = buildGroupIndex(doc);
  return index.leafToOutermost.get(leafKey(leaf.kind, leaf.id)) ?? null;
}

/**
 * True when selection is exactly one top-layer Selection_Group that is not a
 * template instance (`templateInstance` absent → treat as ungroupable).
 */
export function isUngroupableSelection(
  selection: SelectionState,
  doc: DiagramDocument,
): boolean {
  if (selection.groupIds.length !== 1) return false;
  if (selection.nodeIds.length !== 0 || selection.connectorIds.length !== 0) return false;
  const group = documentGroups(doc).find((entry) => entry.id === selection.groupIds[0]);
  if (group === undefined) return false;
  return group.templateInstance !== true;
}

/** Top-layer groupable target count (≥2 → Groupable_Selection). */
export function countTopLayerGroupableTargets(
  selection: SelectionState,
  doc: DiagramDocument,
): number {
  void doc;
  return selection.nodeIds.length + selection.connectorIds.length + selection.groupIds.length;
}

/** Build ordered memberRefs from a top-layer selection (nodes, then connectors, then groups). */
export function memberRefsFromSelection(selection: SelectionState): readonly GroupMemberRef[] {
  return [
    ...selection.nodeIds.map((id) => ({ kind: "node" as const, id })),
    ...selection.connectorIds.map((id) => ({ kind: "connector" as const, id })),
    ...selection.groupIds.map((id) => ({ kind: "group" as const, id })),
  ];
}

/** Expand direct memberRefs into a top-layer SelectionState. */
export function selectionFromMemberRefs(refs: readonly GroupMemberRef[]): SelectionState {
  const nodeIds: NodeId[] = [];
  const connectorIds: ConnectorId[] = [];
  const groupIds: GroupId[] = [];
  for (const ref of refs) {
    if (ref.kind === "node") nodeIds.push(ref.id);
    else if (ref.kind === "connector") connectorIds.push(ref.id);
    else groupIds.push(ref.id);
  }
  return { nodeIds, connectorIds, groupIds };
}

/** True when the hit leaf is already part of the current top-layer selection unit(s). */
export function isHitInCurrentSelection(
  hit: HitTarget,
  selection: SelectionState,
  doc: DiagramDocument,
): boolean {
  if (hit.kind === "node") {
    if (selection.nodeIds.includes(hit.nodeId)) return true;
    const leaves = resolveSelectionLeafNodes(selection, doc);
    return leaves.some((node) => node.id === hit.nodeId);
  }
  if (selection.connectorIds.includes(hit.connectorId)) return true;
  const outermost = outermostGroupIdForLeaf(doc, {
    kind: "connector",
    id: hit.connectorId,
  });
  return outermost !== null && selection.groupIds.includes(outermost);
}
