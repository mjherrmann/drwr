/**
 * LocalTemplateCatalogStore, nextTemplateName, and TemplateSyncPort contracts.
 */

import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  TEMPLATE_PALETTE_GROUPS_STORE_NAME,
  TEMPLATES_STORE_NAME,
  openDrwrDatabase,
} from "../drwrDatabase";
import {
  LocalTemplateCatalogStore,
  TEMPLATE_DEFINITION_VERSION,
  asCustomPaletteGroupId,
  asTemplateId,
  nextTemplateName,
  type CustomPaletteGroup,
  type TemplateDefinition,
  type TemplateSyncPort,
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

function makeGroup(id: string, name: string): CustomPaletteGroup {
  const now = "2026-07-18T00:00:00.000Z";
  return {
    id: asCustomPaletteGroupId(id),
    name,
    createdAt: now,
    updatedAt: now,
  };
}

describe("nextTemplateName", () => {
  it("starts at Template 1 and increments the max matching name", () => {
    expect(nextTemplateName([])).toBe("Template 1");
    expect(nextTemplateName([makeDefinition("a", "Template 1")])).toBe("Template 2");
    expect(
      nextTemplateName([
        makeDefinition("a", "Template 3"),
        makeDefinition("b", "Custom"),
        makeDefinition("c", "Template 1"),
      ]),
    ).toBe("Template 4");
  });
});

describe("LocalTemplateCatalogStore", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("implements TemplateSyncPort structurally", () => {
    const store: TemplateSyncPort = new LocalTemplateCatalogStore({
      dbName: `tmpl-struct-${Math.random().toString(36).slice(2, 10)}`,
    });
    expect(typeof store.list).toBe("function");
    expect(typeof store.get).toBe("function");
    expect(typeof store.upsert).toBe("function");
    expect(typeof store.delete).toBe("function");
    expect(typeof store.listGroups).toBe("function");
    expect(typeof store.getGroup).toBe("function");
    expect(typeof store.upsertGroup).toBe("function");
    expect(typeof store.deleteGroup).toBe("function");
  });

  it("lists empty catalog without throwing", async () => {
    const dbName = `tmpl-empty-${Math.random().toString(36).slice(2, 10)}`;
    const store = new LocalTemplateCatalogStore({ dbName });
    await expect(store.list()).resolves.toEqual([]);
    await expect(store.listGroups()).resolves.toEqual([]);
  });

  it("upserts, lists, gets, and deletes; survives simulated reload", async () => {
    const dbName = `tmpl-crud-${Math.random().toString(36).slice(2, 10)}`;
    const store = new LocalTemplateCatalogStore({ dbName });
    const def = makeDefinition("tmpl_1", "Template 1");
    await store.upsert(def);

    expect(await store.list()).toEqual([def]);
    expect(await store.get(asTemplateId("tmpl_1"))).toEqual(def);

    const reloaded = new LocalTemplateCatalogStore({ dbName });
    expect(await reloaded.get(asTemplateId("tmpl_1"))).toEqual(def);

    await store.delete(asTemplateId("tmpl_1"));
    expect(await store.list()).toEqual([]);
    expect(await store.get(asTemplateId("tmpl_1"))).toBeUndefined();
  });

  it("upserts custom groups and survives reload", async () => {
    const dbName = `tmpl-groups-${Math.random().toString(36).slice(2, 10)}`;
    const store = new LocalTemplateCatalogStore({ dbName });
    const group = makeGroup("tpg_1", "Network icons");
    await store.upsertGroup(group);
    expect(await store.listGroups()).toEqual([group]);
    expect(await store.getGroup(asCustomPaletteGroupId("tpg_1"))).toEqual(group);

    const reloaded = new LocalTemplateCatalogStore({ dbName });
    expect(await reloaded.listGroups()).toEqual([group]);

    await store.deleteGroup(asCustomPaletteGroupId("tpg_1"));
    expect(await store.listGroups()).toEqual([]);
  });

  it("normalizes legacy templates missing customGroupId to null", async () => {
    const dbName = `tmpl-legacy-${Math.random().toString(36).slice(2, 10)}`;
    const store = new LocalTemplateCatalogStore({ dbName });
    const db = await openDrwrDatabase({ dbName });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TEMPLATES_STORE_NAME, "readwrite");
      tx.objectStore(TEMPLATES_STORE_NAME).put({
        version: TEMPLATE_DEFINITION_VERSION,
        id: "tmpl_legacy",
        name: "Legacy",
        createdAt: "2026-07-18T00:00:00.000Z",
        updatedAt: "2026-07-18T00:00:00.000Z",
        snapshot: { nodes: [], connectors: [], groups: [], topLayerRefs: [] },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("put failed"));
    });
    db.close();

    const got = await store.get(asTemplateId("tmpl_legacy"));
    expect(got?.customGroupId).toBeNull();
    expect(await store.list()).toEqual([
      expect.objectContaining({ id: "tmpl_legacy", customGroupId: null }),
    ]);
  });

  it("does not call network APIs during catalog operations", async () => {
    const dbName = `tmpl-net-${Math.random().toString(36).slice(2, 10)}`;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
    const wsSpy = vi.fn();
    const OriginalWebSocket = globalThis.WebSocket;
    // @ts-expect-error — stub constructor for spy
    globalThis.WebSocket = wsSpy;

    try {
      const store = new LocalTemplateCatalogStore({ dbName });
      await store.upsert(makeDefinition("tmpl_1", "Template 1"));
      await store.upsertGroup(makeGroup("tpg_1", "G"));
      await store.list();
      await store.listGroups();
      await store.get(asTemplateId("tmpl_1"));
      await store.getGroup(asCustomPaletteGroupId("tpg_1"));
      await store.delete(asTemplateId("tmpl_1"));
      await store.deleteGroup(asCustomPaletteGroupId("tpg_1"));
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(wsSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.WebSocket = OriginalWebSocket;
    }
  });

  it("creates the templates and templatePaletteGroups object stores on open", async () => {
    const dbName = `tmpl-store-${Math.random().toString(36).slice(2, 10)}`;
    const db = await openDrwrDatabase({ dbName });
    expect(db.objectStoreNames.contains(TEMPLATES_STORE_NAME)).toBe(true);
    expect(db.objectStoreNames.contains(TEMPLATE_PALETTE_GROUPS_STORE_NAME)).toBe(
      true,
    );
    db.close();
  });

  it("filters corrupt catalog records missing snapshot arrays", async () => {
    const dbName = `tmpl-corrupt-${Math.random().toString(36).slice(2, 10)}`;
    const store = new LocalTemplateCatalogStore({ dbName });
    const good = makeDefinition("tmpl_good", "Template 1");
    await store.upsert(good);

    const db = await openDrwrDatabase({ dbName });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TEMPLATES_STORE_NAME, "readwrite");
      tx.objectStore(TEMPLATES_STORE_NAME).put({
        version: TEMPLATE_DEFINITION_VERSION,
        id: "tmpl_bad",
        name: "Template 2",
        createdAt: "2026-07-18T00:00:00.000Z",
        updatedAt: "2026-07-18T00:00:00.000Z",
        snapshot: { nodes: "not-an-array" },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("put failed"));
    });
    db.close();

    expect(await store.list()).toEqual([good]);
    expect(await store.get(asTemplateId("tmpl_bad"))).toBeUndefined();
  });
});
