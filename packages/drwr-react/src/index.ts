/**
 * Public API surface for the drwr React bindings.
 */

export const DRWR_REACT_VERSION = "0.0.0";

export { EngineProvider, useDiagramEngine } from "./context/EngineContext";
export type { EngineProviderProps } from "./context/EngineContext";

export { DiagramHost } from "./components/DiagramHost";
export type { DiagramHostProps } from "./components/DiagramHost";

export { useSelection } from "./hooks/useSelection";
export { useActiveTool } from "./hooks/useActiveTool";
export {
  useApplicableSelectionTools,
  useDefaultTools,
} from "./hooks/useApplicableSelectionTools";
export { useContextMenuRequest } from "./hooks/useContextMenuRequest";
export type { ContextMenuRequestState } from "./hooks/useContextMenuRequest";
export { useLabelEditRequest } from "./hooks/useLabelEditRequest";
export type { LabelEditRequestState } from "./hooks/useLabelEditRequest";
export { useCodeBlockEditRequest } from "./hooks/useCodeBlockEditRequest";
export type { CodeBlockEditRequestState } from "./hooks/useCodeBlockEditRequest";
export { useViewport } from "./hooks/useViewport";
export { useGridSettings } from "./hooks/useGridSettings";
export { useConnectorAuthoringDefaults } from "./hooks/useConnectorAuthoringDefaults";
export type { UseConnectorAuthoringDefaultsResult } from "./hooks/useConnectorAuthoringDefaults";
export { useRenderBackendKind } from "./hooks/useRenderBackendKind";
export { useHistoryState } from "./hooks/useHistoryState";
export type { HistoryState } from "./hooks/useHistoryState";
export { useDocumentMeta } from "./hooks/useDocumentMeta";
export type { DocumentMetaState } from "./hooks/useDocumentMeta";
export { useDocumentList } from "./hooks/useDocumentList";
export { useAutosaveStatus } from "./hooks/useAutosaveStatus";
export type { AutosaveStatus } from "./hooks/useAutosaveStatus";

export {
  DefaultSelectionToolUiRegistry,
  createSelectionToolUiRegistry,
  getSharedSelectionToolUiRegistry,
  resetSharedSelectionToolUiRegistry,
  asReactSelectionToolBinding,
} from "./selectionTools/SelectionToolUiRegistry";
export type {
  SelectionToolUiBinding,
  SelectionToolUiProps,
  SelectionToolUiRegistry,
} from "./selectionTools/SelectionToolUiRegistry";

export {
  FileMenuShellBridgeProvider,
  useFileMenuShellBridge,
} from "./fileMenu/FileMenuShellBridge";
export type { FileMenuShellBridge } from "./fileMenu/FileMenuShellBridge";
