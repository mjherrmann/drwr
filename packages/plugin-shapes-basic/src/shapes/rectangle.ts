import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import { createRoundedAabbRenderers } from "./roundedAabbRenderers";

export const RECTANGLE_TYPE_ID = "rectangle";

export {
  applyCornerRadiusPayload as applyRectanglePayload,
  getCornerRadius as getRectangleCornerRadius,
} from "./cornerRadius";

const DEFAULT_WIDTH = 120;
const DEFAULT_HEIGHT = 80;

const palette: PaletteItem = {
  typeId: RECTANGLE_TYPE_ID,
  label: "Rectangle",
  category: "basic",
};

export function createRectangleNodeType(): NodeTypeDefinition {
  return {
    typeId: RECTANGLE_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("rectangle-placeholder" as NodeRecord["id"]),
        type: RECTANGLE_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX),
    palette,
    renderers: createRoundedAabbRenderers(),
  };
}
