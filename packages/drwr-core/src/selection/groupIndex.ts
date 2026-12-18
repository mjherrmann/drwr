/**
 * O(1) lookup maps for Selection_Group membership and nesting.
 */

import type {
  ConnectorRecord,
  DiagramDocument,
  GroupId,
  NodeRecord,
  SelectionGroupRecord,
} from "../types";

export type GroupIndex = {
  readonly byId: ReadonlyMap<GroupId, SelectionGroupRecord>;
  /** leaf key → outermost Top_Layer group id */
  readonly leafToOutermost: ReadonlyMap<string, GroupId>;
  /** group id → parent group id if nested */
  readonly parentOf: ReadonlyMap<GroupId, GroupId>;
};

/** Stable key for a leaf node or connector in group index maps. */
export function leafKey(kind: "node" | "connector", id: string): string {
  return `${kind}:${id}`;
}

/** Groups on the document; legacy docs without the field → []. */
export function documentGroups(doc: DiagramDocument): readonly SelectionGroupRecord[] {
  return doc.groups ?? [];
}

/** Build byId / parentOf / leafToOutermost maps from the document groups list. */
export function buildGroupIndex(doc: DiagramDocument): GroupIndex {
  const groups = documentGroups(doc);
  const byId = new Map<GroupId, SelectionGroupRecord>();
  for (const group of groups) {
    byId.set(group.id, group);
  }

  const parentOf = new Map<GroupId, GroupId>();
  for (const group of groups) {
    for (const ref of group.memberRefs) {
      if (ref.kind === "group") {
        parentOf.set(ref.id, group.id);
      }
    }
  }

  const leafToOutermost = new Map<string, GroupId>();
  for (const group of groups) {
    for (const ref of group.memberRefs) {
      if (ref.kind === "group") continue;
      const key = leafKey(ref.kind, ref.id);
      leafToOutermost.set(key, outermostAncestor(group.id, parentOf));
    }
  }

  return { byId, leafToOutermost, parentOf };
}

function outermostAncestor(groupId: GroupId, parentOf: ReadonlyMap<GroupId, GroupId>): GroupId {
  let current = groupId;
  for (;;) {
    const parent = parentOf.get(current);
    if (parent === undefined) return current;
    current = parent;
  }
}

/**
 * Filter dangling memberRefs; drop groups with fewer than `minMembers` valid refs.
 * `minMembers` may be a per-group function (e.g. locked groups keep ≥1 member).
 * Repeats until stable so nested empties cascade to parents.
 */
export function pruneOrphanGroups(
  groups: readonly SelectionGroupRecord[],
  nodes: readonly NodeRecord[],
  connectors: readonly ConnectorRecord[],
  minMembers: number | ((group: SelectionGroupRecord) => number),
): SelectionGroupRecord[] {
  const nodeIds = new Set(nodes.map((node) => node.id as string));
  const connectorIds = new Set(connectors.map((connector) => connector.id as string));
  const threshold =
    typeof minMembers === "function" ? minMembers : () => minMembers;
  let current: SelectionGroupRecord[] = groups.map((group) => ({
    ...group,
    memberRefs: [...group.memberRefs],
  }));

  let changed = true;
  while (changed) {
    changed = false;
    const groupIds = new Set(current.map((group) => group.id as string));
    const next: SelectionGroupRecord[] = [];
    for (const group of current) {
      const memberRefs = group.memberRefs.filter((ref) => {
        if (ref.kind === "node") return nodeIds.has(ref.id);
        if (ref.kind === "connector") return connectorIds.has(ref.id);
        return groupIds.has(ref.id);
      });
      if (memberRefs.length < threshold(group)) {
        changed = true;
        continue;
      }
      if (memberRefs.length !== group.memberRefs.length) {
        changed = true;
        next.push({ ...group, memberRefs });
      } else {
        next.push(group);
      }
    }
    if (next.length !== current.length) changed = true;
    current = next;
  }
  return current;
}
