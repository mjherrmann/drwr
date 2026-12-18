/**
 * Move / create custom palette groups; auto-delete emptied groups.
 */

import type { TemplateSyncPort } from "./TemplateSyncPort";
import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  TemplateId,
} from "./types";
import { asCustomPaletteGroupId } from "./types";

export class CustomPaletteGroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomPaletteGroupError";
  }
}

function trimName(name: string): string {
  return name.trim();
}

/** True when another group already uses this display name (case-sensitive trim). */
export async function isCustomGroupNameTaken(
  port: TemplateSyncPort,
  name: string,
  excludeId?: CustomPaletteGroupId,
): Promise<boolean> {
  const trimmed = trimName(name);
  const groups = await port.listGroups();
  return groups.some(
    (group) =>
      group.name === trimmed &&
      (excludeId === undefined || group.id !== excludeId),
  );
}

/**
 * Create a custom palette group. Rejects empty or duplicate names.
 */
export async function createCustomPaletteGroup(
  port: TemplateSyncPort,
  name: string,
  options: { readonly allocateId?: () => CustomPaletteGroupId; readonly now?: Date } = {},
): Promise<CustomPaletteGroup> {
  const trimmed = trimName(name);
  if (trimmed.length === 0) {
    throw new CustomPaletteGroupError("Group name cannot be empty");
  }
  if (await isCustomGroupNameTaken(port, trimmed)) {
    throw new CustomPaletteGroupError(`A group named "${trimmed}" already exists`);
  }
  const now = (options.now ?? new Date()).toISOString();
  const group: CustomPaletteGroup = {
    id: options.allocateId?.() ?? asCustomPaletteGroupId(crypto.randomUUID()),
    name: trimmed,
    createdAt: now,
    updatedAt: now,
  };
  await port.upsertGroup(group);
  return group;
}

async function deleteGroupIfEmpty(
  port: TemplateSyncPort,
  groupId: CustomPaletteGroupId | null | undefined,
): Promise<void> {
  if (groupId === null || groupId === undefined) return;
  const members = (await port.list()).filter(
    (definition) => definition.customGroupId === groupId,
  );
  if (members.length === 0) {
    await port.deleteGroup(groupId);
  }
}

/**
 * Assign a template to a custom group (or null = Default_Templates_Group).
 * Auto-deletes the previous custom group when it becomes empty.
 */
export async function moveTemplateToCustomGroup(
  port: TemplateSyncPort,
  templateId: TemplateId,
  customGroupId: CustomPaletteGroupId | null,
): Promise<void> {
  const existing = await port.get(templateId);
  if (existing === undefined) {
    throw new CustomPaletteGroupError(`Template ${String(templateId)} not found`);
  }
  if (customGroupId !== null) {
    const group = await port.getGroup(customGroupId);
    if (group === undefined) {
      throw new CustomPaletteGroupError(
        `Custom group ${String(customGroupId)} not found`,
      );
    }
  }
  const previousGroupId = existing.customGroupId ?? null;
  if (previousGroupId === customGroupId) return;

  await port.upsert({
    ...existing,
    customGroupId,
    updatedAt: new Date().toISOString(),
  });
  await deleteGroupIfEmpty(port, previousGroupId);
}

/**
 * Delete a template and auto-delete its custom group if emptied.
 */
export async function deleteTemplateAndCleanupGroup(
  port: TemplateSyncPort,
  templateId: TemplateId,
): Promise<boolean> {
  const existing = await port.get(templateId);
  if (existing === undefined) return false;
  const previousGroupId = existing.customGroupId ?? null;
  await port.delete(templateId);
  await deleteGroupIfEmpty(port, previousGroupId);
  return true;
}
