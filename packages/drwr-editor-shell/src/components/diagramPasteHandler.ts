/**
 * Paste_Router — decides clipboard handling for the diagram canvas.
 *
 * Priority: focus guard → diagram MIME → supported image → text into selected
 * code-block → create code-block. Pure helpers are unit-tested without React.
 */

import {
  createPasteSelectionCommand,
  defaultDuplicateOffset,
  DIAGRAM_CLIPBOARD_MIME,
  parseSelectionClipboardPayload,
  screenToWorld,
  type IDiagramEngine,
  type Point,
} from "@drwr/core";
import {
  CODE_BLOCK_TYPE_ID,
  createCreateCodeBlockCommand,
  createCreateImageNodeCommand,
  createSetCodeBlockContentCommand,
  getCodeBlockPayload,
  IMAGE_TYPE_ID,
  SUPPORTED_IMAGE_MIME_TYPES,
} from "@drwr/plugin-shapes-content";

import { trackShapeAdded } from "../analytics";
import { buildImagePayloadFromDataUrl } from "../features/diagramAssets";
import { isTextInputTarget } from "../shortcuts/useDiagramKeyboardShortcuts";

/** Clipboard / paste event surface used by the router (narrower than DOM ClipboardEvent). */
export interface PasteEventLike {
  readonly clipboardData: DataTransfer | null;
  readonly target: EventTarget | null;
  preventDefault(): void;
}

export interface HandleDiagramPasteArgs {
  readonly engine: IDiagramEngine;
  readonly event: PasteEventLike;
  readonly insertionPoint: Point;
  /** Called when image create fails (e.g. oversize). Defaults to console.error. */
  readonly onError?: (message: string) => void;
}

const SUPPORTED_IMAGE_SET = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);

/** First supported image File from clipboard items or the files list. */
export function firstSupportedClipboardImageFile(
  data: DataTransfer | null,
): File | null {
  if (data === null) return null;

  for (const item of Array.from(data.items)) {
    if (!SUPPORTED_IMAGE_SET.has(item.type)) continue;
    const file = item.getAsFile();
    if (file !== null) return file;
  }

  for (const file of Array.from(data.files ?? [])) {
    if (SUPPORTED_IMAGE_SET.has(file.type)) return file;
  }

  return null;
}

/** True when clipboard items/files include a supported image MIME. */
export function clipboardHasSupportedImage(data: DataTransfer | null): boolean {
  return firstSupportedClipboardImageFile(data) !== null;
}

/**
 * True when `types` advertise an image MIME even if `getAsFile()` is empty
 * (some browsers expose the bitmap only via `navigator.clipboard.read()`).
 */
export function clipboardTypesHintImage(data: DataTransfer | null): boolean {
  if (data === null) return false;
  return Array.from(data.types).some(
    (type) => SUPPORTED_IMAGE_SET.has(type) || type.startsWith("image/"),
  );
}

/** Read the first supported clipboard image as a data URL from DataTransfer. */
export function readClipboardImageAsDataUrl(data: DataTransfer): Promise<string> {
  const file = firstSupportedClipboardImageFile(data);
  if (file === null) {
    return Promise.reject(new Error("No supported image on clipboard"));
  }
  return fileToDataUrl(file);
}

/**
 * Async Clipboard API fallback for browsers that omit image bytes from
 * `clipboardData` during the paste event.
 */
export async function readImageFileViaClipboardApi(
  clipboard?: Pick<Clipboard, "read"> | null,
): Promise<File | null> {
  const api =
    clipboard !== undefined
      ? clipboard
      : typeof navigator !== "undefined"
        ? navigator.clipboard
        : null;
  if (api?.read === undefined) return null;
  try {
    const items = await api.read();
    for (const item of items) {
      for (const type of item.types) {
        if (!SUPPORTED_IMAGE_SET.has(type)) continue;
        const blob = await item.getType(type);
        return new File([blob], "clipboard-image", { type });
      }
    }
  } catch {
    return null;
  }
  return null;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read clipboard image as data URL"));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("FileReader failed"));
    };
    reader.readAsDataURL(file);
  });
}

/** Decode natural pixel size from a data URL. */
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

/**
 * Infer a language tag for pasted text. JSON that parses successfully → `"json"`;
 * otherwise `undefined` (preserve existing / leave unset).
 */
export function inferCodeLanguage(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return undefined;
  try {
    JSON.parse(trimmed);
    return "json";
  } catch {
    return undefined;
  }
}

/**
 * Resolve Insertion_Point: last pointer world within TTL, else viewport center
 * in world space (host size defaults to 800×600 when unknown).
 */
