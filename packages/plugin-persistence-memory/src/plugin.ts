import { createRepositoryPersistencePlugin, type DiagramPlugin } from "@drwr/core";

import { InMemoryPersistenceRepository } from "./inMemoryPersistenceRepository";

export const MEMORY_PERSISTENCE_PLUGIN_ID = "persistence-memory";

export interface MemoryPersistencePluginOptions {
  readonly autosaveDelayMs?: number;
}

/**
 * Registers {@link PersistencePort} backed by {@link InMemoryPersistenceRepository}.
 * The active engine document is seeded into the repository on install.
 */
export function memoryPersistencePlugin(
  options: MemoryPersistencePluginOptions = {},
): DiagramPlugin {
  return {
    id: MEMORY_PERSISTENCE_PLUGIN_ID,
    install(ctx) {
      const repository = new InMemoryPersistenceRepository();
      repository.seed(ctx.engine.documentStore.getDocument());
      const inner = createRepositoryPersistencePlugin({
        pluginId: MEMORY_PERSISTENCE_PLUGIN_ID,
        repository,
        ...(options.autosaveDelayMs !== undefined
          ? { autosaveDelayMs: options.autosaveDelayMs }
          : {}),
      });
      inner.install!(ctx);
    },
  };
}