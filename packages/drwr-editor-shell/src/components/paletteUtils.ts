/**
 * Palette grouping utilities for the Shape_Toolbar.
 *
 * Buckets registry palette items by `category` into a deterministic order
 * (`"basic"`, `"common"`, `"content"` first, remaining alphabetical) while
 * preserving registry insertion order within each bucket, and provides display
 * + disclosure-state helpers for the collapsible group sections.
 */

import type { PaletteItem } from "@drwr/core";
import { CUSTOM_PALETTE_CATEGORY_PREFIX } from "@drwr/core";

/** Categories that sort ahead of alphabetical groups and default to expanded. */
const PINNED_OPEN_CATEGORIES = ["basic", "common", "content", "templates"] as const;

export interface PaletteGroup {
  readonly category: string;
  readonly items: readonly PaletteItem[];
}

function isCustomTemplateCategory(category: string): boolean {
  return category.startsWith(CUSTOM_PALETTE_CATEGORY_PREFIX);
}

function pinnedOpenRank(category: string): number {
  const index = (PINNED_OPEN_CATEGORIES as readonly string[]).indexOf(category);
  return index === -1 ? PINNED_OPEN_CATEGORIES.length : index;
}

/**
 * Sort key for palette sections.
 * Pinned → custom template groups (by display label) → other categories alphabetically.
 */
function compareCategories(
  a: string,
  b: string,
  labelFor: (category: string) => string,
): number {
  if (a === b) return 0;
  const aCustom = isCustomTemplateCategory(a);
  const bCustom = isCustomTemplateCategory(b);
  const aPinned = pinnedOpenRank(a);
  const bPinned = pinnedOpenRank(b);
  const aInPinned = aPinned < PINNED_OPEN_CATEGORIES.length;
  const bInPinned = bPinned < PINNED_OPEN_CATEGORIES.length;

  if (aInPinned && bInPinned) return aPinned - bPinned;
  if (aInPinned) return -1;
  if (bInPinned) return 1;
  // Custom template groups sit right after pinned (templates), before other plugins.
  if (aCustom && bCustom) {
    return labelFor(a).localeCompare(labelFor(b)) || a.localeCompare(b);
  }
  if (aCustom) return -1;
  if (bCustom) return 1;
  return a.localeCompare(b);
}

export interface GroupPaletteItemsOptions {
  /** Resolve a display label for sorting custom groups (defaults to category string). */
  readonly labelForCategory?: (category: string) => string;
}

/**
 * Group palette items by `category`.
 *
 * Group order is `"basic"`, `"common"`, `"content"`, then `"templates"` (when
 * present), then custom template groups (by label), then remaining categories
 * sorted alphabetically via `localeCompare`.
 * Within each group, items keep the order in which they were returned by the
 * registry / extra feed.
 */
export function groupPaletteItems(
  items: readonly PaletteItem[],
  options: GroupPaletteItemsOptions = {},
): readonly PaletteGroup[] {
  const labelFor = options.labelForCategory ?? ((category: string) => category);
  const buckets = new Map<string, PaletteItem[]>();
  for (const item of items) {
    const bucket = buckets.get(item.category);
    if (bucket === undefined) {
      buckets.set(item.category, [item]);
    } else {
      bucket.push(item);
    }
  }

  const categories = [...buckets.keys()].sort((a, b) =>
    compareCategories(a, b, labelFor),
  );

  return categories.map((category) => ({
    category,
    items: buckets.get(category) ?? [],
  }));
}

/** Title-case a raw category value for display (e.g. `"basic"` → `"Basic"`). */
export function humanizeCategory(category: string): string {
  return category
    .split(/\s+/)
    .map((word) => (word.length === 0 ? word : word[0]!.toUpperCase() + word.slice(1)))
    .join(" ");
}

/**
 * Resolve whether a group is expanded. When the category is absent from the
 * state map, pinned categories and custom template groups default to expanded;
 * other plugin categories collapse.
 */
export function isGroupExpanded(category: string, state: Record<string, boolean>): boolean {
  if (category in state) return state[category]!;
  if ((PINNED_OPEN_CATEGORIES as readonly string[]).includes(category)) return true;
  return isCustomTemplateCategory(category);
}
