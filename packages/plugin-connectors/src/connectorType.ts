/**
 * The `default` connector type: routing dispatch plus the svg/canvas2d/json triad.
 */

import {
  asConnectorId,
  asNodeId,
  TOOL_CATEGORIES,
  type ConnectorRecord,
  type ConnectorTypeDefinition,
} from "@drwr/core";

import { DEFAULT_CONNECTOR_ROUTING, resolveDefaultConnectorStyle } from "./config";
import { connectorCanvas2dRenderer } from "./renderers/canvas2d";
import { connectorJsonAdapter } from "./renderers/json";
import { connectorSvgRenderer } from "./renderers/svg";
import { computeConnectorPath } from "./routing";

export const DEFAULT_CONNECTOR_TYPE_ID = "default";

export const defaultConnectorType: ConnectorTypeDefinition = {
  typeId: DEFAULT_CONNECTOR_TYPE_ID,
  supportedToolCategories: [
    TOOL_CATEGORIES.style,
    TOOL_CATEGORIES.connector,
    TOOL_CATEGORIES.label,
    TOOL_CATEGORIES.align,
    TOOL_CATEGORIES.group,
  ],
  computePath: computeConnectorPath,
  createDefault(partial?: Partial<ConnectorRecord>): ConnectorRecord {
    const base: ConnectorRecord = {
      id: partial?.id ?? asConnectorId("connector-placeholder"),
      type: DEFAULT_CONNECTOR_TYPE_ID,
      source: partial?.source ?? { kind: "port", nodeId: asNodeId("source") },
      target: partial?.target ?? { kind: "port", nodeId: asNodeId("target") },
      routing: partial?.routing ?? DEFAULT_CONNECTOR_ROUTING,
      waypoints: partial?.waypoints ?? [],
      zIndex: partial?.zIndex ?? 0,
      style: partial?.style ?? resolveDefaultConnectorStyle(),
    };
    return partial === undefined ? base : { ...base, ...partial };
  },
  renderers: {
    svg: connectorSvgRenderer,
    canvas2d: connectorCanvas2dRenderer,
    json: connectorJsonAdapter,
  },
};
