/**
 * The Diagram_Document aggregate plus viewport and grid settings.
 */

import type { DocumentId } from "./ids";
import type { ConnectorRecord, NodeRecord, SelectionGroupRecord } from "./records";

/** Max custom colour swatches stored on a document. */
export const MAX_DOCUMENT_CUSTOM_COLORS = 8;

/** Crossing treatment for connector–connector intersections. Omit ⇒ `"none"`. */
export type ConnectorCrossingMode = "none" | "jump" | "gap";

const CONNECTOR_CROSSING_MODES: ReadonlySet<string> = new Set([
  "none",
  "jump",
  "gap",
]);

/** Coerce a raw value to a valid mode; unknown → `"none"`; missing → `undefined`. */
export function coerceConnectorCrossingMode(
  value: unknown,
): ConnectorCrossingMode | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string" && CONNECTOR_CROSSING_MODES.has(value)) {
    return value as ConnectorCrossingMode;
  }
  return "none";
}

/** Document-wide visual defaults (world units). */
export interface DiagramDefaults {
  /** CSS color for new node fills. */
  readonly fill: string;
  /** CSS color for new node/connector strokes. */
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly labelFontSize: number;
  /** CSS font-family for node/connector label text. */
  readonly labelFontFamily: string;
  /** CSS numeric font-weight for node/connector label text. */
  readonly labelFontWeight: number;
  /** CSS color for node/connector label text. */
  readonly labelColor: string;
  /** Crossing treatment for connector–connector intersections. Omit ⇒ `"none"`. */
  readonly connectorCrossing?: ConnectorCrossingMode;
}

export const FALLBACK_DIAGRAM_DEFAULTS: DiagramDefaults = {
  fill: "#e4e4e7",
  stroke: "#171717",
  strokeWidth: 1,
  labelFontSize: 12,
  labelFontFamily: "sans-serif",
  labelFontWeight: 400,
  labelColor: "#111827",
};

/** Resolved defaults for a document (legacy docs without `defaults` use fallbacks). */
export function effectiveDiagramDefaults(
  doc: Pick<DiagramDocument, "defaults">,
): DiagramDefaults {
  return { ...FALLBACK_DIAGRAM_DEFAULTS, ...doc.defaults };
}

/** Effective connector crossing mode (omit / undefined ⇒ `"none"`). */
export function effectiveConnectorCrossing(
  doc: Pick<DiagramDocument, "defaults">,
): ConnectorCrossingMode {
  return effectiveDiagramDefaults(doc).connectorCrossing ?? "none";
}

function expandShortHex(hex3: string): string {
  return `#${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}${hex3[3]}${hex3[3]}`;
}

/** Normalize and cap a custom-colour list for document storage. */
export function normalizeDocumentCustomColors(
  colors: readonly string[],
  max: number = MAX_DOCUMENT_CUSTOM_COLORS,
): readonly string[] {
  const out: string[] = [];
  for (const entry of colors) {
    const trimmed = entry.trim();
    const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
    const lower = withHash.toLowerCase();
    let normalized: string | null = null;
    if (/^#[0-9a-f]{3}$/.test(lower)) {
      normalized = expandShortHex(lower);
    } else if (/^#[0-9a-f]{6}$/.test(lower)) {
      normalized = lower;
    }
    if (normalized === null || out.includes(normalized)) continue;
    out.push(normalized);
    if (out.length >= max) break;
  }
  return out;
}

/** Custom colours on a document (empty when absent). */
const EMPTY_CUSTOM_COLORS: readonly string[] = [];

export function effectiveDocumentCustomColors(
  doc: Pick<DiagramDocument, "customColors">,
): readonly string[] {
  return doc.customColors === undefined
    ? EMPTY_CUSTOM_COLORS
    : normalizeDocumentCustomColors(doc.customColors);
}

/** Pan/zoom state persisted with the document. */
export interface ViewportState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

/** Grid configuration. */
export interface GridSettings {
  readonly gridUnitPx: number;
  readonly snapEnabled: boolean;
}

/**
 * Marker set on a guest's local copy after joining a shared session.
 * `sessionFingerprint` is a short token prefix — never the full Session_Token.
 */
export type SharedFromMeta = {
  readonly hostDocumentId: DocumentId;
  readonly joinedAt: string; // ISO-8601
  readonly sessionFingerprint: string;
};

/** Optional document-level metadata (collaboration and future markers). */
export interface DocumentMetaBlock {
  readonly sharedFrom?: SharedFromMeta;
  /**
   * Full Session_Id after first live open/bind — reopen pointer (bearer capability).
   * Distinct from `sharedFrom.sessionFingerprint`.
   */
  readonly sessionId?: string;
  /**
   * Local edit counter since last remote sync (decimal sub-version).
   * Effective version: `${version}.${localSequence}`.
   * Resets to 0 on sync. Not transmitted to server — client-local bookkeeping.
   */
  readonly localSequence?: number;
  /** Free-text description for library search; omit or empty when unset. */
  readonly description?: string;
  /** Short labels for library search; omit or empty when unset. */
  readonly tags?: readonly string[];
}

/** The full serializable diagram document (single source of truth for state). */
export interface DiagramDocument {
  readonly id: DocumentId;
  readonly name: string;
  readonly version: number;
  readonly viewport: ViewportState;
  readonly grid: GridSettings;
  readonly nodes: readonly NodeRecord[];
  readonly connectors: readonly ConnectorRecord[];
  /**
   * Persistent Selection_Groups. Absent in legacy JSON → treat as `[]`.
   * Membership lives on group records only; nodes/connectors stay first-class.
   */
  readonly groups?: readonly SelectionGroupRecord[];
  /** Absent in legacy JSON; loaders apply {@link FALLBACK_DIAGRAM_DEFAULTS}. */
  readonly defaults?: DiagramDefaults;
  /**
   * User custom colour swatches shared by all colour pickers on this diagram.
   * Absent in legacy JSON (treated as empty).
   */
  readonly customColors?: readonly string[];
  /** Absent in legacy JSON. May include `sharedFrom` and/or sticky `sessionId`. */
  readonly meta?: DocumentMetaBlock;
}
