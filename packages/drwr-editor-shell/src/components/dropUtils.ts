import {
  SNAP_THRESHOLD_SCREEN_PX,
  computeNodeAlignmentSnap,
  computeTransformOverlayRect,
  createAddConnectorCommand,
  createAddNodeCommand,
  createCreateNodeCommand,
  createPlaceTemplateCommand,
  peerOnlyGuides,
  scaleBoundsToMajorGrid,
  screenToWorld,
  selectionUnionAabb,
  worldToScreen,
  asNodeId,
  type AddNodeCommand,
  type IDiagramEngine,
  type NodeRecord,
  type PlacementPreview,
  type Point,
  type Rect,
} from "@drwr/core";
import {
  LINE_PALETTE_TYPE_ID,
  buildPaletteStandaloneLine,
  standaloneLineMajorSpan,
} from "@drwr/plugin-connectors";
import { parseTemplateTypeId } from "@drwr/plugin-selection-groups";
import {
  CODE_BLOCK_TYPE_ID,
  CODE_BLOCK_LANGUAGES,
  createCreateCodeBlockCommand,
  createCreateImageNodeCommand,
  IMAGE_TYPE_ID,
  setImagePayload,
  SUPPORTED_IMAGE_MIME_TYPES,
  type CodeBlockLanguage,
} from "@drwr/plugin-shapes-content";

import { trackShapeAdded } from "../analytics";
import { inferCodeLanguage } from "./diagramPasteHandler";
import { getTemplatePreviewSnapshot } from "./templatePreviewCache";

export const DRWR_NODE_TYPE_MIME = "application/x-drwr-node-type";

/** Maximum UTF-8 byte length for an insertable text file drop (1 MiB). */
export const TEXT_FILE_SIZE_LIMIT_BYTES = 1_048_576;

export const UNSUPPORTED_FILE_DROP_MESSAGE =
  "Only images and text files can be dropped.";

export const TEXT_FILE_TOO_LARGE_MESSAGE =
  "Text file exceeds the 1 MiB limit.";

const CODE_BLOCK_LANGUAGE_SET = new Set<string>(CODE_BLOCK_LANGUAGES);

/** Filename extension → CODE_BLOCK_LANGUAGES member. */
const EXTENSION_LANGUAGE_MAP: Readonly<Record<string, CodeBlockLanguage>> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".py": "python",
  ".json": "json",
  ".html": "html",
  ".htm": "html",
  ".css": "css",
  ".sql": "sql",
  ".sh": "bash",
  ".bash": "bash",
};

export type DroppableFile =
  | { readonly kind: "image"; readonly file: File }
  | { readonly kind: "text"; readonly file: File };

export type TextFileClassifyResult =
  | { readonly ok: true; readonly text: string }
  | {
      readonly ok: false;
      readonly reason: "binary" | "too_large" | "read_error";
    };

/** Stable id for the image-file placement ghost (not added to the document). */
const PLACEMENT_IMAGE_PREVIEW_ID = asNodeId("__drwr-placement-image-preview__");

const SUPPORTED_IMAGE_SET = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);

/** Palette drag type id — `dataTransfer.getData` is empty during `dragover`. */
let paletteDragTypeId: string | null = null;

/** Called when a shape toolbar drag starts or ends. */
export function setPaletteDragTypeId(typeId: string | null): void {
  paletteDragTypeId = typeId;
}

/** Transparent 1×1 GIF used as a custom drag image (must live in the document for WebKit). */
const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

let transparentDragImage: HTMLImageElement | null = null;

function getTransparentDragImage(): HTMLImageElement {
  if (transparentDragImage === null) {
    const img = document.createElement("img");
    img.src = TRANSPARENT_PIXEL;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.style.cssText = "position:fixed;top:-1000px;left:-1000px;width:1px;height:1px;pointer-events:none;";
    document.body.appendChild(img);
    transparentDragImage = img;
  }
  return transparentDragImage;
}

