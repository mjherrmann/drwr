/**
 * Image asset persistence — shared types for {@link PersistencePort}.
 */

import type { AssetCacheRepository } from "./AssetCacheRepository";

export const PERSISTENCE_ASSET_SRC_SCHEME = "drwr-asset://";

export type PersistenceAssetUploadContext =
  | {
      readonly mode: "owner";
      readonly ownerUserId: string;
      readonly diagramId: string;
    }
  | {
      readonly mode: "session";
      readonly sessionId: string;
      readonly diagramId: string;
    };

export type PersistenceAssetDownloadContext = PersistenceAssetUploadContext;

export type PersistenceImageAssetUploadInput = {
  readonly bytes: ArrayBuffer;
  readonly mime: string;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
};

/** Thin image fields after upload (node payload fragment). */
export type PersistenceImageAssetUploadResult = {
  readonly src: string;
  readonly contentHash: string;
  readonly mime: string;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly assetId: string;
};

/** Remote presign + S3 implemented by collaboration; bound on the document persistence port. */
export interface RemoteImageAssetDelegate {
  uploadImageAsset(
    input: PersistenceImageAssetUploadInput,
    context: PersistenceAssetUploadContext,
  ): Promise<PersistenceImageAssetUploadResult>;
  resolveToObjectUrl(
    args: {
      readonly assetId: string;
      readonly contentHash: string;
      readonly mime?: string;
    },
    context: PersistenceAssetDownloadContext,
  ): Promise<string>;
  deleteRemoteAsset(
    context: Extract<PersistenceAssetUploadContext, { mode: "owner" }>,
    assetId: string,
    options?: { readonly retryOnce?: boolean },
  ): Promise<void>;
}

export interface RemoteImageAssetBindable {
  bindRemoteImageAssetDelegate(
    delegate: RemoteImageAssetDelegate | null,
    options?: { readonly onAssetResolved?: () => void },
  ): void;
  getAssetCache(): AssetCacheRepository | null;
}

export function supportsRemoteImageAssetBinding(
  port: unknown,
): port is RemoteImageAssetBindable {
  return (
    typeof port === "object" &&
    port !== null &&
    typeof (port as RemoteImageAssetBindable).bindRemoteImageAssetDelegate === "function" &&
    typeof (port as RemoteImageAssetBindable).getAssetCache === "function"
  );
}

export function isPersistenceAssetReference(src: string): boolean {
  return src.startsWith(PERSISTENCE_ASSET_SRC_SCHEME);
}

export function persistenceAssetIdFromSrc(src: string): string | null {
  if (!isPersistenceAssetReference(src)) return null;
  const id = src.slice(PERSISTENCE_ASSET_SRC_SCHEME.length).trim();
  return id.length > 0 ? id : null;
}