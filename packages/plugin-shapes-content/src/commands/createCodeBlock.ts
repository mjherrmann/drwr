/**
 * Create a code-block node with initial content payload.
 */

import {
  createAddNodeCommand,
  effectiveDiagramDefaults,
  nextDocumentZIndex,
  snapNodeAabbTranslationDelta,
  snapRectDimensions,
  type AddNodeCommand,
  type CreateNodeCommandOptions,
  type IDocumentStore,
  type NodeRegistry,
  type Point,
} from "@drwr/core";

import {
  CODE_BLOCK_TYPE_ID,
  codeBlockDefaultSize,
  setCodeBlockPayload,
} from "../shapes/codeBlock";

export function createCreateCodeBlockCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  worldPosition: Point,
  content: string,
  language?: string,
  options: CreateNodeCommandOptions = {},
): AddNodeCommand {
  const def = nodeRegistry.get(CODE_BLOCK_TYPE_ID);
  if (def === undefined) {
    throw new Error(
      `createCreateCodeBlockCommand failed: node type '${CODE_BLOCK_TYPE_ID}' is not registered`,
    );
  }

  const doc = store.getDocument();
  const gridUnit = options.gridUnitPx ?? doc.grid.gridUnitPx;
  const snapEnabled = options.snapEnabled ?? doc.grid.snapEnabled;

  const template = def.createDefault();
  // 3×3 major-grid cells at the effective grid unit.
  const size = snapRectDimensions(codeBlockDefaultSize(gridUnit), gridUnit);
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
    // Keep dark editor chrome — do not apply document shape fill/stroke.
    style: { ...template.style },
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

  const payload = language === undefined ? { content } : { content, language };
  const data: Record<string, unknown> = { content: payload.content };
  if (payload.language !== undefined) data.language = payload.language;

  setCodeBlockPayload(
    String(node.id),
    payload,
  );

  return createAddNodeCommand({ ...node, data });
}
