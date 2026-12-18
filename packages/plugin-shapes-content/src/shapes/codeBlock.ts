/**
 * Code-block node type — dark monospace editor surface with optional line numbers.
 * Interactive app draws content via DOM CodeMirror overlays (syntax highlighting);
 * SVG/canvas text is for export when DOM overlays are not present.
 *
 * Text is drawn at a constant world-space size (scale-compensated in local
 * draw), so resizing the node grows the frame without enlarging the type.
 */

import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  localLabelFontSize,
  MAJOR_GRID_INTERVAL,
  TOOL_CATEGORIES,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import {
  applySvgShapeStyle,
  nodeRenderMetrics,
  strokeAndFillPath,
  SVG_NS,
} from "./renderUtils";

export const CODE_BLOCK_TYPE_ID = "code-block";

export const CODE_BLOCK_LANGUAGES = [
  "text",
  "javascript",
  "typescript",
  "python",
  "json",
  "html",
  "css",
  "sql",
  "bash",
] as const;

export type CodeBlockLanguage = (typeof CODE_BLOCK_LANGUAGES)[number];

export interface CodeBlockPayload {
  readonly content: string;
  readonly language?: string;
  /** Monospace font size in CSS px (default 12). */
  readonly fontSize?: number;
  /** When true (default), draw a line-number gutter. */
  readonly showLineNumbers?: boolean;
}

const EMPTY_PAYLOAD: CodeBlockPayload = { content: "" };

/** Drop / template size spans this many major-grid cells on each side. */
export const CODE_BLOCK_MAJOR_SPAN = 3;

/** World size for `CODE_BLOCK_MAJOR_SPAN` major cells at the given grid unit. */
export function codeBlockDefaultSize(gridUnitPx: number): {
  readonly width: number;
  readonly height: number;
} {
  const cell = MAJOR_GRID_INTERVAL * Math.max(1, gridUnitPx);
  const span = CODE_BLOCK_MAJOR_SPAN * cell;
  return { width: span, height: span };
}

const DEFAULT_SIZE = codeBlockDefaultSize(DEFAULT_GRID_UNIT_PX);

/** World-space padding inside the frame (constant under node scale). */
const CODE_PAD = 10;
const DEFAULT_FONT_SIZE = 12;
const LINE_HEIGHT_RATIO = 1.45;
const GUTTER_MIN = 28;
const CORNER_RADIUS = 8;
const MONO_FONT_FAMILY =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

const FILL = "#1e1e1e";
const STROKE = "#3f3f46";
const TEXT_COLOR = "#e5e7eb";
const GUTTER_COLOR = "#6b7280";
const EMPTY_LINE_COLOR = "#3f3f46";

/** Adapter-owned code-block payload keyed by node id (not on NodeRecord). */
const codeBlockPayloadByNodeId = new Map<string, CodeBlockPayload>();

export function getCodeBlockPayload(nodeId: string, node?: { data?: Record<string, unknown> }): CodeBlockPayload {
  const cached = codeBlockPayloadByNodeId.get(nodeId);
  if (cached !== undefined) return cached;
  // Hydrate from node.data (CRDT-synced payload) on cache miss (remote peer).
  if (node?.data !== undefined) {
    const hydrated = payloadFromNodeData(node.data);
    codeBlockPayloadByNodeId.set(nodeId, hydrated);
    return hydrated;
  }
  return EMPTY_PAYLOAD;
}

/** Build payload from CRDT `node.data`. */
export function payloadFromNodeData(d: Record<string, unknown>): CodeBlockPayload {
  const content = typeof d.content === "string" ? d.content : "";
  const language = typeof d.language === "string" ? d.language : undefined;
  const fontSize = typeof d.fontSize === "number" ? d.fontSize : undefined;
  const showLineNumbers = typeof d.showLineNumbers === "boolean" ? d.showLineNumbers : undefined;
  return {
    content,
    ...(language !== undefined ? { language } : {}),
    ...(fontSize !== undefined ? { fontSize } : {}),
    ...(showLineNumbers !== undefined ? { showLineNumbers } : {}),
  };
}

