import type { DiagramPlugin } from "../plugins/types";
import {
  RepositoryPersistencePort,
  type RepositoryPersistencePortOptions,
} from "./repositoryPersistencePort";

export interface CreateRepositoryPersistencePluginOptions
  extends RepositoryPersistencePortOptions {
  readonly pluginId: string;
}

export function createRepositoryPersistencePlugin(
  options: CreateRepositoryPersistencePluginOptions,
): DiagramPlugin {
  return {
    id: options.pluginId,
    install(ctx) {
      if (ctx.engine.isPersistencePluginRegistered()) {
        throw new Error(
          `[drwr] persistence plugin "${options.pluginId}" cannot install: another PersistencePort is already registered`,
        );
      }
      const port = new RepositoryPersistencePort(ctx.engine, options);
      ctx.engine.setPersistence(port);
    },
  };
}