/** Hide the native HTML5 drag ghost (palette tile clone). */
export function suppressNativeDragImage(dataTransfer: DataTransfer): void {
  if (typeof dataTransfer.setDragImage !== "function") return;
  try {
    dataTransfer.setDragImage(getTransparentDragImage(), 0, 0);
  } catch {
    // Some environments reject custom drag images; keep the default ghost.
  }
}

/** Clear the side-channel image payload used by the file-drop placement ghost. */
export function clearPlacementImagePreviewPayload(): void {
  setImagePayload(String(PLACEMENT_IMAGE_PREVIEW_ID), {
    src: "",
    naturalWidth: 0,
    naturalHeight: 0,
  });
}

/**
 * Clear the in-memory palette drag type after drop handlers have run.
 * `dragend` can fire before `drop` in some browsers; deferring avoids an empty type id.
 */
export function clearPaletteDragTypeIdDeferred(): void {
  window.setTimeout(() => {
    setPaletteDragTypeId(null);
  }, 0);
}

function resolveDragTypeId(dataTransfer: DataTransfer): string {
  const fromCustom = dataTransfer.getData(DRWR_NODE_TYPE_MIME);
  if (fromCustom !== "") return fromCustom;
  if (paletteDragTypeId !== null && paletteDragTypeId !== "") return paletteDragTypeId;
  // Safari / WebKit may only expose text/plain on drop for custom payloads.
  const fromPlain = dataTransfer.getData("text/plain");
  if (fromPlain !== "") return fromPlain;
  return "";
}

/** Resolve the dragged node type id during drag-over or drop. */
export function getDragTypeId(dataTransfer: DataTransfer): string {
  return resolveDragTypeId(dataTransfer);
}

export function dataTransferHasType(dataTransfer: DataTransfer, mime: string): boolean {
  return Array.from(dataTransfer.types).includes(mime);
}

/** True when `dataTransfer` exposes Files (filesystem drag). */
export function dataTransferHasFiles(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes("Files");
}

export function isSupportedImageFile(file: File): boolean {
  return SUPPORTED_IMAGE_SET.has(file.type);
}

/** First supported image file from a FileList / File array, or null. */
export function firstSupportedImageFile(
  files: FileList | readonly File[] | null | undefined,
): File | null {
  if (files === null || files === undefined) return null;
  for (const file of Array.from(files)) {
    if (isSupportedImageFile(file)) return file;
  }
  return null;
}

/** True when bytes look like UTF-8 text (no NUL; fatal UTF-8 decode succeeds). */
export function isUtf8TextBytes(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) return false;
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error("Failed to read file as ArrayBuffer"));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("FileReader failed"));
    };
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Classify a filesystem file as insertable UTF-8 text under Text_Size_Limit.
 */
export async function classifyTextFile(file: File): Promise<TextFileClassifyResult> {
  if (file.size > TEXT_FILE_SIZE_LIMIT_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  try {
    const buffer = await readFileAsArrayBuffer(file);
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength > TEXT_FILE_SIZE_LIMIT_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    if (!isUtf8TextBytes(bytes)) {
      return { ok: false, reason: "binary" };
    }
    return { ok: true, text: new TextDecoder("utf-8").decode(bytes) };
  } catch {
    return { ok: false, reason: "read_error" };
  }
}

function filenameExtension(name: string): string {
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  const base = slash >= 0 ? name.slice(slash + 1) : name;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot).toLowerCase();
}

/** Map a filename extension to a CODE_BLOCK_LANGUAGES member (default `text`). */
export function inferLanguageFromFilename(name: string): CodeBlockLanguage {
  const ext = filenameExtension(name);
  if (ext === "") return "text";
  return EXTENSION_LANGUAGE_MAP[ext] ?? "text";
}

/**
 * Resolve code-block language: extension map first; when missing/unknown,
 * optional content hint via inferCodeLanguage; else `text`.
 */
export function resolveCodeBlockLanguage(file: File, text: string): string {
  const ext = filenameExtension(file.name);
  if (ext !== "") {
    const mapped = EXTENSION_LANGUAGE_MAP[ext];
    if (mapped !== undefined) return mapped;
  }
  const inferred = inferCodeLanguage(text);
  if (inferred !== undefined && CODE_BLOCK_LANGUAGE_SET.has(inferred)) {
    return inferred;
  }
  return "text";
}

