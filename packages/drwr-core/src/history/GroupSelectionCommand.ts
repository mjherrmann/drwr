/**
 * Group selection into a persistent Selection_Group (unit selection afterward).
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, groupAdded } from "../events/eventPatches";
import type { SelectionState } from "../engine/types";
import {
  countTopLayerGroupableTargets,
  memberRefsFromSelection,
} from "../selection/selectionUtils";
import type { IDocumentStore } from "../store";
import type { DiagramDocument, SelectionGroupRecord } from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { SelectionMutatingCommand } from "./SelectionMutatingCommand";

export class GroupSelectionCommand
  extends BaseCommand<"groupSelection">
  implements SelectionMutatingCommand
{
  readonly kind = "groupSelection" as const;

  constructor(
    readonly group: SelectionGroupRecord,
    readonly previousSelection: SelectionState,
    readonly nextSelection: SelectionState,
    readonly label = "Group selection",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([groupAdded(this.group)]);
  }

  isNoOp(store: IDocumentStore): boolean {
    if (countTopLayerGroupableTargets(this.previousSelection, store.getDocument()) < 2) {
      return true;
    }
    if (this.group.memberRefs.length < 2) return true;
    if (store.getGroup(this.group.id) !== undefined) return true;
    return false;
  }
}

/** Build a group command from the current top-layer selection (≥2 targets). */
export function createGroupSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
): GroupSelectionCommand {
  const groupId = store.createGroupId();
  const group: SelectionGroupRecord = {
    id: groupId,
    memberRefs: memberRefsFromSelection(selection),
  };
  const nextSelection: SelectionState = {
    nodeIds: [],
    connectorIds: [],
    groupIds: [groupId],
  };
  return new GroupSelectionCommand(group, selection, nextSelection);
}
