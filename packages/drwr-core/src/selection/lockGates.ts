/**
 * Lock / unlock gate helpers for Selection_Group.locked.
 */

import type { SelectionState } from "../engine/types";
import type {
  ConnectorId,
  DiagramDocument,
  GroupId,
  NodeId,
} from "../types";
import {
  buildGroupIndex,
  documentGroups,
  leafKey,
} from "./groupIndex";
import { resolveSelectionLeafNodes } from "./selectionUtils";

/** True if `groupId` refers to a group with `locked: true`. */
export function isGroupLocked(doc: DiagramDocument, groupId: GroupId): boolean {
  const group = documentGroups(doc).find((entry) => entry.id === groupId);
  return group?.locked === true;
}

/** Selection is exactly one locked Selection_Group (unit selection). */
export function isLockedUnitSelection(
  selection: SelectionState,
  doc: DiagramDocument,
): boolean {
  if (selection.groupIds.length !== 1) return false;
  if (selection.nodeIds.length !== 0 || selection.connectorIds.length !== 0) return false;
  return isGroupLocked(doc, selection.groupIds[0]!);
}

/**
 * True if the leaf sits under any locked ancestor group (including a locked
 * top-layer unit that contains it at any depth).
 */
export function isLeafInsideLockedUnit(
  doc: DiagramDocument,
  leaf: { kind: "node"; id: NodeId } | { kind: "connector"; id: ConnectorId },
): boolean {
  const index = buildGroupIndex(doc);
  if (index.leafToOutermost.get(leafKey(leaf.kind, leaf.id)) === undefined) return false;
  const ancestors = ancestorGroupIdsForLeaf(doc, leaf, index);
  return ancestors.some((groupId) => isGroupLocked(doc, groupId));
}

/**
 * True if the selection includes a locked unit or any leaf that sits inside one
 * (including leaves under a selected unlocked outer that nests a locked group).
 */
export function selectionTouchesLockedContent(
  selection: SelectionState,
  doc: DiagramDocument,
): boolean {
  if (isLockedUnitSelection(selection, doc)) return true;

  for (const groupId of selection.groupIds) {
    if (isGroupLocked(doc, groupId)) return true;
  }

  for (const nodeId of selection.nodeIds) {
    if (isLeafInsideLockedUnit(doc, { kind: "node", id: nodeId })) return true;
  }
  for (const connectorId of selection.connectorIds) {
    if (isLeafInsideLockedUnit(doc, { kind: "connector", id: connectorId })) return true;
  }

  // Selected groups expand to leaves — catch nested locked content under unlocked outers.
  for (const node of resolveSelectionLeafNodes(selection, doc)) {
    if (isLeafInsideLockedUnit(doc, { kind: "node", id: node.id })) return true;
  }
  for (const connectorId of connectorIdsUnderSelectionGroups(selection, doc)) {
    if (isLeafInsideLockedUnit(doc, { kind: "connector", id: connectorId })) return true;
  }

  return false;
}

function ancestorGroupIdsForLeaf(
  doc: DiagramDocument,
  leaf: { kind: "node"; id: NodeId } | { kind: "connector"; id: ConnectorId },
  index: ReturnType<typeof buildGroupIndex>,
): readonly GroupId[] {
  let direct: GroupId | undefined;
  for (const group of documentGroups(doc)) {
    for (const ref of group.memberRefs) {
      if (ref.kind === leaf.kind && ref.id === leaf.id) {
        direct = group.id;
        break;
      }
    }
    if (direct !== undefined) break;
  }
  if (direct === undefined) return [];

  const chain: GroupId[] = [direct];
  let current: GroupId | undefined = direct;
  while (current !== undefined) {
    const parent = index.parentOf.get(current);
    if (parent === undefined) break;
    chain.push(parent);
    current = parent;
  }
  return chain;
}

function connectorIdsUnderSelectionGroups(
  selection: SelectionState,
  doc: DiagramDocument,
): readonly ConnectorId[] {
  const index = buildGroupIndex(doc);
  const result: ConnectorId[] = [];
  const seen = new Set<string>();

  const walk = (groupId: GroupId): void => {
    const group = index.byId.get(groupId);
    if (group === undefined) return;
    for (const ref of group.memberRefs) {
      if (ref.kind === "connector") {
        if (seen.has(ref.id)) continue;
        seen.add(ref.id);
        result.push(ref.id);
      } else if (ref.kind === "group") {
        walk(ref.id);
      }
    }
  };

  for (const groupId of selection.groupIds) walk(groupId);
  return result;
}
