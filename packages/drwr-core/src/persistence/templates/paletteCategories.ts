/**
 * Palette category helpers for default templates vs custom groups.
 */

import type { CustomPaletteGroupId, TemplateDefinition } from "./types";
import { asCustomPaletteGroupId } from "./types";

/** Default_Templates_Group category key. */
export const DEFAULT_TEMPLATES_PALETTE_CATEGORY = "templates";

/** Prefix for custom palette section categories: `custom:<groupId>`. */
export const CUSTOM_PALETTE_CATEGORY_PREFIX = "custom:";

export function customPaletteCategory(id: CustomPaletteGroupId): string {
  return `${CUSTOM_PALETTE_CATEGORY_PREFIX}${String(id)}`;
}

export function parseCustomPaletteCategory(
  category: string,
): CustomPaletteGroupId | null {
  if (!category.startsWith(CUSTOM_PALETTE_CATEGORY_PREFIX)) return null;
  const raw = category.slice(CUSTOM_PALETTE_CATEGORY_PREFIX.length);
  if (raw.length === 0) return null;
  return asCustomPaletteGroupId(raw);
}

export interface ResolveTemplatePaletteCategoryArgs {
  readonly definition: TemplateDefinition;
  /** Known custom group ids currently in the catalog. */
  readonly knownGroupIds: ReadonlySet<string>;
}

/**
 * Resolve palette category for a template. Orphan customGroupId → default.
 */
export function resolveTemplatePaletteCategory(
  args: ResolveTemplatePaletteCategoryArgs,
): string {
  const groupId = args.definition.customGroupId ?? null;
  if (groupId === null) return DEFAULT_TEMPLATES_PALETTE_CATEGORY;
  if (!args.knownGroupIds.has(String(groupId))) {
    return DEFAULT_TEMPLATES_PALETTE_CATEGORY;
  }
  return customPaletteCategory(groupId);
}
