/**
 * Execution_Command catalog module.
 *
 * Concrete command classes (node / rotation / scale / style / z-order / label /
 * connector / waypoint) and the factory helpers that build them from the store.
 */

export { AddNodeCommand, MoveNodeCommand, RemoveNodeCommand } from "./nodeCommands";
export { RotateNodeByCommand, SetNodeRotationCommand } from "./rotation/rotationCommands";
export { ResizeNodeCommand, type NodeResizePose } from "./scale/resizeCommands";
export { ScaleNodeByCommand, SetNodeScaleCommand } from "./scale/scaleCommands";
export {
  SetLabelCommand,
  UpdateConnectorStyleCommand,
  UpdateConnectorZIndexCommand,
  UpdateNodeStyleCommand,
  UpdateNodeZIndexCommand,
} from "./styleCommands";
export {
  BatchUpdateNodeStyleCommand,
  BatchUpdateConnectorStyleCommand,
  createBatchUpdateNodeStyleCommand,
  createBatchUpdateConnectorStyleCommand,
  type NodeStylePatchEntry,
  type ConnectorStylePatchEntry,
} from "./batchStyleCommands";
export {
  BatchSetLabelCommand,
  createBatchSetNodeLabelTextCommand,
  createBatchSetConnectorLabelTextCommand,
  createBatchSetNodeLabelFontSizeCommand,
  createBatchSetConnectorLabelFontSizeCommand,
  createBatchSetNodeLabelFontFamilyCommand,
  createBatchSetConnectorLabelFontFamilyCommand,
  createBatchSetNodeLabelFontWeightCommand,
  createBatchSetConnectorLabelFontWeightCommand,
  createBatchSetNodeLabelVerticalAdjustCommand,
  createBatchSetConnectorLabelVerticalAdjustCommand,
  createBatchSetNodeLabelColorCommand,
  createBatchSetConnectorLabelColorCommand,
  createBatchSetNodeLabelOpacityCommand,
  createBatchSetConnectorLabelOpacityCommand,
  createBatchSetNodeLabelAlignmentCommand,
} from "./batchLabelCommands";
export {
  BatchUpdateConnectorRoutingCommand,
  BatchUpdateConnectorArrowsCommand,
  BatchUpdateConnectorEndpointsCommand,
  createBatchUpdateConnectorRoutingCommand,
  createBatchUpdateConnectorArrowsCommand,
  createBatchUpdateConnectorEndpointsCommand,
  type ConnectorRoutingPatchEntry,
  type ConnectorArrowsPatchEntry,
  type ConnectorEndpointPatchEntry,
} from "./batchConnectorMutationCommands";
export {
  AddConnectorCommand,
  AddWaypointCommand,
  MoveWaypointCommand,
  RemoveConnectorCommand,
  RemoveWaypointCommand,
  UpdateConnectorArrowsCommand,
  UpdateConnectorEndpointCommand,
  UpdateConnectorRoutingCommand,
} from "./connectorCommands";
export {
  UpdateDocumentDefaultsCommand,
  UpdateDocumentCustomColorsCommand,
  createUpdateDocumentDefaultsCommand,
  createUpdateDocumentCustomColorsCommand,
} from "./documentCommands";
export {
  buildRemoveNodeSnapshot,
  createAddConnectorCommand,
  createAddNodeCommand,
  createAddWaypointCommand,
  createMoveNodeCommand,
  createMoveWaypointCommand,
  createRemoveConnectorCommand,
  createRemoveNodeCommand,
  createRemoveWaypointCommand,
  createResizeNodeCommand,
  createRotateNodeByCommand,
  createScaleNodeByCommand,
  createSetConnectorLabelCommand,
  createSetConnectorLabelOffsetCommand,
  createSetConnectorLabelTextCommand,
  createSetConnectorLabelFontSizeCommand,
  createSetConnectorLabelFontFamilyCommand,
  createSetConnectorLabelFontWeightCommand,
  createSetConnectorLabelColorCommand,
  createSetConnectorLabelOpacityCommand,
  createSetConnectorLabelVerticalAdjustCommand,
  createSetNodeLabelAlignmentCommand,
  createSetNodeLabelCommand,
  createSetNodeLabelFontSizeCommand,
  createSetNodeLabelFontFamilyCommand,
  createSetNodeLabelFontWeightCommand,
  createSetNodeLabelColorCommand,
  createSetNodeLabelOpacityCommand,
  createSetNodeLabelTextCommand,
  createSetNodeLabelVerticalAdjustCommand,
  createSetNodeRotationCommand,
  createSetNodeScaleCommand,
  createUpdateConnectorArrowsCommand,
  createUpdateConnectorEndpointCommand,
  createUpdateConnectorRoutingCommand,
  createUpdateConnectorStyleCommand,
  createUpdateConnectorZIndexCommand,
  createUpdateNodeStyleCommand,
  createUpdateNodeZIndexCommand,
} from "./factories";
export {
  createCreateNodeCommand,
  scaleBoundsToMajorGrid,
  type CreateNodeCommandOptions,
} from "./createNode";
export { copyAdapterOwnedNodePayload } from "./copyAdapterOwnedNodePayload";
export {
  createDuplicateNodeCommand,
  defaultDuplicateOffset,
} from "./duplicateNode";
export {
  DuplicateSelectionCommand,
  createDuplicateSelectionCommand,
  duplicateSelectionNodeIds,
  duplicateSelectionConnectorIds,
} from "./duplicateSelection";
export {
  createBringForwardCommand,
  createSendBackwardCommand,
  createBringToFrontCommand,
  createSendToBackCommand,
  createBringConnectorForwardCommand,
  createSendConnectorBackwardCommand,
  createBringConnectorToFrontCommand,
  createSendConnectorToBackCommand,
} from "./zOrder";
export type { ZOrderCommand } from "./zOrder";
export { nextDocumentZIndex, maxDocumentZIndex, minDocumentZIndex } from "./documentZIndex";
export {
  isFrameStackNode,
  isFrameStackItem,
  planFrameBandInsert,
  partitionStackByFrameBand,
  countFrameStackItems,
  clampStackIndexForBand,
  nextFrameBandZIndex,
} from "./frameZBand";
export {
  createBringSelectionForwardCommand,
  createBringSelectionToFrontCommand,
  createSendSelectionBackwardCommand,
  createSendSelectionToBackCommand,
} from "./selectionZOrder";
export { createFlipSelectionCommand } from "../history/FlipSelectionCommand";