export function resolveInsertionPoint(
  engine: IDiagramEngine,
  lastPointerWorld: Point | null,
  hostSize: { readonly width: number; readonly height: number } = {
    width: 800,
    height: 600,
  },
): Point {
  if (lastPointerWorld !== null) return lastPointerWorld;
  const viewport = engine.documentStore.getDocument().viewport;
  return screenToWorld(
    { x: hostSize.width / 2, y: hostSize.height / 2 },
    viewport,
  );
}

function reportError(onError: ((message: string) => void) | undefined, message: string): void {
  if (onError !== undefined) {
    onError(message);
    return;
  }
  console.error(message);
}

async function resolveClipboardImageDataUrl(data: DataTransfer): Promise<string> {
  const fromEvent = firstSupportedClipboardImageFile(data);
  if (fromEvent !== null) return fileToDataUrl(fromEvent);

  const fromApi = await readImageFileViaClipboardApi();
  if (fromApi !== null) return fileToDataUrl(fromApi);

  throw new Error("No supported image on clipboard");
}

async function insertClipboardImage(
  engine: IDiagramEngine,
  data: DataTransfer,
  insertionPoint: Point,
  onError: ((message: string) => void) | undefined,
): Promise<boolean> {
  try {
    const dataUrl = await resolveClipboardImageDataUrl(data);
    const payload = await buildImagePayloadFromDataUrl(engine, dataUrl);
    const command = createCreateImageNodeCommand(
      engine.pluginHost.nodeRegistry,
      engine.documentStore,
      insertionPoint,
      payload,
      undefined,
      { gridUnitPx: engine.getEffectiveGridUnit() },
    );
    engine.execute(command);
    trackShapeAdded(engine, IMAGE_TYPE_ID);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    reportError(onError, message);
    return false;
  }
}

function handleTextPaste(engine: IDiagramEngine, text: string, insertionPoint: Point): boolean {
  if (text.length === 0) return false;

  const selection = engine.getSelection();
  const singleNodeId =
    selection.nodeIds.length === 1 && selection.connectorIds.length === 0
      ? selection.nodeIds[0]!
      : null;

  if (singleNodeId !== null) {
    const node = engine.documentStore
      .getDocument()
      .nodes.find((candidate) => candidate.id === singleNodeId);
    if (node?.type === CODE_BLOCK_TYPE_ID) {
      const previous = getCodeBlockPayload(String(singleNodeId));
      const inferred = inferCodeLanguage(text);
      const language = inferred ?? previous.language;
      const command = createSetCodeBlockContentCommand(
        engine.documentStore,
        singleNodeId,
        text,
        language,
      );
      if (!command.isNoOp()) {
        engine.execute(command);
      }
      return true;
    }
  }

  const language = inferCodeLanguage(text);
  const command = createCreateCodeBlockCommand(
    engine.pluginHost.nodeRegistry,
    engine.documentStore,
    insertionPoint,
    text,
    language,
    { gridUnitPx: engine.getEffectiveGridUnit() },
  );
  engine.execute(command);
  trackShapeAdded(engine, CODE_BLOCK_TYPE_ID);
  return true;
}

function handleDiagramMimePaste(engine: IDiagramEngine, diagramRaw: string): void {
  const payload = parseSelectionClipboardPayload(diagramRaw);
  if (payload === null) return;

  const offset = defaultDuplicateOffset(engine.getEffectiveGridUnit());
  const cmd = createPasteSelectionCommand(
    engine.pluginHost.nodeRegistry,
    engine.documentStore,
    payload,
    offset,
  );
  if (cmd === null || cmd.isNoOp()) return;

  engine.execute(cmd);
  for (const node of cmd.nodes) {
    trackShapeAdded(engine, node.type);
  }
  engine.setSelection({
    nodeIds: cmd.nodes.map((node) => node.id),
    connectorIds: cmd.connectors.map((connector) => connector.id), groupIds: []
  });
}

/**
 * Route a paste event. Returns true when the router claimed the event
 * (`preventDefault` already called). Image create may finish asynchronously;
 * the claim is still synchronous so the browser does not also paste text.
 */
export function handleDiagramPaste(args: HandleDiagramPasteArgs): boolean {
  const { engine, event, insertionPoint, onError } = args;

  if (isTextInputTarget(event.target)) return false;

  const data = event.clipboardData;
  if (data === null) return false;

  const diagramRaw = data.getData(DIAGRAM_CLIPBOARD_MIME);
  if (diagramRaw.length > 0) {
    event.preventDefault();
    handleDiagramMimePaste(engine, diagramRaw);
    return true;
  }

  if (clipboardHasSupportedImage(data) || clipboardTypesHintImage(data)) {
    event.preventDefault();
    void insertClipboardImage(engine, data, insertionPoint, onError);
    return true;
  }

  const text = data.getData("text/plain");
  if (text.length === 0) return false;

  const handled = handleTextPaste(engine, text, insertionPoint);
  if (handled) event.preventDefault();
  return handled;
}