/**
 * First insertable filesystem file: supported image, else UTF-8 text under limit.
 * If no accepted text but a too-large text candidate exists, returns that file so
 * the drop handler can surface the oversize toast.
 */
export async function firstDroppableFile(
  files: FileList | readonly File[] | null | undefined,
): Promise<DroppableFile | null> {
  if (files === null || files === undefined) return null;
  const list = Array.from(files);
  for (const file of list) {
    if (isSupportedImageFile(file)) {
      return { kind: "image", file };
    }
  }

  let firstTooLarge: File | null = null;
  for (const file of list) {
    const result = await classifyTextFile(file);
    if (result.ok) {
      return { kind: "text", file };
    }
    if (result.reason === "too_large" && firstTooLarge === null) {
      firstTooLarge = file;
    }
  }
  if (firstTooLarge !== null) {
    return { kind: "text", file: firstTooLarge };
  }
  return null;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read file as data URL"));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("FileReader failed"));
    };
    reader.readAsDataURL(file);
  });
}

export function decodeImageNaturalSize(
  dataUrl: string,
): Promise<{ readonly width: number; readonly height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      reject(new Error("Failed to decode image"));
    };
    img.src = dataUrl;
  });
}

export interface DropClientPosition {
  readonly clientX: number;
  readonly clientY: number;
}

function clientToWorld(
  hostElement: HTMLElement,
  position: DropClientPosition,
  engine: IDiagramEngine,
): Point {
  const hostRect = hostElement.getBoundingClientRect();
  const screen: Point = {
    x: position.clientX - hostRect.left,
    y: position.clientY - hostRect.top,
  };
  return screenToWorld(screen, engine.documentStore.getDocument().viewport);
}

function thresholdWorldFromZoom(zoom: number): number {
  return zoom > 0 ? SNAP_THRESHOLD_SCREEN_PX / zoom : SNAP_THRESHOLD_SCREEN_PX;
}

/**
 * Execute a create-node command after optional placement snap.
 * When snap yields a new node object, rebuild the command but keep
 * `zAdjustments` (frame-band rest bumps) from the original plan.
 */
function executePlacedAddNode(
  engine: IDiagramEngine,
  command: AddNodeCommand,
  node: NodeRecord,
): void {
  engine.execute(
    node === command.node
      ? command
      : createAddNodeCommand(node, command.label, command.zAdjustments),
  );
}

/**
 * Apply alignment snap to a dry-run / create pose and publish guides on the engine.
 * When snap is off, clears guides and returns the node unchanged.
 */
function applyPlacementAlignmentSnap(
  engine: IDiagramEngine,
  node: NodeRecord,
): NodeRecord {
  const snapEnabled = engine.documentStore.getDocument().grid.snapEnabled;
  if (!snapEnabled) {
    engine.setSnapGuides(null);
    return node;
  }

  const zoom = engine.documentStore.getDocument().viewport.zoom;
  const result = computeNodeAlignmentSnap({
    subjectAabb: computeTransformOverlayRect(node),
    documentNodes: engine.documentStore.getDocument().nodes,
    excludeNodeIds: new Set(),
    gridUnit: engine.getEffectiveGridUnit(),
    thresholdWorld: thresholdWorldFromZoom(zoom),
  });
  engine.setSnapGuides(peerOnlyGuides(result.guides));
  if (result.dx === 0 && result.dy === 0) return node;
  return {
    ...node,
    bounds: {
      ...node.bounds,
      x: node.bounds.x + result.dx,
      y: node.bounds.y + result.dy,
    },
  };
}

