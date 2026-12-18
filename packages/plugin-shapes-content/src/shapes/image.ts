import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  reassembleSrcChunks,
  TOOL_CATEGORIES,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import {
  applySvgShapeStyle,
  nodeRenderMetrics,
  strokeAndFillRect,
  SVG_NS,
} from "./renderUtils";

export const IMAGE_TYPE_ID = "image";

/** Thin remote asset URI scheme (`drwr-asset://{assetId}`). */
export const ASSET_SRC_SCHEME = "drwr-asset://";

export interface ImageNodePayload {
  readonly src: string;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly contentHash?: string;
  readonly mime?: string;
}

const EMPTY_PAYLOAD: ImageNodePayload = {
  src: "",
  naturalWidth: 0,
  naturalHeight: 0,
};

const DEFAULT_SIZE = 80;

/** Adapter-owned image payload keyed by node id (not on NodeRecord). */
const imagePayloadByNodeId = new Map<string, ImageNodePayload>();

/** HTMLImageElement cache keyed by data-URL / blob URL / resolved src for canvas drawing. */
const imageElementBySrc = new Map<string, HTMLImageElement>();

/** asset src → resolved blob:/data: URL for SVG/canvas href. */
const resolvedDisplaySrcByAssetSrc = new Map<string, string>();

/** In-flight asset resolve promises keyed by asset src. */
const pendingAssetResolve = new Map<string, Promise<void>>();

/**
 * App-injected bridge: resolve Asset_Reference → displayable URL (blob:).
 * Returns null when resolve is unavailable / fails (placeholder stays).
 */
export type AssetSrcResolveFn = (args: {
  readonly assetId: string;
  readonly contentHash?: string;
  readonly mime?: string;
}) => Promise<string | null>;

let assetSrcResolver: AssetSrcResolveFn | null = null;
let onAssetSrcResolved: (() => void) | null = null;

export function setAssetSrcResolver(fn: AssetSrcResolveFn | null): void {
  assetSrcResolver = fn;
}

/** Optional redraw hook after an asset URL becomes available. */
export function setOnAssetSrcResolved(fn: (() => void) | null): void {
  onAssetSrcResolved = fn;
}

export function isAssetReference(src: string): boolean {
  return src.startsWith(ASSET_SRC_SCHEME);
}

export function assetIdFromSrc(src: string): string | null {
  if (!isAssetReference(src)) return null;
  const id = src.slice(ASSET_SRC_SCHEME.length).trim();
  return id.length > 0 ? id : null;
}

export function getImagePayload(nodeId: string, node?: { data?: Record<string, unknown> }): ImageNodePayload {
  const cached = imagePayloadByNodeId.get(nodeId);
  if (cached !== undefined) return cached;
  // Hydrate from node.data (CRDT-synced payload) on cache miss (remote peer).
  if (node?.data !== undefined) {
    const hydrated = payloadFromNodeData(node.data);
    imagePayloadByNodeId.set(nodeId, hydrated);
    return hydrated;
  }
  return EMPTY_PAYLOAD;
}

/** Build payload from CRDT `node.data`, reassembling wire-chunked image src when present. */
export function payloadFromNodeData(d: Record<string, unknown>): ImageNodePayload {
  const reassembled = reassembleSrcChunks(d);
  const src =
    reassembled !== null
      ? reassembled
      : typeof d.src === "string"
        ? d.src
        : "";
  const naturalWidth = typeof d.naturalWidth === "number" ? d.naturalWidth : 0;
  const naturalHeight = typeof d.naturalHeight === "number" ? d.naturalHeight : 0;
  const contentHash = typeof d.contentHash === "string" ? d.contentHash : undefined;
  const mime = typeof d.mime === "string" ? d.mime : undefined;
  return {
    src,
    naturalWidth,
    naturalHeight,
    ...(contentHash !== undefined ? { contentHash } : {}),
    ...(mime !== undefined ? { mime } : {}),
  };
}

/** Serialize payload fields onto node.data (omit undefined optionals). */
export function payloadToNodeData(payload: ImageNodePayload): Record<string, unknown> {
  const data: Record<string, unknown> = {
    src: payload.src,
    naturalWidth: payload.naturalWidth,
    naturalHeight: payload.naturalHeight,
  };
  if (payload.contentHash !== undefined) data.contentHash = payload.contentHash;
  if (payload.mime !== undefined) data.mime = payload.mime;
  return data;
}

