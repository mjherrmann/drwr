/**
 * Persistence module — Document_Serializer and IndexedDB_Repository.
 */

export { DocumentSerializer, documentsDeepEqual, deserializeEndpoint } from "./DocumentSerializer";
export type { SerializedConnector, SerializedDiagramDocument, SerializedNode } from "./DocumentSerializer";
export { BrowserIndexedDBRepository } from "./IndexedDBRepository";
export type {
  DocumentMeta,
  IndexedDBRepository,
  IndexedDBRepositoryOptions,
  PersistenceRepository,
} from "./IndexedDBRepository";
export type { PersistencePort } from "./PersistencePort";
export {
  PERSISTENCE_ASSET_SRC_SCHEME,
  isPersistenceAssetReference,
  persistenceAssetIdFromSrc,
  supportsRemoteImageAssetBinding,
  type PersistenceAssetDownloadContext,
  type PersistenceAssetUploadContext,
  type PersistenceImageAssetUploadInput,
  type PersistenceImageAssetUploadResult,
  type RemoteImageAssetBindable,
  type RemoteImageAssetDelegate,
} from "./assetPersistenceTypes";
export { createNoopAssetPersistenceMethods } from "./persistenceAssetDefaults";
export {
  createRepositoryPersistencePlugin,
  type CreateRepositoryPersistencePluginOptions,
} from "./createRepositoryPersistencePlugin";
export {
  RepositoryPersistencePort,
  mintDocumentId,
  type RepositoryPersistencePortOptions,
} from "./repositoryPersistencePort";
export { installRepositoryPersistence } from "./installRepositoryPersistence";
export {
  bindPersistencePortMethods,
  createRepositoryPersistenceSurface,
  resolveRepositoryPersistencePort,
} from "./persistencePortSurface";
export { persistencePlugin, PERSISTENCE_PLUGIN_ID } from "./persistencePlugin";
export type { PersistencePluginOptions } from "./persistencePlugin";
export {
  NoopPersistenceRepository,
  isNoopPersistenceRepository,
  type ActiveDocumentSource,
} from "./noopPersistenceRepository";
export {
  createNoopPersistencePort,
  isNoopPersistencePort,
  type NoopPersistencePort,
} from "./noopPersistencePort";
export {
  ANONYMOUS_USER_ID_KEY,
  FEATURE_UNLOCK_KEY_PREFIX,
  PLUGIN_INSTALL_KEY_PREFIX,
  getOrCreateAnonymousUserId,
  getPluginInstall,
  isPluginInstallEnabled,
  isPluginInstalled,
  listPluginInstalls,
  pluginInstallSettingId,
  putPluginInstall,
  removePluginInstall,
} from "./appSettings";
export type { AppSettingRecord, PluginInstallRecord } from "./appSettings";
export {
  APP_SETTINGS_STORE_NAME,
  ASSETS_STORE_NAME,
  DB_VERSION,
  DEFAULT_DB_NAME,
  DOCUMENTS_STORE_NAME,
  TEMPLATE_PALETTE_GROUPS_STORE_NAME,
  TEMPLATES_STORE_NAME,
  openDrwrDatabase,
  upgradeDrwrDatabase,
} from "./drwrDatabase";
export {
  BrowserAssetCacheRepository,
  type AssetCacheRecord,
  type AssetCacheRepository,
  type AssetCacheRepositoryOptions,
} from "./AssetCacheRepository";
export {
  CannotDeleteActiveDocumentError,
  DocumentNotFoundError,
  UnknownTypeError,
} from "./errors";
export {
  LocalTemplateCatalogStore,
  TEMPLATE_DEFINITION_VERSION,
  asCustomPaletteGroupId,
  asTemplateId,
  createTemplateDefinition,
  nextTemplateName,
  normalizeTemplateDefinition,
  InMemoryTemplateCatalogStore,
  CustomPaletteGroupError,
  createCustomPaletteGroup,
  deleteTemplateAndCleanupGroup,
  isCustomGroupNameTaken,
  moveTemplateToCustomGroup,
  CUSTOM_GROUP_EXPORT_KIND,
  CUSTOM_GROUP_EXPORT_VERSION,
  asFreshCustomPaletteGroupId,
  customGroupExportFilename,
  decodeCustomGroupExport,
  encodeCustomGroupExport,
  importCustomGroupExport,
  CUSTOM_PALETTE_CATEGORY_PREFIX,
  DEFAULT_TEMPLATES_PALETTE_CATEGORY,
  customPaletteCategory,
  parseCustomPaletteCategory,
  resolveTemplatePaletteCategory,
  type CreateTemplateDefinitionArgs,
  type CustomPaletteGroup,
  type CustomPaletteGroupId,
  type CustomGroupExportEnvelope,
  type DecodeCustomGroupExportResult,
  type LocalTemplateCatalogStoreOptions,
  type ResolveTemplatePaletteCategoryArgs,
  type TemplateDefinition,
  type TemplateId,
  type TemplateSnapshot,
  type TemplateSyncPort,
} from "./templates";
