/**
 * Render backend factory.
 */

import { Canvas2dSurface } from "./Canvas2dSurface";
import { SvgSurface } from "./SvgSurface";
import type { RenderBackend } from "./types";
import type { RenderBackendKind } from "../types";

export function createRenderBackend(kind: RenderBackendKind): RenderBackend {
  return kind === "svg" ? new SvgSurface() : new Canvas2dSurface();
}
