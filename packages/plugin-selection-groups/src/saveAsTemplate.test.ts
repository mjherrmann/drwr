/**
 * Unit tests for save-as-template helpers and palette id parsing.
 */

// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import {
  DiagramEngine,
  InMemoryTemplateCatalogStore,
  PLATFORM_TEST_RECT_TYPE_ID,
  asNodeId,
  createNodeRecord,
  createTestRectNodeType,
  type TemplateDefinition,
  type TemplateId,
  type TemplateSyncPort,
} from "@drwr/core";

import {
  SAVE_AS_TEMPLATE_LABEL,
  TEMPLATE_PALETTE_CATEGORY,
  TEMPLATE_TYPE_ID_PREFIX,
  buildTemplatePaletteItems,
  deleteTemplateFromCatalog,
  isSaveAsTemplateEnabled,
  parseTemplateTypeId,
  saveSelectionAsTemplate,
  templateTypeId,
} from "./saveAsTemplate";

function makeEngine(catalog?: TemplateSyncPort): DiagramEngine {
  const engine = new DiagramEngine(
    catalog === undefined
      ? {}
      : { templateCatalog: catalog },
  );
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  return engine;
}

describe("saveAsTemplate helpers", () => {
  it("exposes Save as Template label", () => {
    expect(SAVE_AS_TEMPLATE_LABEL).toBe("Save as Template");
  });

  it("enables save for non-empty selection and disables for empty", () => {
    const engine = makeEngine();
    const doc = engine.documentStore.getDocument();
    expect(
      isSaveAsTemplateEnabled(
        { nodeIds: [], connectorIds: [], groupIds: [] },
        doc,
      ),
    ).toBe(false);

    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    expect(
      isSaveAsTemplateEnabled(
        { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
        engine.documentStore.getDocument(),
      ),
    ).toBe(true);
  });

  it("round-trips synthetic template type ids", () => {
    const id = templateTypeId("tmpl_abc" as TemplateId);
    expect(id).toBe(`${TEMPLATE_TYPE_ID_PREFIX}tmpl_abc`);
    expect(parseTemplateTypeId(id)).toBe("tmpl_abc");
    expect(parseTemplateTypeId("square")).toBeNull();
    expect(parseTemplateTypeId(TEMPLATE_TYPE_ID_PREFIX)).toBeNull();
  });

  it("builds templates-category palette items with preview mode", () => {
    const def: TemplateDefinition = {
      version: 1,
      id: "tmpl_1" as TemplateId,
      name: "Template 1",
      createdAt: "2026-07-18T00:00:00.000Z",
      updatedAt: "2026-07-18T00:00:00.000Z",
      snapshot: {
        nodes: [
          {
            node: createNodeRecord({
              id: asNodeId("n1"),
              type: PLATFORM_TEST_RECT_TYPE_ID,
              bounds: { x: 0, y: 0, width: 20, height: 20 },
            }),
            adapterPayload: {},
          },
        ],
        connectors: [],
        groups: [],
        topLayerRefs: [{ kind: "node", id: asNodeId("n1") }],
      },
    };
    const items = buildTemplatePaletteItems([def]);
    expect(items).toHaveLength(1);
    expect(items[0]!.category).toBe(TEMPLATE_PALETTE_CATEGORY);
    expect(items[0]!.typeId).toBe(templateTypeId(def.id));
    expect(items[0]!.previewMode).toBe("svg");
    expect(items[0]!.label).toBe("Template 1");
  });

  it("saves selection without mutating document groups and notifies catalog", async () => {
    const catalog = new InMemoryTemplateCatalogStore();
    const engine = makeEngine(catalog);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 60, y: 0, width: 40, height: 40 },
      }),
    );
    const selection = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(selection);

    const changed = vi.fn();
    engine.eventBus.on("templateCatalog:changed", changed);

    const groupsBefore = [...(engine.documentStore.getDocument().groups ?? [])];
    const saved = await saveSelectionAsTemplate(engine, selection);

    expect(saved).not.toBeNull();
    expect(saved!.name).toBe("Template 1");
    expect(await catalog.list()).toHaveLength(1);
    expect(engine.documentStore.getDocument().groups ?? []).toEqual(groupsBefore);
    expect(engine.getSelection()).toEqual(selection);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("always mints a new template with selection-scoped snapshot and unique local ids", async () => {
    const catalog = new InMemoryTemplateCatalogStore();
    const engine = makeEngine(catalog);
    for (const [id, x] of [
      ["n1", 0],
      ["n2", 60],
      ["n3", 120],
    ] as const) {
      engine.documentStore.addNode(
        createNodeRecord({
          id: asNodeId(id),
          type: PLATFORM_TEST_RECT_TYPE_ID,
          bounds: { x, y: 0, width: 40, height: 40 },
        }),
      );
    }

    const first = await saveSelectionAsTemplate(engine, {
      nodeIds: [asNodeId("n1"), asNodeId("n2"), asNodeId("n3")],
      connectorIds: [],
      groupIds: [],
    });
    const second = await saveSelectionAsTemplate(engine, {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [],
      groupIds: [],
    });

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(second!.id).not.toBe(first!.id);
    expect(first!.snapshot.nodes).toHaveLength(3);
    expect(second!.snapshot.nodes).toHaveLength(2);
    expect(second!.snapshot.nodes.map((entry) => String(entry.node.id))).toEqual([
      `${String(second!.id)}_1`,
      `${String(second!.id)}_2`,
    ]);
    expect(await catalog.list()).toHaveLength(2);
  });

  it("deletes a template from the catalog and notifies listeners", async () => {
    const catalog = new InMemoryTemplateCatalogStore();
    const engine = makeEngine(catalog);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    const saved = await saveSelectionAsTemplate(engine, {
      nodeIds: [asNodeId("n1")],
      connectorIds: [],
      groupIds: [],
    });
    expect(saved).not.toBeNull();

    const changed = vi.fn();
    engine.eventBus.on("templateCatalog:changed", changed);
    expect(await deleteTemplateFromCatalog(engine, saved!.id)).toBe(true);
    expect(await catalog.list()).toHaveLength(0);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await deleteTemplateFromCatalog(engine, saved!.id)).toBe(false);
  });
});
