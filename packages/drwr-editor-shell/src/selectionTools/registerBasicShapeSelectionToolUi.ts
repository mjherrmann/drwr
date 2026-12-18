/**
 * Register basic-shape Selection_Tool PropertiesPanel bindings.
 */

import type { SelectionToolUiRegistry } from "@drwr/core";

import {
  LabelFontTool,
  LabelPaintTool,
  LabelTextTool,
  StyleFillTool,
  StyleStrokeTool,
} from "./basicShapePropertyTools";
import { DiagramDefaultsToolPanel } from "./DiagramDefaultsTool";

export function registerBasicShapeSelectionToolUi(
  uiRegistry: SelectionToolUiRegistry,
): void {
  uiRegistry.register({ toolId: "style-fill", PropertiesPanel: StyleFillTool });
  uiRegistry.register({ toolId: "style-stroke", PropertiesPanel: StyleStrokeTool });
  uiRegistry.register({ toolId: "label-text", PropertiesPanel: LabelTextTool });
  uiRegistry.register({ toolId: "label-font", PropertiesPanel: LabelFontTool });
  uiRegistry.register({ toolId: "label-paint", PropertiesPanel: LabelPaintTool });
  uiRegistry.register({
    toolId: "diagram-defaults",
    PropertiesPanel: DiagramDefaultsToolPanel,
  });
}
