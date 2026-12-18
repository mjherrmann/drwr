import type { AssetCacheRepository } from "./AssetCacheRepository";
import type {
  PersistenceAssetDownloadContext,
  PersistenceAssetUploadContext,
  PersistenceImageAssetUploadInput,
  PersistenceImageAssetUploadResult,
  RemoteImageAssetBindable,
} from "./assetPersistenceTypes";

export function createNoopAssetPersistenceMethods(): {
  isRemoteSyncLive(): boolean;
  uploadImageAsset(
    _input: PersistenceImageAssetUploadInput,
    _context: PersistenceAssetUploadContext,
  ): Promise<PersistenceImageAssetUploadResult>;
  resolveImageAssetToObjectUrl(
    _args: {
      readonly assetId: string;
      readonly contentHash: string;
      readonly mime?: string;
    },
    _context: PersistenceAssetDownloadContext,
  ): Promise<string>;
  deleteRemoteImageAsset(
    _context: Extract<PersistenceAssetUploadContext, { mode: "owner" }>,
    _assetId: string,
    _options?: { readonly retryOnce?: boolean },
  ): Promise<void>;
  deleteCachedAsset(_contentHash: string): Promise<void>;
  getCachedAssetBlob(_contentHash: string): Promise<Blob | null>;
  bindRemoteImageAssetDelegate: RemoteImageAssetBindable["bindRemoteImageAssetDelegate"];
  getAssetCache(): AssetCacheRepository | null;
} {
  return {
    isRemoteSyncLive: () => false,
    uploadImageAsset: async () => {
      throw new Error("Image upload is unavailable without a persistence plugin.");
    },
    resolveImageAssetToObjectUrl: async () => {
      throw new Error("Asset resolve is unavailable without a persistence plugin.");
    },
    deleteRemoteImageAsset: async () => undefined,
    deleteCachedAsset: async () => undefined,
    getCachedAssetBlob: async () => null,
    bindRemoteImageAssetDelegate: () => undefined,
    getAssetCache: () => null,
  };
}