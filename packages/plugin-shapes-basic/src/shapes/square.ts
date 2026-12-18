import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import { createRoundedAabbRenderers } from "./roundedAabbRenderers";

export const SQUARE_TYPE_ID = "square";

const DEFAULT_SIZE = 80;

const palette: PaletteItem = {
  typeId: SQUARE_TYPE_ID,
  label: "Square",
  category: "basic",
};

export function createSquareNodeType(): NodeTypeDefinition {
  return {
    typeId: SQUARE_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("square-placeholder" as NodeRecord["id"]),
        type: SQUARE_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_SIZE, height: DEFAULT_SIZE },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX),
    palette,
    renderers: createRoundedAabbRenderers(),
  };
}
