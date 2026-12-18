/**
 * `plugin-connectors` — registers the `default` connector type, the connection
 * tool, and wires connector path invalidation to node-transform events.
 */

import type { DiagramPlugin } from "@drwr/core";

import { defaultConnectorType } from "./connectorType";
import { prepareConnectorCrossings } from "./crossings/batchDraw";
import { DefaultConnectorPathInvalidator } from "./invalidator/ConnectorPathInvalidator";
import { createConnectOverlayRenderer } from "./overlay/connectOverlay";
import { createConnectorLabelOverlayRenderer } from "./overlay/connectorLabelOverlay";
import { createConnectorSelectionOverlayRenderer } from "./overlay/connectorSelectionOverlay";
import { registerConnectorSelectionTools } from "./selectionTools";
import { getConnectPreviewState } from "./tools/connectPreviewState";
import { createConnectionTool } from "./tools/ConnectionTool";
import { createConnectorLabelOffsetTool } from "./tools/ConnectorLabelOffsetTool";
import { createEndpointReconnectTool } from "./tools/EndpointReconnectTool";
import { createLineTool, LINE_PALETTE_TYPE_ID, LINE_TOOL_ID } from "./tools/LineTool";
import { createWaypointTool } from "./tools/WaypointTool";

export const CONNECTORS_PLUGIN_ID = "plugin-connectors";

export const connectorsPlugin: DiagramPlugin = {
  id: CONNECTORS_PLUGIN_ID,
  install(ctx): void {
    ctx.connectorRegistry.register(defaultConnectorType);
    ctx.connectorRegistry.setPrepareConnectorCrossings(prepareConnectorCrossings);
    ctx.toolRegistry.register(createConnectionTool());
    ctx.toolRegistry.register(createEndpointReconnectTool());
    ctx.toolRegistry.register(createWaypointTool());
    ctx.toolRegistry.register(createConnectorLabelOffsetTool());
    ctx.toolRegistry.register(createLineTool());
    ctx.registerPaletteItem({
      typeId: LINE_PALETTE_TYPE_ID,
      label: "Line",
      category: "basic",
      canvasToolId: LINE_TOOL_ID,
    });
    registerConnectorSelectionTools(ctx);

    // Bridge the plugin-owned connect preview into the core render pass so the
    // surface controller stays free of plugin imports.
    ctx.engine.setConnectPreviewReader(getConnectPreviewState);
    ctx.registerConnectOverlay(createConnectOverlayRenderer());
    ctx.registerSelectionOverlay(createConnectorLabelOverlayRenderer());
    ctx.registerSelectionOverlay(createConnectorSelectionOverlayRenderer());

    // Recompute attached connector paths whenever a node transform changes.
    const invalidator = new DefaultConnectorPathInvalidator(
      ctx.nodeRegistry,
      ctx.connectorRegistry,
    );
    const engine = ctx.engine;
    for (const eventType of ["node:moved", "node:rotated", "node:scaled"] as const) {
      engine.eventBus.on(eventType, (payload) => {
        invalidator.invalidateForNode(engine, payload.nodeId);
      });
    }
  },
};
