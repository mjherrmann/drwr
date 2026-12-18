/**
 * Save-as-template helpers: enablement predicate, save action, synthetic palette ids.
 */

import {
  buildTemplateSnapshot,
  countTopLayerGroupableTargets,
  createTemplateDefinition,
  deleteTemplateAndCleanupGroup,
  nextTemplateName,
  resolveTemplatePaletteCategory,
  type CustomPaletteGroup,
  type DiagramDocument,
  type IDiagramEngine,
  type PaletteItem,
  type SelectionState,
  type TemplateDefinition,
  type TemplateId,
  type TemplateSnapshot,
  asTemplateId,
} from "@drwr/core";

export const SAVE_AS_TEMPLATE_LABEL = "Save as Template";

export const REMOVE_TEMPLATE_HINT = "Right-click for options";

export const TEMPLATE_PALETTE_CATEGORY = "templates";

/** Synthetic palette typeId prefix — not a registered node type. */
export const TEMPLATE_TYPE_ID_PREFIX = "template:";

/** Leaf node count at or below this prefers full drawLocal; more still get geometry. */
export const TEMPLATE_PREVIEW_LEAF_LIMIT = 8;

export type TemplatePaletteItem = PaletteItem & {
  readonly templateId: TemplateId;
  /** Always `"svg"` when the snapshot has placeable content; `"label"` is unused for icons. */
  readonly previewMode: "svg" | "label";
  readonly snapshot: TemplateSnapshot;
  readonly customGroupId: TemplateDefinition["customGroupId"];
};

/** True when top-layer selection has ≥1 node, connector, and/or group. */
export function isSaveAsTemplateEnabled(
  selection: SelectionState,
  doc: DiagramDocument,
): boolean {
  return countTopLayerGroupableTargets(selection, doc) >= 1;
}

/** Build synthetic `template:<id>` type id for palette / drop. */
export function templateTypeId(id: TemplateId): string {
  return `${TEMPLATE_TYPE_ID_PREFIX}${String(id)}`;
}

/** Parse `template:<id>`; returns null when not a template typeId. */
export function parseTemplateTypeId(typeId: string): TemplateId | null {
  if (!typeId.startsWith(TEMPLATE_TYPE_ID_PREFIX)) return null;
  const raw = typeId.slice(TEMPLATE_TYPE_ID_PREFIX.length);
  if (raw.length === 0) return null;
  return asTemplateId(raw);
}

export interface BuildTemplatePaletteItemsOptions {
  readonly groups?: readonly CustomPaletteGroup[];
}

/** Map catalog definitions to palette items (omits nothing; caller skips empty list). */
export function buildTemplatePaletteItems(
  definitions: readonly TemplateDefinition[],
  options: BuildTemplatePaletteItemsOptions = {},
): readonly TemplatePaletteItem[] {
  const knownGroupIds = new Set(
    (options.groups ?? []).map((group) => String(group.id)),
  );
  return definitions.map((definition) => {
    const leafCount = definition.snapshot.nodes?.length ?? 0;
    const connectorCount = definition.snapshot.connectors?.length ?? 0;
    const hasGeometry = leafCount > 0 || connectorCount > 0;
    return {
      typeId: templateTypeId(definition.id),
      label: definition.name,
      category: resolveTemplatePaletteCategory({ definition, knownGroupIds }),
      templateId: definition.id,
      // Name stays on aria-label/title only — tiles always use SVG geometry.
      previewMode: hasGeometry ? "svg" : "label",
      snapshot: definition.snapshot,
      customGroupId: definition.customGroupId ?? null,
    };
  });
}

/**
 * Snapshot selection into the engine template catalog and emit catalog-changed.
 * Always mints a new template id and snapshot-local ids (never reuses another
 * definition's identity or icon geometry). Does not mutate document groups or
 * clear selection. Returns null on failure.
 */
export async function saveSelectionAsTemplate(
  engine: IDiagramEngine,
  selection: SelectionState,
): Promise<TemplateDefinition | null> {
  const catalog = engine.templateCatalog;
  if (catalog === null) return null;

  const doc = engine.documentStore.getDocument();
  if (!isSaveAsTemplateEnabled(selection, doc)) return null;

  // Mint id first so snapshot-local ids are unique per definition — shared
  // `tmpl_snap_N` ids across templates polluted adapter-backed palette icons.
  const id = asTemplateId(crypto.randomUUID());
  let counter = 0;
  const snapshot = buildTemplateSnapshot(
    engine.pluginHost.nodeRegistry,
    doc,
    selection,
    { allocateLocalId: () => `${String(id)}_${++counter}` },
  );
  if (snapshot === null) return null;

  const existing = await catalog.list();
  const definition = createTemplateDefinition({
    id,
    name: nextTemplateName(existing),
    snapshot,
  });
  await catalog.upsert(definition);
  engine.eventBus.emit("templateCatalog:changed", {});
  return definition;
}

/**
 * Remove a template from the engine catalog and notify listeners.
 * Auto-deletes emptied custom groups. Returns false when absent.
 */
export async function deleteTemplateFromCatalog(
  engine: IDiagramEngine,
  templateId: TemplateId,
): Promise<boolean> {
  const catalog = engine.templateCatalog;
  if (catalog === null) return false;
  const removed = await deleteTemplateAndCleanupGroup(catalog, templateId);
  if (removed) {
    engine.eventBus.emit("templateCatalog:changed", {});
  }
  return removed;
}