/** Snap a placement AABB origin (used for Line palette drops). */
function applyAabbPlacementSnap(
  engine: IDiagramEngine,
  rect: Rect,
): { readonly origin: Point; readonly snapped: boolean } {
  const snapEnabled = engine.documentStore.getDocument().grid.snapEnabled;
  if (!snapEnabled) {
    engine.setSnapGuides(null);
    return { origin: { x: rect.x, y: rect.y }, snapped: false };
  }

  const zoom = engine.documentStore.getDocument().viewport.zoom;
  const result = computeNodeAlignmentSnap({
    subjectAabb: rect,
    documentNodes: engine.documentStore.getDocument().nodes,
    excludeNodeIds: new Set(),
    gridUnit: engine.getEffectiveGridUnit(),
    thresholdWorld: thresholdWorldFromZoom(zoom),
  });
  engine.setSnapGuides(peerOnlyGuides(result.guides));
  return {
    origin: { x: rect.x + result.dx, y: rect.y + result.dy },
    snapped: true,
  };
}

function linePlacementRect(
  engine: IDiagramEngine,
  world: Point,
): { readonly rect: Rect; readonly snapped: boolean } {
  const span = standaloneLineMajorSpan(engine.getEffectiveGridUnit());
  const { origin, snapped } = applyAabbPlacementSnap(engine, {
    x: world.x,
    y: world.y,
    width: span,
    height: span,
  });
  return {
    rect: { x: origin.x, y: origin.y, width: span, height: span },
    snapped,
  };
}

/**
 * Compute a placement preview rect for toolbar drag-over. Returns `null` when
 * `typeId` is empty or not registered (no throw). Template synthetic ids use
 * the preview cache AABB when available, else a default square.
 */
export function computePlacementPreview(
  engine: IDiagramEngine,
  hostElement: HTMLElement,
  typeId: string,
  position: DropClientPosition,
): PlacementPreview | null {
  if (typeId === "") return null;

  const templateId = parseTemplateTypeId(typeId);
  if (templateId !== null) {
    const world = clientToWorld(hostElement, position, engine);
    const snapshot = getTemplatePreviewSnapshot(templateId);
    const nodes = snapshot?.nodes.map((entry) => entry.node) ?? [];
    const aabb = selectionUnionAabb(nodes);
    const width = aabb?.width ?? 80;
    const height = aabb?.height ?? 80;
    return {
      rect: {
        x: world.x - width / 2,
        y: world.y - height / 2,
        width,
        height,
      },
      snapped: engine.documentStore.getDocument().grid.snapEnabled,
    };
  }

  if (typeId === LINE_PALETTE_TYPE_ID) {
    const world = clientToWorld(hostElement, position, engine);
    const { rect, snapped } = linePlacementRect(engine, world);
    return { rect, snapped };
  }

  if (engine.pluginHost.nodeRegistry.get(typeId) === undefined) return null;

  const world = clientToWorld(hostElement, position, engine);
  const snapEnabled = engine.documentStore.getDocument().grid.snapEnabled;
  // Build unsnapped pose; alignment snap (grid + center) is applied below.
  const gridOpts = { gridUnitPx: engine.getEffectiveGridUnit(), snapEnabled: false };
  const command =
    typeId === CODE_BLOCK_TYPE_ID
      ? createCreateCodeBlockCommand(
          engine.pluginHost.nodeRegistry,
          engine.documentStore,
          world,
          "",
          undefined,
          gridOpts,
        )
      : createCreateNodeCommand(
          engine.pluginHost.nodeRegistry,
          engine.documentStore,
          typeId,
          world,
          gridOpts,
        );
  const node = applyPlacementAlignmentSnap(engine, command.node);
  return {
    rect: computeTransformOverlayRect(node),
    snapped: snapEnabled,
    node,
  };
}

/**
 * Placement preview for an image file drag using natural aspect × major-grid scale.
 * When `dataUrl` is provided, includes a dry-run image node for the placement ghost
 * (stable preview id; does not allocate document node ids or leak payloads).
 */
