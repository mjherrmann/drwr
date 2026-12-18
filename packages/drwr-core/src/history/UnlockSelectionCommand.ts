/**
 * Unlock selection: dissolve only groups Lock created; otherwise clear locked.
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, groupAdded, groupRemoved } from "../events/eventPatches";
import type { SelectionState } from "../engine/types";
import { isLockedUnitSelection } from "../selection/lockGates";
import { selectionFromMemberRefs } from "../selection/selectionUtils";
import type { IDocumentStore } from "../store";
import type { DiagramDocument, SelectionGroupRecord } from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { SelectionMutatingCommand } from "./SelectionMutatingCommand";

type UnlockMode =
  | { readonly kind: "ungroup"; readonly group: SelectionGroupRecord }
  | {
      readonly kind: "clearFlag";
      readonly previousGroup: SelectionGroupRecord;
      readonly nextGroup: SelectionGroupRecord;
    };

export class UnlockSelectionCommand
  extends BaseCommand<"unlockSelection">
  implements SelectionMutatingCommand
{
  readonly kind = "unlockSelection" as const;

  constructor(
    readonly mode: UnlockMode,
    readonly previousSelection: SelectionState,
    readonly nextSelection: SelectionState,
    readonly label = "Unlock selection",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    if (this.mode.kind === "ungroup") {
      return eventBatch([groupRemoved(this.mode.group.id)]);
    }
    return eventBatch([
      groupRemoved(this.mode.previousGroup.id),
      groupAdded(this.mode.nextGroup),
    ]);
  }

  isNoOp(store: IDocumentStore): boolean {
    return !isLockedUnitSelection(this.previousSelection, store.getDocument());
  }
}

function clearLockedFlag(group: SelectionGroupRecord): SelectionGroupRecord {
  const next: SelectionGroupRecord = {
    id: group.id,
    memberRefs: group.memberRefs,
  };
  return {
    ...next,
    ...(group.templateInstance === true ? { templateInstance: true } : {}),
    // Drop createdByLock when clearing lock — it only applies while locked.
  };
}

/**
 * Build an unlock command, or null when selection is not a locked unit.
 *
 * - `createdByLock === true` (or absent on legacy locks) → remove the group.
 * - `createdByLock === false` (locked an existing group) or `templateInstance` → clear `locked` only.
 */
export function createUnlockSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
): UnlockSelectionCommand | null {
  const doc = store.getDocument();
  if (!isLockedUnitSelection(selection, doc)) return null;

  const groupId = selection.groupIds[0]!;
  const group = store.getGroup(groupId);
  if (group === undefined || group.locked !== true) return null;

  // Keep group when Lock only flagged it, or when it is a template stamp.
  const keepGroup =
    group.templateInstance === true || group.createdByLock === false;
  if (!keepGroup) {
    return new UnlockSelectionCommand(
      { kind: "ungroup", group },
      selection,
      selectionFromMemberRefs(group.memberRefs),
    );
  }

  const nextGroup = clearLockedFlag(group);
  return new UnlockSelectionCommand(
    { kind: "clearFlag", previousGroup: group, nextGroup },
    selection,
    selection,
  );
}
