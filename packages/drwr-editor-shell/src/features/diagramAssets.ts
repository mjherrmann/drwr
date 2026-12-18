/**
 * Diagram image assets — local editor wiring to {@link PersistencePort}.
 * Remote/collab rules come from {@link getDiagramImageAssetsPolicy} (product-injected).
 */

import {
  type DiagramDocument,
  type DiagramEngine,
  type IDiagramEngine,
  persistenceAssetIdFromSrc,
} from "@drwr/core";
import {
  IMAGE_TYPE_ID,
  getImagePayload,
  isAssetReference,
  payloadFromNodeData,
  setAssetSrcResolver,
  setOnAssetSrcResolved,
  type ImageNodePayload,
} from "@drwr/plugin-shapes-content";

import { decodeImageNaturalSize, fileToDataUrl } from "../components/dropUtils";
import { getDiagramImageAssetsPolicy } from "./diagramImageAssetsPolicy";

function dataUrlToBytes(dataUrl: string): { bytes: ArrayBuffer; mime: string } {
  const comma = dataUrl.indexOf(",");
  if (comma < 0 || !dataUrl.startsWith("data:")) {
    throw new Error("Invalid data URL for asset upload");
  }
  const header = dataUrl.slice(5, comma);
  const mime = header.split(";")[0]?.trim() || "application/octet-stream";
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes: bytes.buffer, mime };
}

async function buildThinOrLocalPayload(
  engine: IDiagramEngine,
  dataUrl: string,
  naturalSize: { readonly width: number; readonly height: number },
): Promise<ImageNodePayload> {
  const policy = getDiagramImageAssetsPolicy();
  const uploadCtx = policy.resolveUploadContext(engine);
  const mustBeThin = policy.requiresThinAssets(engine);
  if (uploadCtx === null) {
    if (mustBeThin) {
      throw policy.thinAssetRequiredError(engine);
    }
    return {
      src: dataUrl,
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
    };
  }

  if (!engine.persistence.isRemoteSyncLive()) {
    if (mustBeThin) {
      throw new Error("Image upload is unavailable. Try again in a moment.");
    }
    return {
      src: dataUrl,
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
    };
  }

  const { bytes, mime } = dataUrlToBytes(dataUrl);
  const uploaded = await engine.persistence.uploadImageAsset(
    {
      bytes,
      mime,
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
    },
    uploadCtx,
  );
  return {
    src: uploaded.src,
    contentHash: uploaded.contentHash,
    mime: uploaded.mime,
    naturalWidth: uploaded.naturalWidth,
    naturalHeight: uploaded.naturalHeight,
  };
}

/** Build ImageNodePayload via persistence when policy supplies upload context, else Data_URL. */
export async function buildImagePayloadFromFile(
  engine: IDiagramEngine,
  file: File,
): Promise<ImageNodePayload> {
  const dataUrl = await fileToDataUrl(file);
  const naturalSize = await decodeImageNaturalSize(dataUrl);
  return buildThinOrLocalPayload(engine, dataUrl, naturalSize);
}

/** Same as file path but from an existing data URL (paste). */
export async function buildImagePayloadFromDataUrl(
  engine: IDiagramEngine,
  dataUrl: string,
): Promise<ImageNodePayload> {
  const naturalSize = await decodeImageNaturalSize(dataUrl);
  return buildThinOrLocalPayload(engine, dataUrl, naturalSize);
}

export function collectImageContentHashes(doc: DiagramDocument): string[] {
  const hashes: string[] = [];
  for (const node of doc.nodes) {
    if (node.type !== IMAGE_TYPE_ID) continue;
    const payload = payloadFromNodeData(node.data ?? {});
    if (payload.contentHash !== undefined && payload.contentHash.length > 0) {
      hashes.push(payload.contentHash);
    }
  }
  return hashes;
}

async function gcContentHashIfUnreferenced(
  engine: IDiagramEngine,
  contentHash: string | undefined,
): Promise<void> {
  if (contentHash === undefined || contentHash.length === 0) return;
  const activeHashes = new Set(
    collectImageContentHashes(engine.documentStore.getDocument()),
  );
  if (activeHashes.has(contentHash)) return;
  try {
    await engine.persistence.deleteCachedAsset(contentHash);
  } catch {
    // Best-effort local GC.
  }
}

/** Local cache GC and optional remote delete via persistence + policy upload context. */
export async function deletePreviousImageAsset(
  engine: IDiagramEngine,
  previous: ImageNodePayload,
): Promise<void> {
  const assetId = persistenceAssetIdFromSrc(previous.src);
  if (assetId === null || !isAssetReference(previous.src)) {
    await gcContentHashIfUnreferenced(engine, previous.contentHash);
    return;
  }
  const uploadCtx = getDiagramImageAssetsPolicy().resolveUploadContext(engine);
  if (uploadCtx?.mode === "owner" && engine.persistence.isRemoteSyncLive()) {
    await engine.persistence.deleteRemoteImageAsset(uploadCtx, assetId, {
      retryOnce: true,
    });
  }
  await gcContentHashIfUnreferenced(engine, previous.contentHash);
}

function emitViewportRefresh(engine: DiagramEngine): void {
  const vp = engine.documentStore.getDocument().viewport;
  engine.eventBus.emit("viewport:changed", {
    panX: vp.panX,
    panY: vp.panY,
    zoom: vp.zoom,
  });
}

/**
 * Wire Asset_Resolver into the image plugin + node:removed delete hooks.
 * Call once per engine lifetime (e.g. product onEngineReady).
 */
export function installDiagramAssetBridge(engine: DiagramEngine): () => void {
  const policy = getDiagramImageAssetsPolicy();

  setAssetSrcResolver(async ({ assetId, contentHash, mime }) => {
    if (contentHash === undefined || contentHash.length === 0) return null;
    const blob = await engine.persistence.getCachedAssetBlob(contentHash);
    if (blob !== null) {
      return URL.createObjectURL(blob);
    }
    if (!engine.persistence.isRemoteSyncLive()) return null;
    const ctx = policy.resolveDownloadContext(engine);
    if (ctx === null) return null;
    return engine.persistence.resolveImageAssetToObjectUrl(
      {
        assetId,
        contentHash,
        ...(mime !== undefined ? { mime } : {}),
      },
      ctx,
    );
  });

  setOnAssetSrcResolved(() => {
    emitViewportRefresh(engine);
  });

  const onRemoved = (payload: { readonly nodeId: import("@drwr/core").NodeId }): void => {
    const previous = getImagePayload(String(payload.nodeId));
    if (!isAssetReference(previous.src)) return;
    void deletePreviousImageAsset(engine, previous);
  };
  engine.eventBus.on("node:removed", onRemoved);

  return () => {
    engine.eventBus.off("node:removed", onRemoved);
    setAssetSrcResolver(null);
    setOnAssetSrcResolved(null);
  };
}

/** Test helper. */
export function resetDiagramAssetsForTests(): void {
  setAssetSrcResolver(null);
  setOnAssetSrcResolved(null);
}