import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import { BASIC_SHAPES_PLUGIN_ID } from "@drwr/plugin-shapes-basic";

import {
  ALL_PRODUCT_PLUGIN_IDS,
  INDEXED_DB_PERSISTENCE_PLUGIN_ID,
  createDiagramEngine,
  createPersistedDiagramEngine,
  isPersistencePluginLive,
} from "./createDiagramEngine";

describe("createDiagramEngine", () => {
  it("starts with zero diagram plugins when the enabled set is empty", () => {
    const engine = createDiagramEngine({ enabledPluginIds: new Set() });
    expect(engine.pluginHost.hasPlugin(BASIC_SHAPES_PLUGIN_ID)).toBe(false);
    expect(engine.pluginHost.hasPlugin(INDEXED_DB_PERSISTENCE_PLUGIN_ID)).toBe(false);
    expect(engine.pluginHost.getPaletteItems()).toHaveLength(0);
  });

  it("registers only plugins present in the enabled set", () => {
    const engine = createDiagramEngine({
      enabledPluginIds: new Set([BASIC_SHAPES_PLUGIN_ID]),
    });
    expect(engine.pluginHost.hasPlugin(BASIC_SHAPES_PLUGIN_ID)).toBe(true);
    expect(engine.pluginHost.getPaletteItems().length).toBeGreaterThan(0);
  });

  it("createPersistedDiagramEngine registers the full product set", () => {
    const engine = createPersistedDiagramEngine(`test-db-${Date.now()}`);
    for (const id of ALL_PRODUCT_PLUGIN_IDS) {
      expect(engine.pluginHost.hasPlugin(id), id).toBe(true);
    }
  });

  it("attaches storage only through the persistence plugin", async () => {
    const bare = createDiagramEngine({ enabledPluginIds: new Set() });
    expect(isPersistencePluginLive(bare)).toBe(false);
    const list = await bare.listDocuments();
    expect(list).toHaveLength(1);
    await bare.saveDocument();
    await bare.createDocument({ name: "Nope" });
    expect(await bare.listDocuments()).toHaveLength(1);

    const persisted = createDiagramEngine({
      enabledPluginIds: new Set([INDEXED_DB_PERSISTENCE_PLUGIN_ID]),
      dbName: `persist-only-${Date.now()}`,
    });
    expect(isPersistencePluginLive(persisted)).toBe(true);
    await persisted.createDocument({ name: "Saved" });
    const persistedList = await persisted.listDocuments();
    expect(persistedList.some((entry) => entry.name === "Saved")).toBe(true);
  });

  it("can disable built-in canvas tools", () => {
    const engine = createDiagramEngine({
      enabledPluginIds: new Set(),
      registerBuiltinTools: false,
    });
    expect(engine.pluginHost.toolRegistry.has("select")).toBe(false);
  });
});