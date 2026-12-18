/**
 * Document_Serializer — composes common fields plus adapter-owned payload slices.
 */

import type { ConnectorRegistry, NodeRegistry } from "../plugins";
import { pruneOrphanGroups } from "../selection/groupIndex";
import { DEFAULT_NODE_LABEL } from "../store";
import type {
  ConnectorRecord,
  DiagramDefaults,
  DiagramDocument,
  DiagramLabel,
  DocumentMetaBlock,
  EndpointRef,
  GroupMemberRef,
  NodeRecord,
  SelectionGroupRecord,
  ShapeStyle,
  SharedFromMeta,
} from "../types";
import {
  asConnectorId,
  asDocumentId,
  asGroupId,
  asNodeId,
  coerceConnectorCrossingMode,
  coerceLabelHorizontalAlign,
  coerceLabelVerticalAlign,
  FALLBACK_DIAGRAM_DEFAULTS,
} from "../types";
import { freeEndpoint, portEndpoint } from "../geometry/endpoints";
import { UnknownTypeError } from "./errors";

export interface SerializedNode {
  readonly id: string;
  readonly type: string;
  readonly bounds: NodeRecord["bounds"];
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly zIndex: number;
  readonly style: ShapeStyle;
  readonly label?: DiagramLabel;
  /** Adapter slice; may be omitted on older/partial remote bodies. */
  readonly payload?: Record<string, unknown>;
}

export interface SerializedConnector {
  readonly id: string;
  readonly type: string;
  readonly source: ConnectorRecord["source"];
  readonly target: ConnectorRecord["target"];
  readonly routing: ConnectorRecord["routing"];
  readonly waypoints: ConnectorRecord["waypoints"];
  readonly zIndex?: number;
  readonly style: ConnectorRecord["style"];
  readonly arrowStart?: ConnectorRecord["arrowStart"];
  readonly arrowEnd?: ConnectorRecord["arrowEnd"];
  readonly label?: DiagramLabel;
  /** Adapter slice; may be omitted on older/partial remote bodies. */
  readonly payload?: Record<string, unknown>;
}

export type SerializedDiagramDocument = Omit<DiagramDocument, "id" | "nodes" | "connectors"> & {
  readonly id: string;
  readonly nodes: readonly SerializedNode[];
  readonly connectors: readonly SerializedConnector[];
};

export class DocumentSerializer {
  constructor(
    private readonly nodeRegistry: NodeRegistry,
    private readonly connectorRegistry: ConnectorRegistry,
  ) {}

  serialize(doc: DiagramDocument): SerializedDiagramDocument {
    const base = {
      id: doc.id,
      name: doc.name,
      version: doc.version,
      viewport: { ...doc.viewport },
      grid: { ...doc.grid },
      nodes: doc.nodes.map((node) => this.serializeNode(node)),
      connectors: doc.connectors.map((connector) => this.serializeConnector(connector)),
    };
    const meta = this.serializeMeta(doc.meta);
    const groups = doc.groups;
    return {
      ...base,
      ...(doc.defaults === undefined ? {} : { defaults: { ...doc.defaults } }),
      ...(doc.customColors === undefined || doc.customColors.length === 0
        ? {}
        : { customColors: [...doc.customColors] }),
      ...(meta === undefined ? {} : { meta }),
      ...(groups === undefined || groups.length === 0
        ? {}
        : { groups: groups.map((group) => this.serializeGroup(group)) }),
    };
  }

  deserialize(data: SerializedDiagramDocument): DiagramDocument {
    const defaults =
      data.defaults === undefined
        ? undefined
        : this.normalizeDefaults({ ...FALLBACK_DIAGRAM_DEFAULTS, ...data.defaults });
    const customColors =
      data.customColors === undefined || data.customColors.length === 0
        ? undefined
        : [...data.customColors];
    const meta = this.deserializeMeta(data.meta);
    // Defensive: coerce nodes/connectors from object-map to array in case a
    // WASM-exported document was persisted without prior normalization.
    const rawNodes = Array.isArray(data.nodes)
      ? data.nodes
      : data.nodes != null && typeof data.nodes === "object"
        ? (Object.values(data.nodes) as readonly SerializedNode[])
        : [];
    const rawConnectors = Array.isArray(data.connectors)
      ? data.connectors
      : data.connectors != null && typeof data.connectors === "object"
        ? (Object.values(data.connectors) as readonly SerializedConnector[])
        : [];
    const nodes = rawNodes.map((node) => this.deserializeNode(node, defaults));
    const connectors = rawConnectors.map((connector) =>
      this.deserializeConnector(connector, defaults),
    );
    const groups = this.deserializeGroups(data.groups, nodes, connectors);
    return {
      id: asDocumentId(data.id),
      name: data.name,
      version: data.version,
      viewport: { ...data.viewport },
      grid: {
        gridUnitPx: data.grid.gridUnitPx,
        snapEnabled: data.grid.snapEnabled ?? true,
      },
      ...(defaults === undefined ? {} : { defaults }),
      ...(customColors === undefined ? {} : { customColors }),
      ...(meta === undefined ? {} : { meta }),
      ...(groups.length === 0 ? {} : { groups }),
      nodes,
      connectors,
    };
  }

