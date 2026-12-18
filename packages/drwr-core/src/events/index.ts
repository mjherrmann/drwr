/**
 * Diagram_Event_Bus module.
 *
 * The typed `DiagramEventBus`, its `DiagramEventMap`, and payload helper types.
 * Also exposes Sync_Event_Set and Document_Event_Sink / Router contracts.
 */

export { DiagramEventBus } from "./DiagramEventBus";
export type { IDiagramEventBus } from "./DiagramEventBus";
export { DocumentEventRouter } from "./DocumentEventRouter";
export type { DocumentEventRouterOptions } from "./DocumentEventRouter";
export type {
  DocumentEventSink,
  EventOrigin,
  SinkContext,
} from "./DocumentEventSink";
export type {
  CodeBlockEditRequestedPayload,
  ConnectPreviewChangedPayload,
  ConnectPreviewState,
  ConnectorDefaultsChangedPayload,
  ContextMenuRequestedPayload,
  DiagramEventHandler,
  DiagramEventMap,
  DiagramEventType,
  DocumentListChangedPayload,
  DocumentRenamedPayload,
  DocumentSaveFailedPayload,
  DocumentSaveStartedPayload,
  HistoryChangedPayload,
  HoverPointerChangedPayload,
  ImageSelectRequestedPayload,
  LabelEditRequestedPayload,
  LabelEditTarget,
  NodeHoverPayload,
  PlacementPreviewChangedPayload,
  PlacementPreviewState,
  SelectionChangedPayload,
  SnapGuidesChangedPayload,
  ToolChangedPayload,
} from "./eventMap";
export { shouldHideConnectorForConnectPreview } from "./eventMap";
export { isDocumentMutatingEvent, isSyncEventType, SYNC_EVENT_SET } from "./syncEventSet";
export type { SyncEventType } from "./syncEventSet";
export {
  isDocumentStructurePatch,
  isSyncEvent,
} from "./eventBatch";
export type {
  DocumentStructurePatch,
  EventBatch,
  EventPatch,
  SyncEvent,
} from "./eventBatch";
export {
  applyBatch,
  applySyncEvent,
  invertBatch,
} from "./eventProcessor";
export type { EventProcessor } from "./eventProcessor";
export {
  createWasmDocEngineFromBytes,
  DRWR_WASM_DOC_ENGINE_KEY,
  getWasmDocEngine,
  initWasmDocEngine,
  parseBatch,
  serializeBatch,
  setWasmDocEngine,
} from "./wasmDocEngine";
export type { WasmDocEngine } from "./wasmDocEngine";
export { commitBatch } from "./documentStoreAdapter";
export { applyLocalOps } from "./localOpApply";
export { applyRemoteOps, handleOpsNotify } from "./remoteOpApply";
export {
  applyRemoteRpc,
  normalizeDocumentSnapshot,
  syncEventFromNotifyParams,
} from "./applyRemoteRpc";
export type {
  ApplyRemoteRpcMethod,
  ApplyRemoteRpcResult,
  ApplyRemoteRpcTarget,
} from "./applyRemoteRpc";
export type {
  CrdtOp,
  DeleteOp,
  InsertOp,
  OpApplyResult,
  OpError,
  SetOp,
  WireChunk,
} from "./crdtOps";

export { chunkOps, MAX_CHUNK_BYTES, OpBuffer, RETRY_BASE_MS, RETRY_MAX_ATTEMPTS, RETRY_MAX_MS } from "./opBuffer";
export type { OpBufferOptions, PermanentFailureEvent } from "./opBuffer";
export {
  reassembleSrcChunks,
  splitOversizedOp,
  splitUtf8String,
  MAX_CHUNK_STRING_BYTES,
} from "./splitOversizedOp";
export {
  connectorAdded,
  connectorEndpointChanged,
  connectorRemoved,
  connectorRoutingChanged,
  connectorStyled,
  connectorWaypointAdded,
  connectorWaypointMoved,
  connectorWaypointRemoved,
  connectorZChanged,
  documentCustomColorsChanged,
  documentDefaultsChanged,
  eventBatch,
  groupAdded,
  groupRemoved,
  groupUpdated,
  nodeAdded,
  nodeMoved,
  nodeRemoved,
  nodeRotated,
  nodeScaled,
  nodeStyled,
  nodeZChanged,
  sceneZIndexPatches,
} from "./eventPatches";
export type { SceneZIndexPatchEntry } from "./eventPatches";
export {
  isOpsNotify,
  parseOpsApplyResponse,
  parseOpsNotify,
  serializeOpsApply,
} from "./opsWireFormat";
export type {
  OpsApplyRequest,
  OpsApplyResponse,
  OpsNotifyMessage,
} from "./opsWireFormat";
