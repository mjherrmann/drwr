import type { ConnectorRouting } from "@drwr/core";

/** Diagram MVP tunables (single module per spec). */
export const DIAGRAM_MVP_CONFIG = {
  defaultConnectorRouting: "straight" as ConnectorRouting,
  rotationStepDeg: 15,
  portMagnetRadius: 12,
  renderParityTolerance: 0.5,
} as const;
