/**
 * Public API for `@drwr/plugin-connectors`.
 *
 * Registers the `default` connector type (straight / bezier / orthogonal
 * routing), the connection tool, and connector path invalidation.
 *
 * Crossing treatments are document-wide only (v1). Non-goals: per-connector
 * override, auto-reroute, connector–node crossings, new z-order UI.
 */

export {
  DEFAULT_CONNECTOR_ROUTING,
  DEFAULT_CONNECTOR_STYLE,
  DARK_DEFAULT_CONNECTOR_STYLE,
  PORT_MAGNET_RADIUS,
  resolveDefaultConnectorStyle,
} from "./config";
export { CONNECTORS_PLUGIN_ID, connectorsPlugin } from "./plugin";
export { DEFAULT_CONNECTOR_TYPE_ID, defaultConnectorType } from "./connectorType";
export { LINE_PALETTE_TYPE_ID, LINE_TOOL_ID, createLineTool } from "./tools/LineTool";
export {
  buildPaletteStandaloneLine,
  diagonalLineEndpointsFromOrigin,
  standaloneLineMajorSpan,
} from "./tools/placeStandaloneLine";
export {
  CONNECTOR_SELECTION_TOOLS,
  registerConnectorSelectionTools,
} from "./selectionTools";

export {
  CROSSING_RADIUS_MIN,
  CROSSING_RADIUS_STROKE_FACTOR,
  jumpRadius,
  detectProperCrossings,
  decorateConnectorStroke,
  prepareConnectorCrossings,
  prepareConnectorDrawPass,
  applyDecoratedStrokeCanvas,
  decoratedStrokeToSvgPath,
} from "./crossings";
export type {
  CrossingEvent,
  DetectProperCrossingsOptions,
  CrossingOnPath,
  DecoratedStroke,
  StrokeOpcode,
  PreparedConnectorDraw,
} from "./crossings";

export { computeConnectorPath } from "./routing";
export {
  straightPath,
  bezierPath,
  orthogonalPath,
  buildCubicSegments,
  sampleBezierChain,
  expandOrthogonal,
  expandSegment,
  computeExitStubEnd,
  connectorKnots,
  resolveConnectorTangents,
  resolvePortOutwardTangents,
  polylineToSvgPath,
  cubicSegmentsToSvgPath,
} from "./routing";
export type {
  AxisAligned,
  ExitStub,
  ConnectorPathGeometry,
  CubicSegment,
  EndpointTangents,
} from "./routing";

export { connectorSvgRenderer } from "./renderers/svg";
export { connectorCanvas2dRenderer } from "./renderers/canvas2d";
export { connectorJsonAdapter } from "./renderers/json";
export {
  arrowSize,
  connectorArrowShapes,
  labelAtPathMidpoint,
  pathEndpointFrames,
} from "./renderers/decorations";
export type { EndpointFrame } from "./renderers/decorations";

export {
  DefaultConnectorPathInvalidator,
} from "./invalidator/ConnectorPathInvalidator";
export type { ConnectorPathInvalidator } from "./invalidator/ConnectorPathInvalidator";

export { CONNECTION_TOOL_ID, createConnectionTool } from "./tools/ConnectionTool";
export {
  ENDPOINT_RECONNECT_TOOL_ID,
  createEndpointReconnectTool,
} from "./tools/EndpointReconnectTool";
export {
  ENDPOINT_HANDLE_RADIUS,
  endpointHitScreenRadius,
  findSelectedConnectorEndpointHit,
} from "./tools/endpointGeometry";
export type { EndpointHit, EndpointRole } from "./tools/endpointGeometry";
export { findNearestPort } from "./tools/portHitTest";
export type { PortHit } from "./tools/portHitTest";

export { WAYPOINT_TOOL_ID, createWaypointTool } from "./tools/WaypointTool";
export {
  WAYPOINT_HANDLE_RADIUS,
  WAYPOINT_INSERT_TOLERANCE,
  findNearestWaypoint,
  nearestSegmentInsertion,
  projectPointOntoSegment,
  waypointHitScreenRadius,
} from "./tools/waypointGeometry";
export type { SegmentInsertion, WaypointHit } from "./tools/waypointGeometry";
