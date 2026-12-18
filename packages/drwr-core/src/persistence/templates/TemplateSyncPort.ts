/**
 * Template_Sync_Port — replaceable catalog backend (local IndexedDB in v1).
 */

import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  TemplateDefinition,
  TemplateId,
} from "./types";

export interface TemplateSyncPort {
  list(): Promise<readonly TemplateDefinition[]>;
  get(id: TemplateId): Promise<TemplateDefinition | undefined>;
  upsert(definition: TemplateDefinition): Promise<void>;
  delete(id: TemplateId): Promise<void>;

  /** Phase 2 — custom palette groups (templates-only membership). */
  listGroups(): Promise<readonly CustomPaletteGroup[]>;
  getGroup(id: CustomPaletteGroupId): Promise<CustomPaletteGroup | undefined>;
  upsertGroup(group: CustomPaletteGroup): Promise<void>;
  deleteGroup(id: CustomPaletteGroupId): Promise<void>;
}