export function setImagePayload(nodeId: string, payload: ImageNodePayload): void {
  if (payload.src.length === 0 && payload.naturalWidth === 0 && payload.naturalHeight === 0) {
    imagePayloadByNodeId.delete(nodeId);
  } else {
    imagePayloadByNodeId.set(nodeId, payload);
  }
}

function ensureAssetResolve(payload: ImageNodePayload): void {
  if (!isAssetReference(payload.src)) return;
  if (resolvedDisplaySrcByAssetSrc.has(payload.src)) return;
  if (assetSrcResolver === null) return;
  if (pendingAssetResolve.has(payload.src)) return;

  const assetId = assetIdFromSrc(payload.src);
  if (assetId === null) return;

  const srcKey = payload.src;
  const promise = assetSrcResolver({
    assetId,
    ...(payload.contentHash !== undefined ? { contentHash: payload.contentHash } : {}),
    ...(payload.mime !== undefined ? { mime: payload.mime } : {}),
  })
    .then((url) => {
      if (url !== null && url.length > 0) {
        resolvedDisplaySrcByAssetSrc.set(srcKey, url);
        onAssetSrcResolved?.();
      }
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[drwr] asset resolve failed for ${srcKey}:`, message);
    })
    .finally(() => {
      pendingAssetResolve.delete(srcKey);
    });
  pendingAssetResolve.set(srcKey, promise);
}

/** Displayable src for renderers (data URL, or resolved blob URL for assets). */
export function resolveDisplaySrc(payload: ImageNodePayload): string | null {
  if (payload.src.length === 0) return null;
  if (!isAssetReference(payload.src)) return payload.src;
  ensureAssetResolve(payload);
  return resolvedDisplaySrcByAssetSrc.get(payload.src) ?? null;
}

function getOrCreateImageElement(src: string): HTMLImageElement | null {
  if (src.length === 0) return null;
  const cached = imageElementBySrc.get(src);
  if (cached !== undefined) return cached;
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = src;
  imageElementBySrc.set(src, img);
  return img;
}

const palette: PaletteItem = {
  typeId: IMAGE_TYPE_ID,
  label: "Image",
  category: "content",
};

function drawBorderedRect(
  group: SVGGElement,
  node: NodeRecord,
  strokeWidth: number,
): void {
  const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "0");
  rect.setAttribute("y", "0");
  rect.setAttribute("width", String(node.bounds.width));
  rect.setAttribute("height", String(node.bounds.height));
  applySvgShapeStyle(rect, node, strokeWidth);
  group.appendChild(rect);
}

const PLACEHOLDER_STROKE = "#94a3b8";

/** Classic “missing image” glyph: sun + mountains, scaled to node bounds. */
function drawSvgImagePlaceholder(
  group: SVGGElement,
  width: number,
  height: number,
): void {
  const doc = group.ownerDocument;
  const inset = Math.min(width, height) * 0.12;
  const x0 = inset;
  const y0 = inset;
  const x1 = width - inset;
  const y1 = height - inset;
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);

  const frame = doc.createElementNS(SVG_NS, "rect");
  frame.setAttribute("x", String(x0));
  frame.setAttribute("y", String(y0));
  frame.setAttribute("width", String(w));
  frame.setAttribute("height", String(h));
  frame.setAttribute("fill", "none");
  frame.setAttribute("stroke", PLACEHOLDER_STROKE);
  frame.setAttribute("stroke-width", "1.5");
  frame.setAttribute("vector-effect", "non-scaling-stroke");
  group.appendChild(frame);

  const sunR = Math.min(w, h) * 0.1;
  const sun = doc.createElementNS(SVG_NS, "circle");
  sun.setAttribute("cx", String(x0 + w * 0.72));
  sun.setAttribute("cy", String(y0 + h * 0.28));
  sun.setAttribute("r", String(sunR));
  sun.setAttribute("fill", "none");
  sun.setAttribute("stroke", PLACEHOLDER_STROKE);
  sun.setAttribute("stroke-width", "1.5");
  sun.setAttribute("vector-effect", "non-scaling-stroke");
  group.appendChild(sun);

  const mountains = doc.createElementNS(SVG_NS, "polyline");
  mountains.setAttribute(
    "points",
    [
      `${x0 + w * 0.08},${y0 + h * 0.82}`,
      `${x0 + w * 0.32},${y0 + h * 0.42}`,
      `${x0 + w * 0.48},${y0 + h * 0.62}`,
      `${x0 + w * 0.68},${y0 + h * 0.38}`,
      `${x0 + w * 0.92},${y0 + h * 0.82}`,
    ].join(" "),
  );
  mountains.setAttribute("fill", "none");
  mountains.setAttribute("stroke", PLACEHOLDER_STROKE);
  mountains.setAttribute("stroke-width", "1.5");
  mountains.setAttribute("stroke-linejoin", "round");
  mountains.setAttribute("stroke-linecap", "round");
  mountains.setAttribute("vector-effect", "non-scaling-stroke");
  group.appendChild(mountains);
}

function drawCanvasImagePlaceholder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const inset = Math.min(width, height) * 0.12;
  const x0 = inset;
  const y0 = inset;
  const w = Math.max(1, width - inset * 2);
  const h = Math.max(1, height - inset * 2);

  ctx.save();
  ctx.strokeStyle = PLACEHOLDER_STROKE;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeRect(x0, y0, w, h);

  const sunR = Math.min(w, h) * 0.1;
  ctx.beginPath();
  ctx.arc(x0 + w * 0.72, y0 + h * 0.28, sunR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x0 + w * 0.08, y0 + h * 0.82);
  ctx.lineTo(x0 + w * 0.32, y0 + h * 0.42);
  ctx.lineTo(x0 + w * 0.48, y0 + h * 0.62);
  ctx.lineTo(x0 + w * 0.68, y0 + h * 0.38);
  ctx.lineTo(x0 + w * 0.92, y0 + h * 0.82);
  ctx.stroke();
  ctx.restore();
}

export function createImageNodeType(): NodeTypeDefinition {
  return {
    typeId: IMAGE_TYPE_ID,
    // Image uses node.style for the border frame; label + align match Properties today.
    supportedToolCategories: [
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.align,
      TOOL_CATEGORIES.group,
    ],
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("image-placeholder" as NodeRecord["id"]),
        type: IMAGE_TYPE_ID,
        bounds: partial?.bounds ?? {
          x: 0,
          y: 0,
          width: DEFAULT_SIZE,
          height: DEFAULT_SIZE,
        },
        ...(partial?.style !== undefined ? { style: partial.style } : {}),
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth } = nodeRenderMetrics(node, localCtx.document);
          drawBorderedRect(group, node, strokeWidth);
          const payload = getImagePayload(String(node.id), node);
          const displaySrc = resolveDisplaySrc(payload);
          if (displaySrc === null) {
            drawSvgImagePlaceholder(group, node.bounds.width, node.bounds.height);
            return;
          }
          const image = group.ownerDocument.createElementNS(SVG_NS, "image");
          image.setAttribute("href", displaySrc);
          image.setAttribute("width", String(node.bounds.width));
          image.setAttribute("height", String(node.bounds.height));
          image.setAttribute("preserveAspectRatio", "none");
          group.appendChild(image);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth } = nodeRenderMetrics(node, localCtx.document);
          strokeAndFillRect(ctx, node, strokeWidth, 0, 0, node.bounds.width, node.bounds.height);
          const payload = getImagePayload(String(node.id), node);
          const displaySrc = resolveDisplaySrc(payload);
          if (displaySrc === null) {
            drawCanvasImagePlaceholder(ctx, node.bounds.width, node.bounds.height);
            return;
          }
          const img = getOrCreateImageElement(displaySrc);
          if (img !== null && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, 0, 0, node.bounds.width, node.bounds.height);
          }
        },
      },
      json: {
        serialize(node): Record<string, unknown> {
          const payload = getImagePayload(String(node.id), node);
          return payloadToNodeData(payload);
        },
        deserialize(data, context): Partial<NodeRecord> {
          const payload = payloadFromNodeData(data);
          if (context?.nodeId !== undefined) {
            setImagePayload(context.nodeId, payload);
          }
          return {
            data: payloadToNodeData(payload),
          };
        },
      },
    },
  };
}
