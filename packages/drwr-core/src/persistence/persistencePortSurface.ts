import type { IDiagramEngine } from "../engine/types";
import type { PersistencePort } from "./PersistencePort";
import {
  RepositoryPersistencePort,
  type RepositoryPersistencePortOptions,
} from "./repositoryPersistencePort";

/** Plain method bag for {@link createDelegatingSlot} (class instances are not supported). */
export function bindPersistencePortMethods(port: PersistencePort): PersistencePort {
  return {
    save: () => port.save(),
    load: (id) => port.load(id),
    create: (options) => port.create(options),
    delete: (id) => port.delete(id),
    list: () => port.list(),
    import: (data, options) => port.import(data, options),
    flush: () => port.flush(),
    adoptSharedCopy: (remote, options) => port.adoptSharedCopy(remote, options),
    upsertStoredDocument: (doc) => port.upsertStoredDocument(doc),
    isDocumentEmpty: (id) => port.isDocumentEmpty(id),
    rename: (name) => port.rename(name),
    updateMeta: (id, patch) => port.updateMeta(id, patch),
    isRemoteSyncLive: () => port.isRemoteSyncLive(),
    bindRemoteImageAssetDelegate: (delegate, options) =>
      port.bindRemoteImageAssetDelegate(delegate, options),
    getAssetCache: () => port.getAssetCache(),
    uploadImageAsset: (input, context) => port.uploadImageAsset(input, context),
    resolveImageAssetToObjectUrl: (args, context) =>
      port.resolveImageAssetToObjectUrl(args, context),
    deleteRemoteImageAsset: (context, assetId, options) =>
      port.deleteRemoteImageAsset(context, assetId, options),
    deleteCachedAsset: (contentHash) => port.deleteCachedAsset(contentHash),
    getCachedAssetBlob: (contentHash) => port.getCachedAssetBlob(contentHash),
  };
}

export function createRepositoryPersistenceSurface(
  engine: IDiagramEngine,
  options: RepositoryPersistencePortOptions,
): PersistencePort {
  const inner = new RepositoryPersistencePort(engine, options);
  return bindPersistencePortMethods(inner);
}

export function resolveRepositoryPersistencePort(
  port: PersistencePort,
): RepositoryPersistencePort | null {
  return port instanceof RepositoryPersistencePort ? port : null;
}