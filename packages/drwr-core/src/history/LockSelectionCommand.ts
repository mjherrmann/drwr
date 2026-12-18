/**
 * Lock selection: group-then-lock (or lock existing unlocked group / 1-member).
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, groupAdded, groupRemoved } from "../events/eventPatches";
import type { SelectionState } from "../engine/types";
import { isLockedUnitSelection } from "../selection/lockGates";
import { memberRefsFromSelection } from "../selection/selectionUtils";
import type { IDocumentStore } from "../store";
import type { DiagramDocument, SelectionGroupRecord } from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { SelectionMutatingCommand } from "./SelectionMutatingCommand";

type LockMode =
  | { readonly kind: "create"; readonly group: SelectionGroupRecord }
  | {
      readonly kind: "flag";
      readonly previousGroup: SelectionGroupRecord;
      readonly nextGroup: SelectionGroupRecord;
    };

export class LockSelectionCommand
  extends BaseCommand<"lockSelection">
  implements SelectionMutatingCommand
{
  readonly kind = "lockSelection" as const;

  constructor(
    readonly mode: LockMode,
    readonly previousSelection: SelectionState,
    readonly nextSelection: SelectionState,
    readonly label = "Lock selection",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    if (this.mode.kind === "create") {
      return eventBatch([groupAdded(this.mode.group)]);
    }
    return eventBatch([
      groupRemoved(this.mode.previousGroup.id),
      groupAdded(this.mode.nextGroup),
    ]);
  }

  isNoOp(store: IDocumentStore): boolean {
    if (this.mode.kind === "create") {
      return store.getGroup(this.mode.group.id) !== undefined;
    }
    return isLockedUnitSelection(this.previousSelection, store.getDocument());
  }
}

/**
 * Build a lock command, or null when empty / already a locked unit.
 * One-member groups are allowed only here (with `locked: true`).
 */
export function createLockSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
): LockSelectionCommand | null {
  const doc = store.getDocument();
  const topLayerCount =
    selection.nodeIds.length + selection.connectorIds.length + selection.groupIds.length;
  if (topLayerCount === 0) return null;
  if (isLockedUnitSelection(selection, doc)) return null;

  const exactlyOneGroup =
    selection.groupIds.length === 1 &&
    selection.nodeIds.length === 0 &&
    selection.connectorIds.length === 0;
  if (exactlyOneGroup) {
    const groupId = selection.groupIds[0]!;
    const existing = store.getGroup(groupId);
    if (existing === undefined) return null;
    if (existing.locked === true) return null;
    const nextGroup: SelectionGroupRecord = {
      ...existing,
      locked: true,
      createdByLock: false,
    };
    // createdByLock: false — unlock must keep this pre-existing group.
    const nextSelection: SelectionState = {
      nodeIds: [],
      connectorIds: [],
      groupIds: [groupId],
    };
    return new LockSelectionCommand(
      { kind: "flag", previousGroup: existing, nextGroup },
      selection,
      nextSelection,
    );
  }

  const memberRefs = memberRefsFromSelection(selection);
  if (memberRefs.length === 0) return null;
  const group: SelectionGroupRecord = {
    id: store.createGroupId(),
    memberRefs,
    locked: true,
    createdByLock: true,
  };
  const nextSelection: SelectionState = {
    nodeIds: [],
    connectorIds: [],
    groupIds: [group.id],
  };
  return new LockSelectionCommand({ kind: "create", group }, selection, nextSelection);
}
