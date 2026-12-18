/**
 * Command_History module.
 *
 * `CommandKind` / `CommandPayloadMap`, the generic `ExecutionCommand` contract,
 * the `BaseCommand` abstract base, and the `CommandHistory` stack manager.
 */

export type {
  CommandKind,
  CommandPayloadMap,
  ExecutionCommand,
  LabelTarget,
  RemoveNodeSnapshot,
} from "./types";
export { BaseCommand } from "./ExecutionCommand";
export {
  BatchHistoryCommand,
  createBatchHistoryCommand,
} from "./BatchHistoryCommand";
export type { BatchHistoryCommandOptions } from "./BatchHistoryCommand";
export { isReduceCommand } from "./ReduceCommand";
export type { ReduceCommand } from "./ReduceCommand";
export { CommandHistory } from "./CommandHistory";
export type { CommandHistoryOptions, ICommandHistory } from "./CommandHistory";
export {
  MoveNodesCommand,
  createMoveNodesCommand,
  type ConnectorMoveEntry,
  type NodeMoveEntry,
} from "./MoveNodesCommand";
export {
  ResizeNodesCommand,
  createResizeNodesCommand,
  type NodeResizeEntry,
} from "./ResizeNodesCommand";
export {
  RotateNodesCommand,
  createRotateNodesCommand,
  type NodeRotateEntry,
} from "./RotateNodesCommand";
export {
  DeleteSelectionCommand,
  createDeleteSelectionCommand,
  buildDeleteSelectionSnapshot,
  type DeleteSelectionSnapshot,
} from "./DeleteSelectionCommand";
export {
  ZIndexNodesCommand,
  createZIndexNodesCommand,
  type ZIndexEntry,
} from "./ZIndexNodesCommand";
export {
  ZIndexSceneCommand,
  createZIndexSceneCommand,
  type SceneZIndexEntry,
} from "./ZIndexSceneCommand";
export { isSelectionMutatingCommand } from "./SelectionMutatingCommand";
export type { SelectionMutatingCommand } from "./SelectionMutatingCommand";
export {
  GroupSelectionCommand,
  createGroupSelectionCommand,
} from "./GroupSelectionCommand";
export {
  UngroupSelectionCommand,
  createUngroupSelectionCommand,
} from "./UngroupSelectionCommand";
export {
  LockSelectionCommand,
  createLockSelectionCommand,
} from "./LockSelectionCommand";
export {
  UnlockSelectionCommand,
  createUnlockSelectionCommand,
} from "./UnlockSelectionCommand";
export {
  PlaceTemplateCommand,
  createPlaceTemplateCommand,
  type CreatePlaceTemplateCommandArgs,
} from "./PlaceTemplateCommand";
export {
  FlipSelectionCommand,
  createFlipSelectionCommand,
} from "./FlipSelectionCommand";
export type { FlipAxis, FlipNodeEntry } from "../geometry/flip";