export function setCodeBlockPayload(nodeId: string, payload: CodeBlockPayload): void {
  const empty =
    payload.content.length === 0 &&
    payload.language === undefined &&
    payload.fontSize === undefined &&
    payload.showLineNumbers === undefined;
  if (empty) {
    codeBlockPayloadByNodeId.delete(nodeId);
  } else {
    codeBlockPayloadByNodeId.set(nodeId, payload);
  }
}

export function resolveCodeFontSize(payload: CodeBlockPayload): number {
  const size = payload.fontSize ?? DEFAULT_FONT_SIZE;
  return Number.isFinite(size) && size > 0 ? size : DEFAULT_FONT_SIZE;
}

export function resolveShowLineNumbers(payload: CodeBlockPayload): boolean {
  return payload.showLineNumbers !== false;
}

export function codeLineHeight(fontSize: number): number {
  return Math.round(fontSize * LINE_HEIGHT_RATIO);
}

export function codeGutterWidth(fontSize: number, lineCount: number): number {
  const digits = Math.max(1, String(Math.max(1, lineCount)).length);
  return Math.max(GUTTER_MIN, Math.ceil(fontSize * 0.65 * digits) + 12);
}

/** World-space pad used by the DOM editor overlay. */
export function codeBlockPadPx(): number {
  return CODE_PAD;
}

/** Relative widths for empty-state “code line” bars. */
const EMPTY_LINE_WIDTHS = [0.72, 0.48, 0.62, 0.35] as const;

/** Tighter than content line-height so placeholder chrome reads in small tiles. */
const EMPTY_LINE_HEIGHT_RATIO = 1.15;

/**
 * Empty-state chrome size relative to the frame so line numbers and bars stay
 * readable in palette tiles (and empty exports), not fixed 12px on a large template.
 */
export function emptyCodePlaceholderFontSize(width: number, height: number): number {
  const shortSide = Math.min(width, height);
  // Pad ≈ 0.45×font each side; lines use EMPTY_LINE_HEIGHT_RATIO.
  const factor = 0.9 + EMPTY_LINE_WIDTHS.length * EMPTY_LINE_HEIGHT_RATIO;
  const fitted = shortSide / factor;
  return Math.max(DEFAULT_FONT_SIZE, Math.round(fitted));
}

function emptyCodeLineHeight(fontSize: number): number {
  return Math.round(fontSize * EMPTY_LINE_HEIGHT_RATIO);
}

function codeFont(fontSize: number): string {
  return `${fontSize}px ${MONO_FONT_FAMILY}`;
}

interface LocalCodeMetrics {
  readonly fontSize: number;
  readonly pad: number;
  readonly lineHeight: number;
  readonly showLineNumbers: boolean;
}

/** Local-space metrics. Content text is scale-compensated (constant world size);
 * empty placeholder chrome scales with the frame so it fills the tile. */
function localCodeMetrics(node: NodeRecord, payload: CodeBlockPayload): LocalCodeMetrics {
  const worldFont = resolveCodeFontSize(payload);
  const hasContent = payload.content.length > 0;
  if (!hasContent) {
    const fontSize = emptyCodePlaceholderFontSize(node.bounds.width, node.bounds.height);
    const pad = Math.max(CODE_PAD, Math.round(fontSize * 0.45));
    return {
      fontSize,
      pad,
      lineHeight: emptyCodeLineHeight(fontSize),
      showLineNumbers: resolveShowLineNumbers(payload),
    };
  }
  const fontSize = localLabelFontSize(worldFont, node.scaleX, node.scaleY);
  const avgScale = (Math.abs(node.scaleX) + Math.abs(node.scaleY)) / 2;
  const pad = avgScale > 0 ? CODE_PAD / avgScale : CODE_PAD;
  return {
    fontSize,
    pad,
    lineHeight: codeLineHeight(fontSize),
    showLineNumbers: resolveShowLineNumbers(payload),
  };
}