export function computeImagePlacementPreview(
  engine: IDiagramEngine,
  hostElement: HTMLElement,
  naturalSize: { readonly width: number; readonly height: number },
  position: DropClientPosition,
  dataUrl?: string,
): PlacementPreview {
  const world = clientToWorld(hostElement, position, engine);
  const snapEnabled = engine.documentStore.getDocument().grid.snapEnabled;
  const gridUnit = engine.getEffectiveGridUnit();
  const size = scaleBoundsToMajorGrid(
    {
      width: Math.max(1, naturalSize.width),
      height: Math.max(1, naturalSize.height),
    },
    gridUnit,
  );

  const def = engine.pluginHost.nodeRegistry.get(IMAGE_TYPE_ID);
  if (def === undefined) {
    return {
      rect: {
        x: world.x,
        y: world.y,
        width: size.width,
        height: size.height,
      },
      snapped: snapEnabled,
    };
  }

  const template = def.createDefault();
  let node = {
    ...template,
    id: PLACEMENT_IMAGE_PREVIEW_ID,
    bounds: {
      ...template.bounds,
      x: world.x,
      y: world.y,
      width: size.width,
      height: size.height,
    },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
  };

  node = applyPlacementAlignmentSnap(engine, node);

  if (dataUrl !== undefined && dataUrl !== "") {
    setImagePayload(String(PLACEMENT_IMAGE_PREVIEW_ID), {
      src: dataUrl,
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
    });
  }

  return {
    rect: computeTransformOverlayRect(node),
    snapped: snapEnabled,
    node,
  };
}

/**
 * Returns true when a node was created at the snapped drop position.
 * Image palette drops create an empty placeholder; double-click opens the picker.
 * Code-block palette drops create a dark editor frame and open the code editor.
 * Template synthetic typeIds place via PlaceTemplateCommand (async catalog lookup).
 */
export async function handleShapeDrop(
  engine: IDiagramEngine,
  hostElement: HTMLElement,
  typeId: string,
  position: DropClientPosition,
): Promise<boolean> {
  if (typeId === "") return false;

  const rect = hostElement.getBoundingClientRect();
  const inside =
    position.clientX >= rect.left &&
    position.clientX <= rect.right &&
    position.clientY >= rect.top &&
    position.clientY <= rect.bottom;
  if (!inside) return false;

  const world = clientToWorld(hostElement, position, engine);

  const templateId = parseTemplateTypeId(typeId);
  if (templateId !== null) {
    const catalog = engine.templateCatalog;
    if (catalog === null) return false;
    const definition = await catalog.get(templateId);
    if (definition === undefined) return false;
    const command = createPlaceTemplateCommand({
      nodeRegistry: engine.pluginHost.nodeRegistry,
      store: engine.documentStore,
      definition,
      anchor: world,
      previousSelection: engine.getSelection(),
    });
    if (command === null) return false;
    engine.execute(command);
    engine.setSnapGuides(null);
    return true;
  }

  // Unsnapped create, then alignment snap — matches computePlacementPreview.
  const gridOpts = { gridUnitPx: engine.getEffectiveGridUnit(), snapEnabled: false };

  if (typeId === LINE_PALETTE_TYPE_ID) {
    const { rect } = linePlacementRect(engine, world);
    const connector = buildPaletteStandaloneLine({
      id: engine.documentStore.createConnectorId(),
      origin: { x: rect.x, y: rect.y },
      gridUnit: engine.getEffectiveGridUnit(),
      document: engine.documentStore.getDocument(),
      defaults: engine.getConnectorAuthoringDefaults(),
    });
    engine.execute(createAddConnectorCommand(connector));
    trackShapeAdded(engine, LINE_PALETTE_TYPE_ID);
    engine.setSnapGuides(null);
    engine.setSelection({
      nodeIds: [],
      connectorIds: [connector.id],
      groupIds: [],
    });
    return true;
  }

  if (typeId === CODE_BLOCK_TYPE_ID) {
    const command = createCreateCodeBlockCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      world,
      "",
      undefined,
      gridOpts,
    );
    const node = applyPlacementAlignmentSnap(engine, command.node);
    executePlacedAddNode(engine, command, node);
    trackShapeAdded(engine, CODE_BLOCK_TYPE_ID);
    engine.setSnapGuides(null);
    engine.setSelection({ nodeIds: [node.id], connectorIds: [], groupIds: [] });
    const worldBounds = computeTransformOverlayRect(node);
    const screen = worldToScreen(
      { x: worldBounds.x, y: worldBounds.y },
      engine.documentStore.getDocument().viewport,
    );
    const hostRect = hostElement.getBoundingClientRect();
    engine.eventBus.emit("code-block:editRequested", {
      nodeId: node.id,
      clientX: screen.x + hostRect.left,
      clientY: screen.y + hostRect.top,
      worldBounds,
    });
    return true;
  }

  const command = createCreateNodeCommand(
    engine.pluginHost.nodeRegistry,
    engine.documentStore,
    typeId,
    world,
    gridOpts,
  );
  const node = applyPlacementAlignmentSnap(engine, command.node);
  executePlacedAddNode(engine, command, node);
  trackShapeAdded(engine, typeId);
  engine.setSnapGuides(null);
  engine.setSelection({ nodeIds: [node.id], connectorIds: [], groupIds: [] });
  return true;
}

