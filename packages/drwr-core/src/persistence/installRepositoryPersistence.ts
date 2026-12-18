import type { IDiagramEngine } from "../engine/types";
import type { PersistenceRepository } from "./IndexedDBRepository";
import {
  RepositoryPersistencePort,
  type RepositoryPersistencePortOptions,
} from "./repositoryPersistencePort";

/**
 * Attach a {@link PersistenceRepository} to an engine (tests, custom hosts).
 * Production apps should use a persistence plugin instead.
 */
export function installRepositoryPersistence(
  engine: IDiagramEngine,
  repository: PersistenceRepository,
  options: Omit<RepositoryPersistencePortOptions, "repository"> = {},
): void {
  if (engine.isPersistencePluginRegistered()) {
    throw new Error(
      "[drwr] installRepositoryPersistence: a PersistencePort is already registered on this engine",
    );
  }
  engine.setPersistence(new RepositoryPersistencePort(engine, { repository, ...options }));
}