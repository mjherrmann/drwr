// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine, createEmptyDocument } from "@drwr/core";
import {
  IMAGE_TYPE_ID,
  contentShapesPlugin,
  createCreateImageNodeCommand,
  isAssetReference,
} from "@drwr/plugin-shapes-content";

import {
  buildImagePayloadFromDataUrl,
  collectImageContentHashes,
  resetDiagramAssetsForTests,
} from "./diagramAssets";
import {
  resetDiagramImageAssetsPolicyForTests,
  setDiagramImageAssetsPolicy,
  type DiagramImageAssetsPolicy,
} from "./diagramImageAssetsPolicy";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

beforeEach(() => {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 1;
    naturalHeight = 1;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("Image", FakeImage);
});

afterEach(() => {
  resetDiagramAssetsForTests();
  resetDiagramImageAssetsPolicyForTests();
  vi.unstubAllGlobals();
});

describe("diagramAssets — local Data_URL path", () => {
  it("keeps Data_URL when policy has no upload context", async () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const payload = await buildImagePayloadFromDataUrl(engine, TINY_PNG_DATA_URL);
    expect(payload.src.startsWith("data:image/png")).toBe(true);
    expect(isAssetReference(payload.src)).toBe(false);
  });

  it("throws when policy requires thin assets but upload context is missing", async () => {
    const policy: DiagramImageAssetsPolicy = {
      resolveUploadContext: () => null,
      resolveDownloadContext: () => null,
      requiresThinAssets: () => true,
      thinAssetRequiredError: () => new Error("thin required"),
      beforeLocalDiagramDelete: async () => ({ proceed: true }),
      allowsLocalDiagramDelete: (r) => r.proceed,
    };
    setDiagramImageAssetsPolicy(policy);

    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);

    await expect(
      buildImagePayloadFromDataUrl(engine, TINY_PNG_DATA_URL),
    ).rejects.toThrow(/thin required/);
  });
});

describe("collectImageContentHashes", () => {
  it("collects contentHash from thin image nodes", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(contentShapesPlugin);
    const thin = {
      src: "drwr-asset://a1",
      contentHash: "hash-1",
      mime: "image/png" as const,
      naturalWidth: 1,
      naturalHeight: 1,
    };
    const command = createCreateImageNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      { x: 0, y: 0 },
      thin,
      undefined,
      { snapEnabled: false },
    );
    engine.execute(command);
    expect(collectImageContentHashes(engine.documentStore.getDocument())).toEqual([
      "hash-1",
    ]);
    expect(engine.documentStore.getDocument().nodes[0]?.type).toBe(IMAGE_TYPE_ID);
  });

  it("returns empty for docs without image assets", () => {
    expect(collectImageContentHashes(createEmptyDocument())).toEqual([]);
  });
});