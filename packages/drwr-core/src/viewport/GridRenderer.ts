/**
 * Grid_Renderer — draws minor/major grid lines through the active Render_Backend.
 */

import { computeEffectiveGridUnit } from "../geometry";
import type { RenderBackend } from "../render";
import type { GridSettings } from "../types";
import type { GridRenderContext } from "../render/types";
import { computeVisibleWorldBounds } from "./visibleBounds";
import type { ViewportTransform } from "../geometry";

export class GridRenderer {
  render(
    backend: RenderBackend,
    grid: GridSettings,
    width: number,
    height: number,
    transform: ViewportTransform,
  ): void {
    const visibleWorldBounds = computeVisibleWorldBounds(width, height, transform);
    const baseGridUnitPx = grid.gridUnitPx;
    const displayGridUnitPx = computeEffectiveGridUnit(baseGridUnitPx, transform.zoom);
    const ctx: GridRenderContext = { displayGridUnitPx, baseGridUnitPx, visibleWorldBounds };
    backend.renderGrid(ctx);
  }
}