const palette: PaletteItem = {
  typeId: CODE_BLOCK_TYPE_ID,
  label: "Code block",
  category: "content",
};

function contentLines(content: string): string[] {
  if (content.length === 0) return [];
  return content.split("\n");
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSvgEmptyCodePlaceholder(
  group: SVGGElement,
  width: number,
  height: number,
  metrics: LocalCodeMetrics,
): void {
  const { fontSize, pad, lineHeight, showLineNumbers } = metrics;
  const gutter = showLineNumbers ? codeGutterWidth(fontSize, 4) : 0;
  const textLeft = pad + gutter;
  const maxWidth = Math.max(0, width - textLeft - pad);
  const maxHeight = Math.max(0, height - pad * 2);
  const barHeight = Math.max(1, fontSize * 0.4);

  if (showLineNumbers && gutter > 0) {
    const gutterBg = group.ownerDocument.createElementNS(SVG_NS, "rect");
    gutterBg.setAttribute("x", "0");
    gutterBg.setAttribute("y", "0");
    gutterBg.setAttribute("width", String(pad + gutter - 4));
    gutterBg.setAttribute("height", String(height));
    gutterBg.setAttribute("fill", "#181818");
    gutterBg.setAttribute("stroke", "none");
    group.appendChild(gutterBg);
  }

  let y = pad + 2;
  let lineNo = 1;
  for (const frac of EMPTY_LINE_WIDTHS) {
    if (y + barHeight > pad + maxHeight) break;
    if (showLineNumbers) {
      const num = group.ownerDocument.createElementNS(SVG_NS, "text");
      num.setAttribute("x", String(pad + gutter - 8));
      num.setAttribute("y", String(y + fontSize * 0.85));
      num.setAttribute("text-anchor", "end");
      num.setAttribute("fill", GUTTER_COLOR);
      num.setAttribute("font-family", MONO_FONT_FAMILY);
      num.setAttribute("font-size", String(fontSize));
      num.textContent = String(lineNo);
      group.appendChild(num);
    }
    const line = group.ownerDocument.createElementNS(SVG_NS, "rect");
    line.setAttribute("x", String(textLeft));
    line.setAttribute("y", String(y));
    line.setAttribute("width", String(Math.max(4, maxWidth * frac)));
    line.setAttribute("height", String(barHeight));
    line.setAttribute("rx", "1");
    line.setAttribute("fill", EMPTY_LINE_COLOR);
    line.setAttribute("stroke", "none");
    group.appendChild(line);
    y += lineHeight;
    lineNo += 1;
  }
}

function drawSvgCodeText(
  group: SVGGElement,
  payload: CodeBlockPayload,
  width: number,
  height: number,
  metrics: LocalCodeMetrics,
  clipKey: string,
): void {
  const { fontSize, pad, lineHeight, showLineNumbers } = metrics;
  if (payload.content.length === 0) {
    drawSvgEmptyCodePlaceholder(group, width, height, metrics);
    return;
  }

  const lines = contentLines(payload.content);
  const gutter = showLineNumbers ? codeGutterWidth(fontSize, lines.length) : 0;
  const textLeft = pad + gutter;
  const maxHeight = Math.max(0, height - pad * 2);
  const clipId = `code-clip-${clipKey}`;

  const defs = group.ownerDocument.createElementNS(SVG_NS, "defs");
  const clipPath = group.ownerDocument.createElementNS(SVG_NS, "clipPath");
  clipPath.setAttribute("id", clipId);
  const clipRect = group.ownerDocument.createElementNS(SVG_NS, "rect");
  clipRect.setAttribute("x", "0");
  clipRect.setAttribute("y", "0");
  clipRect.setAttribute("width", String(width));
  clipRect.setAttribute("height", String(height));
  clipRect.setAttribute("rx", String(CORNER_RADIUS));
  clipRect.setAttribute("ry", String(CORNER_RADIUS));
  clipPath.appendChild(clipRect);
  defs.appendChild(clipPath);
  group.appendChild(defs);

  const textGroup = group.ownerDocument.createElementNS(SVG_NS, "g");
  textGroup.setAttribute("clip-path", `url(#${clipId})`);
  textGroup.setAttribute("data-code-content", "true");

  let y = pad;
  for (let i = 0; i < lines.length; i++) {
    if (y + lineHeight > pad + maxHeight) break;
    const baseline = y + fontSize * 0.85;
    if (showLineNumbers) {
      const num = group.ownerDocument.createElementNS(SVG_NS, "text");
      num.setAttribute("x", String(pad + gutter - 8));
      num.setAttribute("y", String(baseline));
      num.setAttribute("text-anchor", "end");
      num.setAttribute("fill", GUTTER_COLOR);
      num.setAttribute("font-family", MONO_FONT_FAMILY);
      num.setAttribute("font-size", String(fontSize));
      num.textContent = String(i + 1);
      textGroup.appendChild(num);
    }
    const line = group.ownerDocument.createElementNS(SVG_NS, "text");
    line.setAttribute("x", String(textLeft));
    line.setAttribute("y", String(baseline));
    line.setAttribute("fill", TEXT_COLOR);
    line.setAttribute("font-family", MONO_FONT_FAMILY);
    line.setAttribute("font-size", String(fontSize));
    line.setAttribute("xml:space", "preserve");
    line.textContent = lines[i]!;
    textGroup.appendChild(line);
    y += lineHeight;
  }
  group.appendChild(textGroup);
}

function drawCanvasEmptyCodePlaceholder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  metrics: LocalCodeMetrics,
): void {
  const { fontSize, pad, lineHeight, showLineNumbers } = metrics;
  const gutter = showLineNumbers ? codeGutterWidth(fontSize, 4) : 0;
  const textLeft = pad + gutter;
  const maxWidth = Math.max(0, width - textLeft - pad);
  const maxHeight = Math.max(0, height - pad * 2);
  const barHeight = Math.max(1, fontSize * 0.4);
  ctx.save();
  if (showLineNumbers && gutter > 0) {
    ctx.fillStyle = "#181818";
    ctx.fillRect(0, 0, pad + gutter - 4, height);
  }
  ctx.font = codeFont(fontSize);
  ctx.textBaseline = "top";
  let y = pad + 2;
  let lineNo = 1;
  for (const frac of EMPTY_LINE_WIDTHS) {
    if (y + barHeight > pad + maxHeight) break;
    if (showLineNumbers) {
      ctx.fillStyle = GUTTER_COLOR;
      ctx.textAlign = "right";
      ctx.fillText(String(lineNo), pad + gutter - 8, y);
    }
    ctx.fillStyle = EMPTY_LINE_COLOR;
    ctx.fillRect(textLeft, y, Math.max(4, maxWidth * frac), barHeight);
    y += lineHeight;
    lineNo += 1;
  }
  ctx.restore();
}

