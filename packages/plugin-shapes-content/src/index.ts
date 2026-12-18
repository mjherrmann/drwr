export {
  IMAGE_DECODED_SIZE_LIMIT_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  type SupportedImageMime,
} from "./config";

export {
  IMAGE_TYPE_ID,
  ASSET_SRC_SCHEME,
  getImagePayload,
  setImagePayload,
  createImageNodeType,
  isAssetReference,
  assetIdFromSrc,
  payloadFromNodeData,
  payloadToNodeData,
  resolveDisplaySrc,
  setAssetSrcResolver,
  setOnAssetSrcResolved,
  type AssetSrcResolveFn,
  type ImageNodePayload,
} from "./shapes/image";

export {
  CODE_BLOCK_TYPE_ID,
  CODE_BLOCK_LANGUAGES,
  CODE_BLOCK_MAJOR_SPAN,
  getCodeBlockPayload,
  setCodeBlockPayload,
  resolveCodeFontSize,
  resolveShowLineNumbers,
  codeLineHeight,
  codeGutterWidth,
  codeBlockPadPx,
  codeBlockDefaultSize,
  emptyCodePlaceholderFontSize,
  createCodeBlockNodeType,
  type CodeBlockPayload,
  type CodeBlockLanguage,
} from "./shapes/codeBlock";

export {
  createCreateImageNodeCommand,
  estimateDataUrlDecodedBytes,
  assertImageDataUrl,
  normalizeImagePayloadInput,
} from "./commands/createImageNode";

export {
  SetImagePayloadCommand,
  createSetImagePayloadCommand,
} from "./commands/setImagePayload";

export { createCreateCodeBlockCommand } from "./commands/createCodeBlock";

export {
  SetCodeBlockContentCommand,
  createSetCodeBlockContentCommand,
  createSetCodeBlockPayloadCommand,
} from "./commands/setCodeBlockContent";

export {
  CONTENT_SHAPES_PLUGIN_ID,
  contentShapesPlugin,
  createContentShapeNodeTypes,
  hydrateContentPayloadsFromDocument,
} from "./plugin";
