/**
 * Default engine persistence: {@link RepositoryPersistencePort} over
 * {@link NoopPersistenceRepository}, exposed as a method bag for the delegating slot.
 */

import type { IDiagramEngine } from "../engine/types";
import type { PersistencePort } from "./PersistencePort";
import { NoopPersistenceRepository, isNoopPersistenceRepository } from "./noopPersistenceRepository";
import { createRepositoryPersistenceSurface, resolveRepositoryPersistencePort } from "./persistencePortSurface";

export type NoopPersistencePort = PersistencePort;

export function isNoopPersistencePort(port: PersistencePort | null | undefined): boolean {
  if (port === null || port === undefined) {
    return false;
  }
  const repositoryPort = resolveRepositoryPersistencePort(port);
  if (repositoryPort !== null) {
    return isNoopPersistenceRepository(repositoryPort.getRepository());
  }
  return false;
}

export function createNoopPersistencePort(engine: IDiagramEngine): PersistencePort {
  return createRepositoryPersistenceSurface(engine, {
    repository: new NoopPersistenceRepository(() => engine.documentStore.getDocument()),
    enableAutosave: false,
  });
}