/**
 * JSON adapter for the `default` connector type.
 *
 * All persisted fields (source, target, routing, waypoints, style, label) live on
 * the common Connector_Record and are handled by the platform DocumentSerializer,
 * so the type-specific payload is empty for the MVP `default` type.
 */

import type { ConnectorJsonAdapter, ConnectorRecord } from "@drwr/core";

export const connectorJsonAdapter: ConnectorJsonAdapter = {
  serialize(): Record<string, unknown> {
    return {};
  },
  deserialize(): Partial<ConnectorRecord> {
    return {};
  },
};
