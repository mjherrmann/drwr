/**
 * Create an image node from a validated data URL or thin Asset_Reference payload.
 */

import {
  createAddNodeCommand,
  effectiveDiagramDefaults,
  nextDocumentZIndex,
  scaleBoundsToMajorGrid,
  snapNodeAabbTranslationDelta,
  type AddNodeCommand,
  type CreateNodeCommandOptions,
  type IDocumentStore,
  type NodeRegistry,
  type Point,
} from "@drwr/core";

import {
  IMAGE_DECODED_SIZE_LIMIT_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  type SupportedImageMime,
} from "../config";
import {
  IMAGE_TYPE_ID,
  isAssetReference,
  payloadToNodeData,
  setImagePayload,
  type ImageNodePayload,
} from "../shapes/image";

const DATA_URL_PREFIX =
  /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,/i;

const MIME_ALIASES: Record<string, SupportedImageMime> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/gif": "image/gif",
  "image/webp": "image/webp",
};

/** Approximate decoded byte length from a `data:...;base64,...` URL. */
export function estimateDataUrlDecodedBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  // Strip whitespace; padding `=` does not count toward payload length.
  const cleaned = base64.replace(/\s/g, "").replace(/=+$/, "");
  return Math.floor((cleaned.length * 3) / 4);
}

/** Validate a data URL and return its normalized MIME type. */
export function assertImageDataUrl(dataUrl: string): SupportedImageMime {
  const match = DATA_URL_PREFIX.exec(dataUrl);
  if (match === null) {
    throw new Error(
      "Invalid image data URL: expected data:image/(png|jpeg|jpg|gif|webp);base64,...",
    );
  }
  const raw = match[1]!.toLowerCase();
  const mime = MIME_ALIASES[raw];
  if (mime === undefined || !(SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    throw new Error(`Unsupported image MIME type: ${raw}`);
  }
  return mime;
}

function assertDataUrlWithinLimit(dataUrl: string): void {
  const decodedBytes = estimateDataUrlDecodedBytes(dataUrl);
  if (decodedBytes > IMAGE_DECODED_SIZE_LIMIT_BYTES) {
    throw new Error(
      `Image exceeds decoded size limit of ${IMAGE_DECODED_SIZE_LIMIT_BYTES} bytes ` +
        `(estimated ${decodedBytes} bytes)`,
    );
  }
}

/** Normalize string data-URL or thin ImageNodePayload into a validated payload. */
export function normalizeImagePayloadInput(
  dataUrlOrPayload: string | ImageNodePayload,
  naturalSize?: { readonly width: number; readonly height: number },
): ImageNodePayload {
  if (typeof dataUrlOrPayload === "string") {
    if (naturalSize === undefined) {
      throw new Error(
        "createCreateImageNodeCommand failed: naturalSize is required for data URL inserts",
      );
    }
    assertImageDataUrl(dataUrlOrPayload);
    assertDataUrlWithinLimit(dataUrlOrPayload);
    return {
      src: dataUrlOrPayload,
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
    };
  }

  const payload = dataUrlOrPayload;
  if (isAssetReference(payload.src)) {
    if (payload.contentHash === undefined || payload.contentHash.length === 0) {
      throw new Error(
        "createCreateImageNodeCommand failed: Asset_Reference requires contentHash",
      );
    }
    return payload;
  }

  assertImageDataUrl(payload.src);
  assertDataUrlWithinLimit(payload.src);
  return payload;
}

export function createCreateImageNodeCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  worldPosition: Point,
  dataUrlOrPayload: string | ImageNodePayload,
  naturalSize?: { readonly width: number; readonly height: number },
  options: CreateNodeCommandOptions = {},
): AddNodeCommand {
  const imageData = normalizeImagePayloadInput(dataUrlOrPayload, naturalSize);

  const def = nodeRegistry.get(IMAGE_TYPE_ID);
  if (def === undefined) {
    throw new Error(
      `createCreateImageNodeCommand failed: node type '${IMAGE_TYPE_ID}' is not registered`,
    );
  }

  const doc = store.getDocument();
  const gridUnit = options.gridUnitPx ?? doc.grid.gridUnitPx;
  const snapEnabled = options.snapEnabled ?? doc.grid.snapEnabled;

  const template = def.createDefault();
  const size = scaleBoundsToMajorGrid(
    {
      width: Math.max(1, imageData.naturalWidth),
      height: Math.max(1, imageData.naturalHeight),
    },
    gridUnit,
  );
  const zIndex = options.zIndex ?? nextDocumentZIndex(doc);

  const docDefaults = effectiveDiagramDefaults(doc);

  const node = {
    ...template,
    id: store.createNodeId(),
    bounds: {
      ...template.bounds,
      width: size.width,
      height: size.height,
      x: worldPosition.x,
      y: worldPosition.y,
    },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex,
    style: {
      ...template.style,
      fill: docDefaults.fill,
      stroke: docDefaults.stroke,
      strokeWidth: docDefaults.strokeWidth,
    },
    label: {
      ...template.label,
      fontSize: template.label.fontSize ?? docDefaults.labelFontSize,
      color: template.label.color ?? docDefaults.labelColor,
    },
  };

  if (snapEnabled) {
    const delta = snapNodeAabbTranslationDelta(node, gridUnit);
    node.bounds = { ...node.bounds, x: node.bounds.x + delta.dx, y: node.bounds.y + delta.dy };
  }

  const data = payloadToNodeData(imageData);
  setImagePayload(String(node.id), imageData);

  return createAddNodeCommand({ ...node, data: data as unknown as Record<string, unknown> });
}
