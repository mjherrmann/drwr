/**
 * Template catalog: sync port, local IndexedDB store, naming, and definition types.
 */

export type { TemplateSyncPort } from "./TemplateSyncPort";
export {
  LocalTemplateCatalogStore,
  normalizeTemplateDefinition,
  type LocalTemplateCatalogStoreOptions,
} from "./LocalTemplateCatalogStore";
export { InMemoryTemplateCatalogStore } from "./InMemoryTemplateCatalogStore";
export { nextTemplateName } from "./nextTemplateName";
export {
  createTemplateDefinition,
  type CreateTemplateDefinitionArgs,
} from "./createTemplateDefinition";
export {
  TEMPLATE_DEFINITION_VERSION,
  asCustomPaletteGroupId,
  asTemplateId,
  type CustomPaletteGroup,
  type CustomPaletteGroupId,
  type TemplateDefinition,
  type TemplateId,
  type TemplateSnapshot,
} from "./types";
export {
  CustomPaletteGroupError,
  createCustomPaletteGroup,
  deleteTemplateAndCleanupGroup,
  isCustomGroupNameTaken,
  moveTemplateToCustomGroup,
} from "./customPaletteGroups";
export {
  CUSTOM_GROUP_EXPORT_KIND,
  CUSTOM_GROUP_EXPORT_VERSION,
  asFreshCustomPaletteGroupId,
  customGroupExportFilename,
  decodeCustomGroupExport,
  encodeCustomGroupExport,
  importCustomGroupExport,
  type CustomGroupExportEnvelope,
  type DecodeCustomGroupExportResult,
} from "./customGroupExport";
export {
  CUSTOM_PALETTE_CATEGORY_PREFIX,
  DEFAULT_TEMPLATES_PALETTE_CATEGORY,
  customPaletteCategory,
  parseCustomPaletteCategory,
  resolveTemplatePaletteCategory,
  type ResolveTemplatePaletteCategoryArgs,
} from "./paletteCategories";
