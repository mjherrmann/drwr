/**
 * In-memory TemplateSyncPort for tests.
 */

import type { TemplateSyncPort } from "./TemplateSyncPort";
import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  TemplateDefinition,
  TemplateId,
} from "./types";
import { normalizeTemplateDefinition } from "./LocalTemplateCatalogStore";

/** Simple Map-backed catalog implementing the full TemplateSyncPort. */
export class InMemoryTemplateCatalogStore implements TemplateSyncPort {
  private readonly templates = new Map<string, TemplateDefinition>();
  private readonly groups = new Map<string, CustomPaletteGroup>();

  async list(): Promise<readonly TemplateDefinition[]> {
    return [...this.templates.values()].map(normalizeTemplateDefinition);
  }

  async get(id: TemplateId): Promise<TemplateDefinition | undefined> {
    const record = this.templates.get(String(id));
    return record === undefined ? undefined : normalizeTemplateDefinition(record);
  }

  async upsert(definition: TemplateDefinition): Promise<void> {
    this.templates.set(String(definition.id), normalizeTemplateDefinition(definition));
  }

  async delete(id: TemplateId): Promise<void> {
    this.templates.delete(String(id));
  }

  async listGroups(): Promise<readonly CustomPaletteGroup[]> {
    return [...this.groups.values()];
  }

  async getGroup(
    id: CustomPaletteGroupId,
  ): Promise<CustomPaletteGroup | undefined> {
    return this.groups.get(String(id));
  }

  async upsertGroup(group: CustomPaletteGroup): Promise<void> {
    this.groups.set(String(group.id), group);
  }

  async deleteGroup(id: CustomPaletteGroupId): Promise<void> {
    this.groups.delete(String(id));
  }
}