  private serializeGroup(group: SelectionGroupRecord): SelectionGroupRecord {
    return {
      id: group.id,
      memberRefs: group.memberRefs.map((ref) => ({ ...ref })),
      ...(group.locked === undefined ? {} : { locked: group.locked }),
      ...(group.createdByLock === undefined ? {} : { createdByLock: group.createdByLock }),
      ...(group.templateInstance === undefined
        ? {}
        : { templateInstance: group.templateInstance }),
    };
  }

  /**
   * Load groups: dangling refs pruned; unlocked user groups with &lt; 2 valid
   * members dropped. Locked groups may retain a single member (lock exception).
   * Legacy documents without `groups` → [].
   */
  private deserializeGroups(
    raw: DiagramDocument["groups"] | undefined,
    nodes: readonly NodeRecord[],
    connectors: readonly ConnectorRecord[],
  ): SelectionGroupRecord[] {
    if (raw === undefined || raw.length === 0) return [];
    const parsed: SelectionGroupRecord[] = [];
    for (const entry of raw) {
      const group = this.parseGroupRecord(entry);
      if (group !== undefined) parsed.push(group);
    }
    return pruneOrphanGroups(parsed, nodes, connectors, (group) =>
      group.locked === true ? 1 : 2,
    );
  }

  private parseGroupRecord(raw: unknown): SelectionGroupRecord | undefined {
    if (raw === null || typeof raw !== "object") return undefined;
    const value = raw as {
      readonly id?: unknown;
      readonly memberRefs?: unknown;
      readonly locked?: unknown;
      readonly createdByLock?: unknown;
      readonly templateInstance?: unknown;
    };
    if (typeof value.id !== "string" || !Array.isArray(value.memberRefs)) return undefined;
    const memberRefs: GroupMemberRef[] = [];
    for (const ref of value.memberRefs) {
      const parsed = this.parseMemberRef(ref);
      if (parsed !== undefined) memberRefs.push(parsed);
    }
    return {
      id: asGroupId(value.id),
      memberRefs,
      ...(value.locked === true ? { locked: true } : {}),
      ...(value.createdByLock === true
        ? { createdByLock: true }
        : value.createdByLock === false
          ? { createdByLock: false }
          : {}),
      ...(value.templateInstance === true ? { templateInstance: true } : {}),
    };
  }

  private parseMemberRef(raw: unknown): GroupMemberRef | undefined {
    if (raw === null || typeof raw !== "object") return undefined;
    const value = raw as { readonly kind?: unknown; readonly id?: unknown };
    if (typeof value.id !== "string") return undefined;
    if (value.kind === "node") return { kind: "node", id: asNodeId(value.id) };
    if (value.kind === "connector") return { kind: "connector", id: asConnectorId(value.id) };
    if (value.kind === "group") return { kind: "group", id: asGroupId(value.id) };
    return undefined;
  }

