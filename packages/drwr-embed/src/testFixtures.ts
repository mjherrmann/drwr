/** Minimal valid SerializedDiagramDocument fixture for embed tests. */
export const MINIMAL_RECTANGLE_DOCUMENT = {
  id: "embed-fixture-1",
  name: "Embed fixture",
  version: 1,
  viewport: { panX: 0, panY: 0, zoom: 1 },
  grid: { gridUnitPx: 16, snapEnabled: true },
  nodes: [
    {
      id: "n1",
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 120, height: 80 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: {
        fill: "#e4e4e7",
        stroke: "#171717",
        strokeWidth: 1,
        strokeDasharray: "solid",
        fillOpacity: 1,
        strokeOpacity: 1,
      },
      label: { text: "Start" },
      payload: { width: 120, height: 80 },
    },
  ],
  connectors: [],
} as const;

export const MINIMAL_RECTANGLE_JSON = JSON.stringify(MINIMAL_RECTANGLE_DOCUMENT);