export interface HandleImageFileDropOptions {
  readonly onError?: (message: string) => void;
}

export type HandleTextFileDropOptions = HandleImageFileDropOptions;

/**
 * Create an Image_Node from a filesystem file drop. Multi-file callers should
 * pass the first supported image only. Returns true when a node was created.
 */
export async function handleImageFileDrop(
  engine: IDiagramEngine,
  hostElement: HTMLElement,
  file: File,
  position: DropClientPosition,
  options: HandleImageFileDropOptions = {},
): Promise<boolean> {
  if (!isSupportedImageFile(file)) return false;

  const rect = hostElement.getBoundingClientRect();
  const inside =
    position.clientX >= rect.left &&
    position.clientX <= rect.right &&
    position.clientY >= rect.top &&
    position.clientY <= rect.bottom;
  if (!inside) return false;

  try {
    const { buildImagePayloadFromFile } = await import("../features/diagramAssets");
    const payload = await buildImagePayloadFromFile(engine, file);
    const world = clientToWorld(hostElement, position, engine);
    const command = createCreateImageNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      world,
      payload,
      undefined,
      {
        gridUnitPx: engine.getEffectiveGridUnit(),
        snapEnabled: false,
      },
    );
    const node = applyPlacementAlignmentSnap(engine, command.node);
    executePlacedAddNode(engine, command, node);
    trackShapeAdded(engine, IMAGE_TYPE_ID);
    engine.setSnapGuides(null);
    engine.setSelection({ nodeIds: [node.id], connectorIds: [], groupIds: [] });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (options.onError !== undefined) {
      options.onError(message);
    } else {
      console.error(message);
    }
    return false;
  }
}

/**
 * Create a Code_Block_Node from a UTF-8 text file drop. Does not open the
 * code-block editor. Returns true when a node was created.
 */
export async function handleTextFileDrop(
  engine: IDiagramEngine,
  hostElement: HTMLElement,
  file: File,
  position: DropClientPosition,
  options: HandleTextFileDropOptions = {},
): Promise<boolean> {
  const rect = hostElement.getBoundingClientRect();
  const inside =
    position.clientX >= rect.left &&
    position.clientX <= rect.right &&
    position.clientY >= rect.top &&
    position.clientY <= rect.bottom;
  if (!inside) return false;

  const classified = await classifyTextFile(file);
  if (!classified.ok) {
    const message =
      classified.reason === "too_large"
        ? TEXT_FILE_TOO_LARGE_MESSAGE
        : UNSUPPORTED_FILE_DROP_MESSAGE;
    if (options.onError !== undefined) {
      options.onError(message);
    } else {
      console.error(message);
    }
    return false;
  }

  const language = resolveCodeBlockLanguage(file, classified.text);
  const world = clientToWorld(hostElement, position, engine);
  const command = createCreateCodeBlockCommand(
    engine.pluginHost.nodeRegistry,
    engine.documentStore,
    world,
    classified.text,
    language,
    {
      gridUnitPx: engine.getEffectiveGridUnit(),
      snapEnabled: false,
    },
  );
  const node = applyPlacementAlignmentSnap(engine, command.node);
  executePlacedAddNode(engine, command, node);
  trackShapeAdded(engine, CODE_BLOCK_TYPE_ID);
  engine.setSnapGuides(null);
  engine.setSelection({ nodeIds: [node.id], connectorIds: [], groupIds: [] });
  return true;
}
