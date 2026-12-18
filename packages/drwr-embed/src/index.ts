/**
 * @drwr/embed — JSON / SerializedDiagramDocument → SVG for docs and markdown.
 */

export type { SerializedDiagramDocument } from "@drwr/core";

export { createEmbedEngine, DEFAULT_EMBED_PLUGINS } from "./createEmbedEngine";
export { ensureDom } from "./ensureDom";
export {
  escapeHtml,
  wrapDrwrErrorHtml,
  wrapDrwrSvgHtml,
} from "./html";
export {
  isDrwrFenceLang,
  renderDrwrToSvg,
  tryRenderDrwrToSvg,
  type RenderDrwrOptions,
  type TryRenderDrwrResult,
} from "./renderDrwrToSvg";