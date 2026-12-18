/**
 * Diagram_Engine module.
 *
 * The `DiagramEngine` orchestration surface: command routing, gesture API,
 * selection, and render-backend switching.
 */

export { DiagramEngine } from "./DiagramEngine";
export type { DiagramEngineOptions } from "./DiagramEngine";
export type {
  ConnectorAuthoringDefaults,
  IDiagramEngine,
  PlacementPreview,
  SelectionState,
} from "./types";
