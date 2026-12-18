export { EditorShell, type EditorShellProps } from "./bootstrap/EditorShell";
export { EditorLayout, type EditorLayoutProps } from "./EditorLayout";
export {
  ALL_PRODUCT_PLUGIN_IDS,
  createDiagramEngine,
  createPersistedDiagramEngine,
  DIAGRAM_PRODUCT_PLUGIN_IDS,
  INDEXED_DB_PERSISTENCE_PLUGIN_ID,
  isPersistencePluginLive,
  MEMORY_PERSISTENCE_PLUGIN_ID,
  PERSISTENCE_PLUGIN_ID,
  PLUGIN_LAB_DB_NAME,
  type CreateDiagramEngineOptions,
} from "./bootstrap/createDiagramEngine";
export {
  bootstrapDiagramEngine,
  useDiagramEngineBootstrap,
  type DiagramEngineBootstrapOptions,
  type DiagramEngineBootstrapResult,
} from "./bootstrap/useDiagramEngineBootstrap";
export {
  installErrorListeners,
  resolveAndConfigureAnonymousUser,
} from "./analytics";
export { OpenDocumentSetProvider, useOpenDocumentSet } from "./bootstrap/OpenDocumentSetProvider";
export {
  clearLastDocumentId,
  readLastDocumentId,
  writeLastDocumentId,
} from "./bootstrap/lastDocumentPointer";
export {
  clearOpenDocumentIds,
  readOpenDocumentIds,
  writeOpenDocumentIds,
} from "./bootstrap/openDocumentSet";
export { ToastProvider, useToast } from "./toast/ToastProvider";
export {
  decodeImageNaturalSize,
  fileToDataUrl,
  handleShapeDrop,
} from "./components/dropUtils";
export {
  restoreInstalledPlugins,
  tryInstallPlugin,
} from "./features/pluginLoader";
export type {
  PluginHookAccess,
  PluginInitializeOptions,
  PluginModule,
} from "./features/pluginArtifactLoader";
export {
  deregisterHooks,
  pluginHooks,
  registerHooks,
  resetHooksForTests,
  type PluginHooks,
  type RemoteDiagramDeleteResult,
} from "./features/pluginHookRegistry";
export {
  getCollabAuthProviders,
  setCollabAuthProviders,
  resetCollabAuthProvidersForTests,
  type CollabAuthProviders,
} from "./features/collabAuthBridge";
export {
  getEditorAuthBridge,
  setEditorAuthBridge,
  resetEditorAuthBridgeForTests,
  type EditorAuthBridge,
} from "./features/editorAuthBridge";
export {
  getCollabRuntimeOverrides,
  setCollabRuntimeOverrides,
  resetCollabRuntimeOverridesForTests,
  type CollabRuntimeBridgeOverrides,
} from "./features/collabRuntimeBridge";
export {
  isPluginInitialized,
  markPluginInitialized,
  resetPluginRuntimeForTests,
  subscribePluginRuntime,
} from "./features/pluginRuntime";
export {
  buildImagePayloadFromDataUrl,
  buildImagePayloadFromFile,
  installDiagramAssetBridge,
} from "./features/diagramAssets";
export {
  getDiagramImageAssetsPolicy,
  resetDiagramImageAssetsPolicyForTests,
  setDiagramImageAssetsPolicy,
  type DiagramImageAssetsPolicy,
} from "./features/diagramImageAssetsPolicy";