function drawCanvasCodeText(
  ctx: CanvasRenderingContext2D,
  payload: CodeBlockPayload,
  width: number,
  height: number,
  metrics: LocalCodeMetrics,
): void {
  const { fontSize, pad, lineHeight, showLineNumbers } = metrics;
  if (payload.content.length === 0) {
    drawCanvasEmptyCodePlaceholder(ctx, width, height, metrics);
    return;
  }

  const lines = contentLines(payload.content);
  const gutter = showLineNumbers ? codeGutterWidth(fontSize, lines.length) : 0;
  const textLeft = pad + gutter;
  const maxHeight = Math.max(0, height - pad * 2);

  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, 0, 0, width, height, CORNER_RADIUS);
  ctx.clip();
  ctx.font = codeFont(fontSize);
  ctx.textBaseline = "top";

  let y = pad;
  for (let i = 0; i < lines.length; i++) {
    if (y + lineHeight > pad + maxHeight) break;
    if (showLineNumbers) {
      ctx.fillStyle = GUTTER_COLOR;
      ctx.textAlign = "right";
      ctx.fillText(String(i + 1), pad + gutter - 8, y);
    }
    ctx.fillStyle = TEXT_COLOR;
    ctx.textAlign = "left";
    ctx.fillText(lines[i]!, textLeft, y);
    y += lineHeight;
  }
  ctx.restore();
}

