/**
 * Node preview renderer — builds a standalone, non-interactive `SVGSVGElement`
 * thumbnail for a registered node type using the canonical local-space render
 * path (Node_Shape_Group + `renderers.svg.drawLocal`), the same path as
 * Svg_Surface. No React; the element is built imperatively from an owner
 * `Document` (jsdom in tests, browser `document` in the app).
 */

import { DefaultConnectorRegistry, type LocalRenderContext, type NodeRegistry } from "../plugins";
import { createEmptyDocument } from "../store";
import type { NodeRecord } from "../types";
import { NodeShapeGroup } from "./NodeShapeGroup";

const SVG_NS = "http://www.w3.org/2000/svg";

const DEFAULT_TILE_SIZE = 48;
const DEFAULT_PADDING = 4;

/**
 * Host CSS custom properties for palette thumbnail paints.
 * Resolved by the browser against the active color scheme so previews stay in
 * sync with chrome (unlike baking `matchMedia` hex values into SVG attributes).
 */
export const PALETTE_SHAPE_FILL_VAR = "--palette-shape-fill";
export const PALETTE_SHAPE_STROKE_VAR = "--palette-shape-stroke";

const PALETTE_PREVIEW_FILL = `var(${PALETTE_SHAPE_FILL_VAR}, #e4e4e7)`;
const PALETTE_PREVIEW_STROKE = `var(${PALETTE_SHAPE_STROKE_VAR}, #52525b)`;

export interface NodePreviewOptions {
  /** CSS pixel width/height of the preview tile (default 48). */
  readonly size?: number;
  /** World-unit padding added around the shape bounds in viewBox (default 4). */
  readonly padding?: number;
}

/**
 * Build a standalone preview `SVGSVGElement` for `typeId`.
 *
 * The preview node uses an identity pose (bounds at origin, `rotation = 0`,
 * `scaleX = scaleY = 1`); only the template default width/height affect the
 * thumbnail. `preserveAspectRatio="xMidYMid meet"` letterboxes non-square
 * bounds inside the square tile without distortion.
 *
 * @throws if `typeId` is not registered in `registry`.
 */
export function renderNodePreviewSvg(
  registry: NodeRegistry,
  ownerDocument: Document,
  typeId: string,
  options?: NodePreviewOptions,
): SVGSVGElement {
  const def = registry.get(typeId);
  if (def === undefined) {
    throw new Error(
      `renderNodePreviewSvg failed: node type '${typeId}' is not registered in the NodeRegistry`,
    );
  }

  const defaults = def.createDefault();
  const preview = def.palettePreview;
  const width = preview?.bounds?.width ?? defaults.bounds.width;
  const height = preview?.bounds?.height ?? defaults.bounds.height;

  const pad = options?.padding ?? DEFAULT_PADDING;
  const tile = options?.size ?? DEFAULT_TILE_SIZE;

  // Most shapes use chrome theme tokens so tiles track light/dark. Types that
  // opt out of document style defaults (e.g. post-it yellow, code-block) keep
  // their template fill/stroke so the palette matches the placed shape.
  // `palettePreview.style` can still nudge opacities for readable thumbnails.
  const useThemePaints = def.useDocumentStyleDefaults !== false;
  const baseStyle = useThemePaints
    ? {
        ...defaults.style,
        fill: PALETTE_PREVIEW_FILL,
        stroke: PALETTE_PREVIEW_STROKE,
      }
    : defaults.style;
  const previewNode: NodeRecord = {
    ...defaults,
    bounds: { x: 0, y: 0, width, height },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    style: preview?.style === undefined ? baseStyle : { ...baseStyle, ...preview.style },
    label: preview?.label === undefined ? defaults.label : { ...defaults.label, ...preview.label },
  };

  const svg = ownerDocument.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`);
  svg.setAttribute("width", String(tile));
  svg.setAttribute("height", String(tile));
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-preview-type-id", typeId);
  svg.style.pointerEvents = "none";

  // Build the Node_Shape_Group `<g>` chain in a detached container, then move
  // the outer group (with its nested inner group) into the root svg.
  const container = ownerDocument.createElementNS(SVG_NS, "g");
  const inner = NodeShapeGroup.createSvg(container, previewNode);
  while (container.firstChild !== null) {
    svg.appendChild(container.firstChild);
  }

  if (preview?.drawSvg !== undefined) {
    preview.drawSvg(inner, previewNode);
  } else {
    const localCtx: LocalRenderContext = {
      document: createEmptyDocument(),
      nodeRegistry: registry,
      connectorRegistry: new DefaultConnectorRegistry(),
    };
    def.renderers.svg.drawLocal(inner, previewNode, localCtx);
  }

  return svg;
}
