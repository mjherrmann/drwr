/**
 * Auto-name helper for new template definitions (`Template N`).
 */

import type { TemplateDefinition } from "./types";

const TEMPLATE_NAME_PATTERN = /^Template (\d+)$/;

/**
 * Next display name from existing catalog titles matching `/^Template (\d+)$/`.
 * Starts at `Template 1` when none match.
 */
export function nextTemplateName(existing: readonly TemplateDefinition[]): string {
  let max = 0;
  for (const entry of existing) {
    const match = TEMPLATE_NAME_PATTERN.exec(entry.name);
    if (match === null) continue;
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > max) {
      max = value;
    }
  }
  return `Template ${max + 1}`;
}