export function createCodeBlockNodeType(): NodeTypeDefinition {
  return {
    typeId: CODE_BLOCK_TYPE_ID,
    useDocumentStyleDefaults: false,
    scaleTemplateToMajorGrid: false,
    // Frame fill/stroke are fixed in the renderer — omit style (design §1).
    supportedToolCategories: [
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.align,
      TOOL_CATEGORIES.group,
    ],
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("code-block-placeholder" as NodeRecord["id"]),
        type: CODE_BLOCK_TYPE_ID,
        bounds: partial?.bounds ?? {
          x: 0,
          y: 0,
          width: DEFAULT_SIZE.width,
          height: DEFAULT_SIZE.height,
        },
        style: partial?.style ?? {
          fill: FILL,
          stroke: STROKE,
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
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
          const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
          rect.setAttribute("x", "0");
          rect.setAttribute("y", "0");
          rect.setAttribute("width", String(node.bounds.width));
          rect.setAttribute("height", String(node.bounds.height));
          rect.setAttribute("rx", String(CORNER_RADIUS));
          rect.setAttribute("ry", String(CORNER_RADIUS));
          applySvgShapeStyle(rect, node, strokeWidth);
          group.appendChild(rect);

          const payload = getCodeBlockPayload(String(node.id), node);
          if (
            localCtx.hideCodeBlockContent === true ||
            localCtx.codeBlockEditTarget === node.id
          ) {
            return;
          }

          drawSvgCodeText(
            group,
            payload,
            node.bounds.width,
            node.bounds.height,
            localCodeMetrics(node, payload),
            String(node.id),
          );
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth } = nodeRenderMetrics(node, localCtx.document);
          strokeAndFillPath(ctx, node, strokeWidth, () => {
            drawRoundedRectPath(ctx, 0, 0, node.bounds.width, node.bounds.height, CORNER_RADIUS);
          });
          const payload = getCodeBlockPayload(String(node.id), node);
          if (
            localCtx.hideCodeBlockContent === true ||
            localCtx.codeBlockEditTarget === node.id
          ) {
            return;
          }
          drawCanvasCodeText(
            ctx,
            payload,
            node.bounds.width,
            node.bounds.height,
            localCodeMetrics(node, payload),
          );
        },
      },
      json: {
        serialize(node): Record<string, unknown> {
          const payload = getCodeBlockPayload(String(node.id), node);
          const out: Record<string, unknown> = { content: payload.content };
          if (payload.language !== undefined) out.language = payload.language;
          if (payload.fontSize !== undefined) out.fontSize = payload.fontSize;
          if (payload.showLineNumbers !== undefined) {
            out.showLineNumbers = payload.showLineNumbers;
          }
          return out;
        },
        deserialize(data, context): Partial<NodeRecord> {
          const content = typeof data.content === "string" ? data.content : "";
          const language = typeof data.language === "string" ? data.language : undefined;
          const fontSize = typeof data.fontSize === "number" ? data.fontSize : undefined;
          const showLineNumbers =
            typeof data.showLineNumbers === "boolean" ? data.showLineNumbers : undefined;
          const payload: CodeBlockPayload = {
            content,
            ...(language !== undefined ? { language } : {}),
            ...(fontSize !== undefined ? { fontSize } : {}),
            ...(showLineNumbers !== undefined ? { showLineNumbers } : {}),
          };
          if (context?.nodeId !== undefined) {
            setCodeBlockPayload(context.nodeId, payload);
          }
          const nodeData: Record<string, unknown> = { content };
          if (language !== undefined) nodeData.language = language;
          if (fontSize !== undefined) nodeData.fontSize = fontSize;
          if (showLineNumbers !== undefined) nodeData.showLineNumbers = showLineNumbers;
          return { data: nodeData };
        },
      },
    },
  };
}
