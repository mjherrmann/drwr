/**
 * Asset_Cache repository unit tests (fake-indexeddb).
 */

import "fake-indexeddb/auto";

import { afterEach, describe, expect, it } from "vitest";

import { BrowserAssetCacheRepository } from "./AssetCacheRepository";
import { ASSETS_STORE_NAME, DB_VERSION, openDrwrDatabase } from "./drwrDatabase";

afterEach(() => {
  // Isolate DBs between tests via unique names.
});

describe("BrowserAssetCacheRepository", () => {
  it("puts, gets, and deletes by contentHash", async () => {
    const dbName = `asset-cache-${Math.random().toString(36).slice(2)}`;
    const repo = new BrowserAssetCacheRepository({ dbName });
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    await repo.putAsset({
      id: "abc123",
      blob,
      mime: "image/png",
      byteLength: 3,
      assetId: "asset-1",
      updatedAt: 1000,
    });

    const got = await repo.getAsset("abc123");
    expect(got).not.toBeNull();
    expect(got!.mime).toBe("image/png");
    expect(got!.byteLength).toBe(3);
    expect(got!.assetId).toBe("asset-1");
    expect(await got!.blob.arrayBuffer()).toEqual(await blob.arrayBuffer());

    await repo.deleteAsset("abc123");
    expect(await repo.getAsset("abc123")).toBeNull();
  });

  it("deleteAssets removes multiple hashes; upgrade creates assets store at v5", async () => {
    const dbName = `asset-cache-multi-${Math.random().toString(36).slice(2)}`;
    const db = await openDrwrDatabase({ dbName });
    expect(DB_VERSION).toBe(5);
    expect(db.objectStoreNames.contains(ASSETS_STORE_NAME)).toBe(true);
    db.close();

    const repo = new BrowserAssetCacheRepository({ dbName });
    await repo.putAsset({
      id: "h1",
      blob: new Blob(["a"]),
      mime: "image/jpeg",
      byteLength: 1,
      updatedAt: 1,
    });
    await repo.putAsset({
      id: "h2",
      blob: new Blob(["b"]),
      mime: "image/jpeg",
      byteLength: 1,
      updatedAt: 2,
    });
    await repo.deleteAssets(["h1", "h2"]);
    expect(await repo.getAsset("h1")).toBeNull();
    expect(await repo.getAsset("h2")).toBeNull();
  });
});
