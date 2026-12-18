/**
 * Unit tests for custom palette group helpers and export/import codec.
 */

import { describe, expect, it } from "vitest";

import {
  CUSTOM_GROUP_EXPORT_KIND,
  CUSTOM_GROUP_EXPORT_VERSION,
  CustomPaletteGroupError,
  InMemoryTemplateCatalogStore,
  TEMPLATE_DEFINITION_VERSION,
  asCustomPaletteGroupId,
  asTemplateId,
  createCustomPaletteGroup,
  customPaletteCategory,
  decodeCustomGroupExport,
  deleteTemplateAndCleanupGroup,
  encodeCustomGroupExport,
  importCustomGroupExport,
  moveTemplateToCustomGroup,
  resolveTemplatePaletteCategory,
  type TemplateDefinition,
} from "./index";

function makeDefinition(
  id: string,
  name: string,
  overrides: Partial<TemplateDefinition> = {},
): TemplateDefinition {
  const now = "2026-07-18T00:00:00.000Z";
  return {
    version: TEMPLATE_DEFINITION_VERSION,
    id: asTemplateId(id),
    name,
    createdAt: now,
    updatedAt: now,
    snapshot: { nodes: [], connectors: [], groups: [], topLayerRefs: [] },
    customGroupId: null,
    ...overrides,
  };
}

describe("createCustomPaletteGroup / moveTemplateToCustomGroup", () => {
  it("creates a named group and rejects empty or duplicate names", async () => {
    const port = new InMemoryTemplateCatalogStore();
    const group = await createCustomPaletteGroup(port, "  Network  ", {
      allocateId: () => asCustomPaletteGroupId("tpg_1"),
    });
    expect(group).toEqual(
      expect.objectContaining({ id: "tpg_1", name: "Network" }),
    );

    await expect(createCustomPaletteGroup(port, "   ")).rejects.toBeInstanceOf(
      CustomPaletteGroupError,
    );
    await expect(createCustomPaletteGroup(port, "Network")).rejects.toThrow(
      /already exists/,
    );
  });

  it("moves a template and auto-deletes emptied previous group", async () => {
    const port = new InMemoryTemplateCatalogStore();
    const a = await createCustomPaletteGroup(port, "A", {
      allocateId: () => asCustomPaletteGroupId("tpg_a"),
    });
    const b = await createCustomPaletteGroup(port, "B", {
      allocateId: () => asCustomPaletteGroupId("tpg_b"),
    });
    await port.upsert(makeDefinition("t1", "T1", { customGroupId: a.id }));

    await moveTemplateToCustomGroup(port, asTemplateId("t1"), b.id);
    expect((await port.get(asTemplateId("t1")))?.customGroupId).toBe(b.id);
    expect(await port.getGroup(a.id)).toBeUndefined();

    await moveTemplateToCustomGroup(port, asTemplateId("t1"), null);
    expect((await port.get(asTemplateId("t1")))?.customGroupId).toBeNull();
    expect(await port.getGroup(b.id)).toBeUndefined();
  });

  it("deletes template and cleans up empty custom group", async () => {
    const port = new InMemoryTemplateCatalogStore();
    const group = await createCustomPaletteGroup(port, "Solo", {
      allocateId: () => asCustomPaletteGroupId("tpg_solo"),
    });
    await port.upsert(makeDefinition("t1", "T1", { customGroupId: group.id }));
    expect(await deleteTemplateAndCleanupGroup(port, asTemplateId("t1"))).toBe(
      true,
    );
    expect(await port.list()).toEqual([]);
    expect(await port.listGroups()).toEqual([]);
  });
});

describe("custom group export/import", () => {
  it("round-trips placeable templates under a new group with new ids", async () => {
    const port = new InMemoryTemplateCatalogStore();
    const group = await createCustomPaletteGroup(port, "Network icons", {
      allocateId: () => asCustomPaletteGroupId("tpg_src"),
    });
    await port.upsert(
      makeDefinition("tmpl_src", "Router pair", { customGroupId: group.id }),
    );
    const envelope = encodeCustomGroupExport({
      group,
      templates: await port.list(),
      now: new Date("2026-07-18T12:00:00.000Z"),
    });
    expect(envelope.kind).toBe(CUSTOM_GROUP_EXPORT_KIND);
    expect(envelope.version).toBe(CUSTOM_GROUP_EXPORT_VERSION);
    expect(envelope.templates).toHaveLength(1);
    expect(envelope.templates[0]?.customGroupId).toBeUndefined();

    const target = new InMemoryTemplateCatalogStore();
    const imported = await importCustomGroupExport(target, envelope, {
      allocateGroupId: () => asCustomPaletteGroupId("tpg_new"),
      allocateTemplateId: () => asTemplateId("tmpl_new"),
      now: new Date("2026-07-19T00:00:00.000Z"),
    });
    expect(imported.id).toBe("tpg_new");
    expect(imported.name).toBe("Network icons");
    const listed = await target.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toEqual(
      expect.objectContaining({
        id: "tmpl_new",
        name: "Router pair",
        customGroupId: "tpg_new",
      }),
    );
  });

  it("suffixes imported group name on collision", async () => {
    const port = new InMemoryTemplateCatalogStore();
    await createCustomPaletteGroup(port, "Network icons");
    const envelope = {
      kind: CUSTOM_GROUP_EXPORT_KIND,
      version: CUSTOM_GROUP_EXPORT_VERSION,
      exportedAt: "2026-07-18T12:00:00.000Z",
      group: { name: "Network icons" },
      templates: [makeDefinition("x", "T")],
    } as const;
    const imported = await importCustomGroupExport(port, envelope);
    expect(imported.name).toBe("Network icons (imported)");
  });

  it("rejects invalid export payloads without writing", async () => {
    expect(decodeCustomGroupExport(null).ok).toBe(false);
    expect(decodeCustomGroupExport({ kind: "other" }).ok).toBe(false);
    expect(
      decodeCustomGroupExport({
        kind: CUSTOM_GROUP_EXPORT_KIND,
        version: CUSTOM_GROUP_EXPORT_VERSION,
        exportedAt: "x",
        group: { name: "" },
        templates: [],
      }).ok,
    ).toBe(false);

    const port = new InMemoryTemplateCatalogStore();
    const before = await port.list();
    const decoded = decodeCustomGroupExport({ not: "valid" });
    expect(decoded.ok).toBe(false);
    expect(await port.list()).toEqual(before);
  });
});

describe("resolveTemplatePaletteCategory", () => {
  it("uses templates for null/orphan and custom:<id> for known groups", () => {
    const known = new Set(["tpg_1"]);
    expect(
      resolveTemplatePaletteCategory({
        definition: makeDefinition("t", "T", { customGroupId: null }),
        knownGroupIds: known,
      }),
    ).toBe("templates");
    expect(
      resolveTemplatePaletteCategory({
        definition: makeDefinition("t", "T", {
          customGroupId: asCustomPaletteGroupId("missing"),
        }),
        knownGroupIds: known,
      }),
    ).toBe("templates");
    expect(
      resolveTemplatePaletteCategory({
        definition: makeDefinition("t", "T", {
          customGroupId: asCustomPaletteGroupId("tpg_1"),
        }),
        knownGroupIds: known,
      }),
    ).toBe(customPaletteCategory(asCustomPaletteGroupId("tpg_1")));
  });
});
