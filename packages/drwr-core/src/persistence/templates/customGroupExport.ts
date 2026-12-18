/**
 * Portable Custom_Group_Export encode / decode / import.
 */

import type { TemplateSyncPort } from "./TemplateSyncPort";
import {
  createCustomPaletteGroup,
  CustomPaletteGroupError,
  isCustomGroupNameTaken,
} from "./customPaletteGroups";
import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  TemplateDefinition,
  TemplateId,
} from "./types";
import {
  asCustomPaletteGroupId,
  asTemplateId,
  TEMPLATE_DEFINITION_VERSION,
} from "./types";

export const CUSTOM_GROUP_EXPORT_KIND = "drwr.customPaletteGroup" as const;
export const CUSTOM_GROUP_EXPORT_VERSION = 1 as const;

export interface CustomGroupExportEnvelope {
  readonly kind: typeof CUSTOM_GROUP_EXPORT_KIND;
  readonly version: typeof CUSTOM_GROUP_EXPORT_VERSION;
  readonly exportedAt: string;
  readonly group: { readonly name: string };
  readonly templates: readonly TemplateDefinition[];
}

export type DecodeCustomGroupExportResult =
  | { readonly ok: true; readonly envelope: CustomGroupExportEnvelope }
  | { readonly ok: false; readonly reason: string };

function isTemplateSnapshot(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const snapshot = value as Record<string, unknown>;
  return (
    Array.isArray(snapshot.nodes) &&
    Array.isArray(snapshot.connectors) &&
    Array.isArray(snapshot.groups) &&
    Array.isArray(snapshot.topLayerRefs)
  );
}

function isExportTemplateDefinition(value: unknown): value is TemplateDefinition {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.version === TEMPLATE_DEFINITION_VERSION &&
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string" &&
    isTemplateSnapshot(record.snapshot)
  );
}

function stripCustomGroupId(definition: TemplateDefinition): TemplateDefinition {
  const { customGroupId: _ignored, ...rest } = definition;
  return rest;
}

/** Encode one custom group and its member templates into a portable envelope. */
export function encodeCustomGroupExport(args: {
  readonly group: CustomPaletteGroup;
  readonly templates: readonly TemplateDefinition[];
  readonly now?: Date;
}): CustomGroupExportEnvelope {
  const members = args.templates.filter(
    (definition) => definition.customGroupId === args.group.id,
  );
  return {
    kind: CUSTOM_GROUP_EXPORT_KIND,
    version: CUSTOM_GROUP_EXPORT_VERSION,
    exportedAt: (args.now ?? new Date()).toISOString(),
    group: { name: args.group.name },
    templates: members.map(stripCustomGroupId),
  };
}

/** Validate unknown JSON as a Custom_Group_Export envelope. */
export function decodeCustomGroupExport(
  raw: unknown,
): DecodeCustomGroupExportResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "Export file is not a JSON object" };
  }
  const record = raw as Record<string, unknown>;
  if (record.kind !== CUSTOM_GROUP_EXPORT_KIND) {
    return { ok: false, reason: "Unrecognized export kind" };
  }
  if (record.version !== CUSTOM_GROUP_EXPORT_VERSION) {
    return { ok: false, reason: "Unsupported export version" };
  }
  if (typeof record.exportedAt !== "string") {
    return { ok: false, reason: "Missing exportedAt" };
  }
  if (
    typeof record.group !== "object" ||
    record.group === null ||
    Array.isArray(record.group) ||
    typeof (record.group as { name?: unknown }).name !== "string" ||
    (record.group as { name: string }).name.trim().length === 0
  ) {
    return { ok: false, reason: "Missing or empty group name" };
  }
  if (!Array.isArray(record.templates)) {
    return { ok: false, reason: "templates must be an array" };
  }
  const templates: TemplateDefinition[] = [];
  for (const entry of record.templates) {
    if (!isExportTemplateDefinition(entry)) {
      return { ok: false, reason: "Invalid template definition in export" };
    }
    templates.push(entry);
  }
  return {
    ok: true,
    envelope: {
      kind: CUSTOM_GROUP_EXPORT_KIND,
      version: CUSTOM_GROUP_EXPORT_VERSION,
      exportedAt: record.exportedAt,
      group: { name: (record.group as { name: string }).name.trim() },
      templates,
    },
  };
}

async function resolveImportedGroupName(
  port: TemplateSyncPort,
  baseName: string,
): Promise<string> {
  const trimmed = baseName.trim();
  if (!(await isCustomGroupNameTaken(port, trimmed))) {
    return trimmed;
  }
  const first = `${trimmed} (imported)`;
  if (!(await isCustomGroupNameTaken(port, first))) {
    return first;
  }
  let n = 2;
  while (await isCustomGroupNameTaken(port, `${trimmed} (imported ${n})`)) {
    n += 1;
  }
  return `${trimmed} (imported ${n})`;
}

/**
 * Import an export envelope: mint new group + template ids; safe name merge.
 * Keeps snapshot content and template display names; refreshes catalog timestamps.
 */
export async function importCustomGroupExport(
  port: TemplateSyncPort,
  envelope: CustomGroupExportEnvelope,
  options: {
    readonly allocateTemplateId?: () => TemplateId;
    readonly allocateGroupId?: () => CustomPaletteGroupId;
    readonly now?: Date;
  } = {},
): Promise<CustomPaletteGroup> {
  const resolvedName = await resolveImportedGroupName(port, envelope.group.name);
  const now = (options.now ?? new Date()).toISOString();
  let group: CustomPaletteGroup;
  try {
    group = await createCustomPaletteGroup(
      port,
      resolvedName,
      options.allocateGroupId !== undefined && options.now !== undefined
        ? { allocateId: options.allocateGroupId, now: options.now }
        : options.allocateGroupId !== undefined
          ? { allocateId: options.allocateGroupId }
          : options.now !== undefined
            ? { now: options.now }
            : {},
    );
  } catch (error) {
    if (error instanceof CustomPaletteGroupError) throw error;
    throw error;
  }

  for (const template of envelope.templates) {
    const id =
      options.allocateTemplateId?.() ?? asTemplateId(crypto.randomUUID());
    await port.upsert({
      version: TEMPLATE_DEFINITION_VERSION,
      id,
      name: template.name,
      createdAt: now,
      updatedAt: now,
      snapshot: template.snapshot,
      customGroupId: group.id,
    });
  }
  return group;
}

/** Suggested download filename for a group export. */
export function customGroupExportFilename(groupName: string): string {
  const sanitized = groupName
    .trim()
    .replace(/[^\w\s-]+/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 80);
  const base = sanitized.length > 0 ? sanitized : "template-group";
  return `${base}.drwr-template-group.json`;
}

export function asFreshCustomPaletteGroupId(): CustomPaletteGroupId {
  return asCustomPaletteGroupId(crypto.randomUUID());
}
