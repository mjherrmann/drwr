/**
 * @deprecated Prefer `@drwr/plugin-persistence-indexeddb` or `@drwr/plugin-persistence-memory`.
 * Legacy factory: IndexedDB repository supplied by the caller.
 */

import type { DiagramPlugin } from "../plugins/types";
import type { PersistenceRepository } from "./IndexedDBRepository";
import { createRepositoryPersistencePlugin } from "./createRepositoryPersistencePlugin";

/** @deprecated Use {@link INDEXED_DB_PERSISTENCE_PLUGIN_ID} from `@drwr/plugin-persistence-indexeddb`. */
export const PERSISTENCE_PLUGIN_ID = "persistence-indexeddb";

export interface PersistencePluginOptions {
  readonly repository: PersistenceRepository;
  readonly autosaveDelayMs?: number;
}

/** @deprecated Use `indexedDbPersistencePlugin` from `@drwr/plugin-persistence-indexeddb`. */
export function persistencePlugin(options: PersistencePluginOptions): DiagramPlugin {
  return createRepositoryPersistencePlugin({
    pluginId: PERSISTENCE_PLUGIN_ID,
    repository: options.repository,
    ...(options.autosaveDelayMs !== undefined
      ? { autosaveDelayMs: options.autosaveDelayMs }
      : {}),
  });
}