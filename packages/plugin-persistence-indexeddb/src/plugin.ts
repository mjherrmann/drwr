import {
  BrowserAssetCacheRepository,
  BrowserIndexedDBRepository,
  DocumentSerializer,
  createRepositoryPersistencePlugin,
  type DiagramPlugin,
} from "@drwr/core";

export const INDEXED_DB_PERSISTENCE_PLUGIN_ID = "persistence-indexeddb";

/** @deprecated Use {@link INDEXED_DB_PERSISTENCE_PLUGIN_ID}. */
export const PERSISTENCE_PLUGIN_ID = INDEXED_DB_PERSISTENCE_PLUGIN_ID;

export interface IndexedDbPersistencePluginOptions {
  readonly dbName?: string;
  readonly autosaveDelayMs?: number;
}

/**
 * Registers {@link PersistencePort} backed by {@link BrowserIndexedDBRepository}.
 */
export function indexedDbPersistencePlugin(
  options: IndexedDbPersistencePluginOptions = {},
): DiagramPlugin {
  return {
    id: INDEXED_DB_PERSISTENCE_PLUGIN_ID,
    install(ctx) {
      const serializer = new DocumentSerializer(
        ctx.nodeRegistry,
        ctx.connectorRegistry,
      );
      const repository = new BrowserIndexedDBRepository({
        serializer,
        ...(options.dbName !== undefined ? { dbName: options.dbName } : {}),
      });
      const dbOpts =
        options.dbName !== undefined ? { dbName: options.dbName } : {};
      const assetCache = new BrowserAssetCacheRepository(dbOpts);
      const inner = createRepositoryPersistencePlugin({
        pluginId: INDEXED_DB_PERSISTENCE_PLUGIN_ID,
        repository,
        assetCache,
        ...(options.autosaveDelayMs !== undefined
          ? { autosaveDelayMs: options.autosaveDelayMs }
          : {}),
      });
      inner.install!(ctx);
    },
  };
}

/** @deprecated Use {@link indexedDbPersistencePlugin}. */
export function persistencePlugin(
  options: IndexedDbPersistencePluginOptions & {
    readonly repository?: never;
  },
): DiagramPlugin {
  return indexedDbPersistencePlugin(options);
}