  private serializeMeta(meta: DocumentMetaBlock | undefined): DocumentMetaBlock | undefined {
    if (meta === undefined) return undefined;
    const sharedFrom =
      meta.sharedFrom !== undefined ? this.cloneSharedFrom(meta.sharedFrom) : undefined;
    const sessionId = this.normalizeSessionId(meta.sessionId);
    const description = this.normalizeDescription(meta.description);
    const tags = this.normalizeTags(meta.tags);
    const next: DocumentMetaBlock = {
      ...(sharedFrom !== undefined ? { sharedFrom } : {}),
      ...(sessionId !== undefined ? { sessionId } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(tags !== undefined ? { tags } : {}),
    };
    return Object.keys(next).length === 0 ? undefined : next;
  }

  private deserializeMeta(meta: DocumentMetaBlock | undefined): DocumentMetaBlock | undefined {
    if (meta === undefined || typeof meta !== "object") return undefined;
    const sharedFrom = this.deserializeSharedFrom(
      (meta as { readonly sharedFrom?: unknown }).sharedFrom,
    );
    const sessionId = this.normalizeSessionId(
      (meta as { readonly sessionId?: unknown }).sessionId,
    );
    const description = this.normalizeDescription(
      (meta as { readonly description?: unknown }).description,
    );
    const tags = this.normalizeTags((meta as { readonly tags?: unknown }).tags);
    const next: DocumentMetaBlock = {
      ...(sharedFrom !== undefined ? { sharedFrom } : {}),
      ...(sessionId !== undefined ? { sessionId } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(tags !== undefined ? { tags } : {}),
    };
    return Object.keys(next).length === 0 ? undefined : next;
  }

  private normalizeDescription(raw: unknown): string | undefined {
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  private normalizeTags(raw: unknown): readonly string[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const tags = raw
      .filter((tag): tag is string => typeof tag === "string")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
    return tags.length > 0 ? tags : undefined;
  }

  /** Session_Id well-formedness (same charset/length as collab Session_Token). */
  private normalizeSessionId(raw: unknown): string | undefined {
    if (typeof raw !== "string" || raw.length === 0) return undefined;
    if (!/^[A-Za-z0-9_-]{22}$/.test(raw)) return undefined;
    return raw;
  }

  private deserializeSharedFrom(raw: unknown): SharedFromMeta | undefined {
    if (raw === undefined || raw === null || typeof raw !== "object") return undefined;
    const value = raw as {
      readonly hostDocumentId?: unknown;
      readonly joinedAt?: unknown;
      readonly sessionFingerprint?: unknown;
    };
    if (
      typeof value.hostDocumentId !== "string" ||
      typeof value.joinedAt !== "string" ||
      typeof value.sessionFingerprint !== "string"
    ) {
      return undefined;
    }
    return {
      hostDocumentId: asDocumentId(value.hostDocumentId),
      joinedAt: value.joinedAt,
      sessionFingerprint: value.sessionFingerprint,
    };
  }

  private cloneSharedFrom(sharedFrom: SharedFromMeta): SharedFromMeta {
    return {
      hostDocumentId: sharedFrom.hostDocumentId,
      joinedAt: sharedFrom.joinedAt,
      sessionFingerprint: sharedFrom.sessionFingerprint,
    };
  }

  private normalizeDefaults(defaults: DiagramDefaults): DiagramDefaults {
    const rawCrossing = (defaults as { readonly connectorCrossing?: unknown })
      .connectorCrossing;
    const { connectorCrossing: _drop, ...rest } = defaults as DiagramDefaults & {
      readonly connectorCrossing?: unknown;
    };
    const connectorCrossing = coerceConnectorCrossingMode(rawCrossing);
    return connectorCrossing === undefined
      ? (rest as DiagramDefaults)
      : { ...(rest as DiagramDefaults), connectorCrossing };
  }

  private normalizeLabel(label: DiagramLabel, defaults?: DiagramDefaults): DiagramLabel {
    const fallback = defaults ?? FALLBACK_DIAGRAM_DEFAULTS;
    const raw = label as DiagramLabel & {
      readonly align?: unknown;
      readonly verticalAlign?: unknown;
    };
    const align = coerceLabelHorizontalAlign(raw.align);
    const verticalAlign = coerceLabelVerticalAlign(raw.verticalAlign);

    const { align: _dropAlign, verticalAlign: _dropV, ...base } = raw;
    let next: DiagramLabel = {
      ...base,
      ...(align === undefined ? {} : { align }),
      ...(verticalAlign === undefined ? {} : { verticalAlign }),
    };

    if (next.fontSize === undefined) {
      next = { ...next, fontSize: fallback.labelFontSize };
    }
    if (next.fontFamily === undefined) {
      next = { ...next, fontFamily: fallback.labelFontFamily };
    }
    if (next.fontWeight === undefined) {
      next = { ...next, fontWeight: fallback.labelFontWeight };
    }
    if (next.color === undefined) {
      next = { ...next, color: fallback.labelColor };
    }
    return next;
  }

  private serializeNode(node: NodeRecord): SerializedNode {
    const def = this.nodeRegistry.get(node.type);
    if (def === undefined) {
      throw new UnknownTypeError(node.type);
    }
    const base = {
      id: node.id,
      type: node.type,
      bounds: { ...node.bounds },
      rotation: node.rotation,
      scaleX: node.scaleX,
      scaleY: node.scaleY,
      zIndex: node.zIndex,
      style: { ...node.style },
      payload: def.renderers.json.serialize(node),
    };
    return node.label.text.length === 0 &&
      node.label.align === undefined &&
      node.label.verticalAlign === undefined &&
      node.label.offset === undefined &&
      node.label.fontSize === undefined &&
      node.label.fontFamily === undefined &&
      node.label.fontWeight === undefined &&
      node.label.verticalAdjust === undefined &&
      node.label.color === undefined &&
      node.label.opacity === undefined
      ? base
      : { ...base, label: { ...node.label } };
  }

  private deserializeNode(data: SerializedNode, defaults?: DiagramDefaults): NodeRecord {
    const def = this.nodeRegistry.get(data.type);
    if (def === undefined) {
      throw new UnknownTypeError(data.type);
    }
    const partial = def.renderers.json.deserialize(data.payload ?? {}, {
      nodeId: data.id,
    });
    const rawLabel = partial.label ?? data.label ?? DEFAULT_NODE_LABEL;
    const label = this.normalizeLabel(rawLabel, defaults);
    return {
      id: asNodeId(data.id),
      type: data.type,
      bounds: partial.bounds ?? { ...data.bounds },
      rotation: data.rotation ?? 0,
      scaleX: data.scaleX ?? 1,
      scaleY: data.scaleY ?? 1,
      zIndex: data.zIndex,
      style: partial.style ?? { ...data.style },
      label,
      ...(partial.data !== undefined ? { data: partial.data } : {}),
    };
  }

  private serializeConnector(connector: ConnectorRecord): SerializedConnector {
    const def = this.connectorRegistry.get(connector.type);
    if (def === undefined) {
      throw new UnknownTypeError(connector.type);
    }
    const base: SerializedConnector = {
      id: connector.id,
      type: connector.type,
      source: { ...connector.source },
      target: { ...connector.target },
      routing: connector.routing,
      waypoints: connector.waypoints.map((p) => ({ ...p })),
      zIndex: connector.zIndex,
      style: { ...connector.style },
      payload: def.renderers.json.serialize(connector),
    };
    const withArrows: SerializedConnector = {
      ...base,
      ...(connector.arrowStart === undefined ? {} : { arrowStart: connector.arrowStart }),
      ...(connector.arrowEnd === undefined ? {} : { arrowEnd: connector.arrowEnd }),
    };
    return connector.label === undefined
      ? withArrows
      : { ...withArrows, label: { ...connector.label } };
  }

  private deserializeConnector(data: SerializedConnector, defaults?: DiagramDefaults): ConnectorRecord {
    const def = this.connectorRegistry.get(data.type);
    if (def === undefined) {
      throw new UnknownTypeError(data.type);
    }
    const partial = def.renderers.json.deserialize(data.payload ?? {});
    const base: ConnectorRecord = {
      id: asConnectorId(data.id),
      type: data.type,
      source: partial.source ?? deserializeEndpoint(data.source),
      target: partial.target ?? deserializeEndpoint(data.target),
      routing: partial.routing ?? data.routing,
      waypoints: partial.waypoints ?? data.waypoints.map((p) => ({ ...p })),
      zIndex: data.zIndex ?? 0,
      style: partial.style ?? { ...data.style },
    };
    const arrowStart = partial.arrowStart ?? data.arrowStart;
    const arrowEnd = partial.arrowEnd ?? data.arrowEnd;
    const rawLabel = partial.label ?? data.label;
    const label = rawLabel === undefined ? undefined : this.normalizeLabel(rawLabel, defaults);
    const withArrows: ConnectorRecord = {
      ...base,
      ...(arrowStart === undefined ? {} : { arrowStart }),
      ...(arrowEnd === undefined ? {} : { arrowEnd }),
    };
    return label === undefined ? withArrows : { ...withArrows, label };
  }
}

/** Migrate legacy `{ nodeId, portId? }` and accept free/port kinds. */
export function deserializeEndpoint(raw: unknown): EndpointRef {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("connector endpoint must be an object");
  }
  const value = raw as Record<string, unknown>;
  if (value.kind === "free") {
    const position = value.position;
    if (typeof position !== "object" || position === null) {
      throw new Error("free endpoint requires position");
    }
    const point = position as Record<string, unknown>;
    if (typeof point.x !== "number" || typeof point.y !== "number") {
      throw new Error("free endpoint position requires numeric x/y");
    }
    return freeEndpoint({ x: point.x, y: point.y });
  }
  if (value.kind === "port" || value.kind === undefined) {
    if (typeof value.nodeId !== "string") {
      throw new Error("port endpoint requires nodeId");
    }
    const portId = typeof value.portId === "string" ? value.portId : undefined;
    return portEndpoint(asNodeId(value.nodeId), portId);
  }
  throw new Error(`unknown endpoint kind: ${String(value.kind)}`);
}

/** Deep equality for round-trip tests (JSON-friendly documents). */
export function documentsDeepEqual(a: DiagramDocument, b: DiagramDocument): boolean {
  return JSON.stringify(stripTransientMeta(a)) === JSON.stringify(stripTransientMeta(b));
}

/** Remove transient client-only metadata that is not serialized. */
function stripTransientMeta(doc: DiagramDocument): DiagramDocument {
  if (doc.meta?.localSequence === undefined) return doc;
  const { localSequence: _, ...restMeta } = doc.meta;
  const meta = Object.keys(restMeta).length === 0 ? undefined : restMeta;
  return { ...doc, meta } as DiagramDocument;
}
