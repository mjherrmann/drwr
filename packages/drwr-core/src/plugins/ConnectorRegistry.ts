/**
 * Registry of connector type definitions.
 *
 * Rejects duplicate `typeId` and incomplete renderer triads at registration
 * (Requirements 3.6–3.8).
 */

import type {
  ConnectorRegistry,
  ConnectorTypeDefinition,
  PrepareConnectorCrossingsFn,
} from "./types";
import { assertConnectorTriad } from "./validation";

export class DefaultConnectorRegistry implements ConnectorRegistry {
  private readonly definitions = new Map<string, ConnectorTypeDefinition>();
  private prepareCrossings: PrepareConnectorCrossingsFn | undefined;

  register(def: ConnectorTypeDefinition): void {
    if (this.definitions.has(def.typeId)) {
      throw new Error(
        `connector type '${def.typeId}' registration failed: a connector type with this id is already registered`,
      );
    }
    assertConnectorTriad(def);
    this.definitions.set(def.typeId, def);
  }

  get(typeId: string): ConnectorTypeDefinition | undefined {
    return this.definitions.get(typeId);
  }

  has(typeId: string): boolean {
    return this.definitions.has(typeId);
  }

  setPrepareConnectorCrossings(fn: PrepareConnectorCrossingsFn | null): void {
    this.prepareCrossings = fn ?? undefined;
  }

  getPrepareConnectorCrossings(): PrepareConnectorCrossingsFn | undefined {
    return this.prepareCrossings;
  }
}
