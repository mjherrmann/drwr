/**
 * Ungroup a single top-layer Selection_Group (nested groups remain intact).
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, groupRemoved } from "../events/eventPatches";
import type { SelectionState } from "../engine/types";
import {
  isUngroupableSelection,
  selectionFromMemberRefs,
} from "../selection/selectionUtils";
import type { IDocumentStore } from "../store";
import { asGroupId, type DiagramDocument, type SelectionGroupRecord } from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { SelectionMutatingCommand } from "./SelectionMutatingCommand";

export class UngroupSelectionCommand
  extends BaseCommand<"ungroupSelection">
  implements SelectionMutatingCommand
{
  readonly kind = "ungroupSelection" as const;

  constructor(
    readonly group: SelectionGroupRecord,
    readonly previousSelection: SelectionState,
    readonly nextSelection: SelectionState,
    readonly label = "Ungroup selection",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([groupRemoved(this.group.id)]);
  }

  isNoOp(store: IDocumentStore): boolean {
    if (!isUngroupableSelection(this.previousSelection, store.getDocument())) return true;
    if (store.getGroup(this.group.id) === undefined) return true;
    return false;
  }
}

/** Build an ungroup command; `isNoOp` when selection is not a single ungroupable group. */
export function createUngroupSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
): UngroupSelectionCommand {
  const groupId = selection.groupIds[0];
  const group = groupId !== undefined ? store.getGroup(groupId) : undefined;
  if (group === undefined) {
    const placeholder: SelectionGroupRecord = {
      id: asGroupId("__ungroup-noop__"),
      memberRefs: [],
    };
    return new UngroupSelectionCommand(placeholder, selection, selection);
  }
  return new UngroupSelectionCommand(group, selection, selectionFromMemberRefs(group.memberRefs));
}
