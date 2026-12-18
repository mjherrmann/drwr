/**
 * Template catalog data contracts (Template_Definition / Template_Snapshot).
 */

import type { SelectionClipboardNodeEntry } from "../../clipboard/types";
import type {
  ConnectorRecord,
  GroupMemberRef,
  SelectionGroupRecord,
} from "../../types";

/** Branded template catalog id. */
export type TemplateId = string & { readonly __brand?: "TemplateId" };

/** Cast a raw string into a {@link TemplateId}. */
export function asTemplateId(value: string): TemplateId {
  return value as TemplateId;
}

/** Branded custom palette group id. */
export type CustomPaletteGroupId = string & {
  readonly __brand?: "CustomPaletteGroupId";
};

/** Cast a raw string into a {@link CustomPaletteGroupId}. */
export function asCustomPaletteGroupId(value: string): CustomPaletteGroupId {
  return value as CustomPaletteGroupId;
}

/** Current Template_Definition schema version. */
export const TEMPLATE_DEFINITION_VERSION = 1 as const;

/**
 * Remapped ids are local to the snapshot (stable within the definition).
 * Outer instance shell is added at place time (`templateInstance: true`).
 */
export interface TemplateSnapshot {
  readonly nodes: readonly SelectionClipboardNodeEntry[];
  readonly connectors: readonly ConnectorRecord[];
  /** Nested/outer groups in snapshot space; place wraps a fresh instance shell. */
  readonly groups: readonly SelectionGroupRecord[];
  /**
   * Top-layer selection member refs after remapping — used as the place
   * instance group's `memberRefs`.
   */
  readonly topLayerRefs: readonly GroupMemberRef[];
}

/** Author-named custom palette section (templates only). */
export interface CustomPaletteGroup {
  readonly id: CustomPaletteGroupId;
  /** Author-chosen display name; uniqueness enforced among custom groups. */
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TemplateDefinition {
  readonly version: typeof TEMPLATE_DEFINITION_VERSION;
  readonly id: TemplateId;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly snapshot: TemplateSnapshot;
  /**
   * Phase 2: null / omitted → Default_Templates_Group (`"templates"`).
   * Non-null → member of that Custom_Palette_Group only.
   */
  readonly customGroupId?: CustomPaletteGroupId | null;
}
