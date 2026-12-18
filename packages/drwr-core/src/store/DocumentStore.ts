/**
 * In-memory read projection for the current Diagram_Document.
 *
 * DocumentStore is a **pure read projection** — it holds the in-memory snapshot
 * and emits events, but mutations are owned by the WASM Doc_Engine via the Op
 * path. After Ops are applied in WASM, `doc_export_json` → `replaceDocument()`
 * writes the new snapshot and bus events trigger React re-render.
 *
 * Legacy mutation methods (`addNode`, `removeNode`, `updateNode`,
 * `updateConnector`, etc.) are retained temporarily for internal engine use
 * (gesture previews, commitBatch writeback) but are deprecated for external
 * callers. All new writes must go through the Op path (emit Ops via
 * Op_Buffer → WASM → replaceDocument).
 *
 * Mutations are immutable-style: each operation replaces the affected array (and
 * node/connector object) rather than mutating in place, then emits the matching
 * event on the optional Diagram_Event_Bus (Requirement 2.4). Rotation is
 * normalized to `[0, 360)` and scale factors are clamped on `updateNode`
 * (Requirements 2.8, 2.9). Base_Bounds `width`/`height` are never mutated by
 * scale updates.
 */

import { MAX_NODE_SCALE, MIN_NODE_SCALE } from "../config";
import type { IDiagramEventBus } from "../events";
import { normalizeAngle, pointsEqual } from "../geometry";
import { endpointRefsEqual } from "../geometry/endpoints";
import { pruneOrphanGroups } from "../selection/groupIndex";
import { effectiveDiagramDefaults, normalizeDocumentCustomColors } from "../types";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDefaults,
  DiagramDocument,
  DiagramLabel,
  DocumentMetaBlock,
  GridSettings,
  GroupId,
  NodeId,
  NodeRecord,
  Point,
  SelectionGroupRecord,
  ViewportState,
} from "../types";
import { asConnectorId, asGroupId, asNodeId } from "../types";

export interface DocumentStoreOptions {
  readonly eventBus?: IDiagramEventBus;
  readonly minScale?: number;
  readonly maxScale?: number;
  /** Optional O(1) node index for hot-path lookups (injected by DiagramEngine). */
  readonly nodeIndex?: DocumentStoreNodeIndex;
  /** Optional O(1) connector index for hot-path lookups (injected by DiagramEngine). */
  readonly connectorIndex?: DocumentStoreConnectorIndex;
}

/**
 * Minimal node-index contract used by DocumentStore for O(1) lookups and
 * keeping the index consistent after in-place mutations.
 */
export interface DocumentStoreNodeIndex {
  get(id: NodeId): NodeRecord | undefined;
  /** Update the cached record after a mutation. */
  update(id: NodeId, node: NodeRecord): void;
}

/**
 * Minimal connector-index contract used by DocumentStore for O(1) lookups and
 * keeping the index consistent after in-place mutations.
 */
export interface DocumentStoreConnectorIndex {
  get(id: ConnectorId): ConnectorRecord | undefined;
  /** Update the cached record after a mutation. */
  update(id: ConnectorId, connector: ConnectorRecord): void;
}

/** One entry for {@link IDocumentStore.updateNodes}. */
export interface NodeUpdate {
  readonly id: NodeId;
  readonly patch: Partial<NodeRecord>;
}

/**
 * Read-only projection of the document store.
 *
 * External consumers should program against this interface. The document is
 * mutated exclusively through the Op path (WASM Doc_Engine → `doc_export_json`
 * → `replaceDocument()`). Direct write methods exist only for internal engine
 * use (gesture previews, batch commit) and are exposed on the full
 * {@link IDocumentStore} interface — which is marked `@internal`.
 */
export interface IDocumentStoreReader {
  /** Return the current in-memory document snapshot. */
  getDocument(): Readonly<DiagramDocument>;

  /**
   * Replace the entire document snapshot.
   * This is the canonical write entry-point called by WASM writeback after
   * `doc_export_json`. It is also used by GestureSession.cancel() to restore
   * the pre-gesture snapshot.
   */
  replaceDocument(doc: DiagramDocument): void;

  /** Read a group by ID. */
  getGroup(id: GroupId): SelectionGroupRecord | undefined;

  /** Generate a unique node ID. */
  createNodeId(): NodeId;
  /** Generate a unique connector ID. */
  createConnectorId(): ConnectorId;
  /** Generate a unique group ID. */
  createGroupId(): GroupId;
}

/**
 * Full mutable document store interface.
 *
 * @internal — Engine internals (gesture previews, commitBatch, event adapter)
 * use these write methods for live feedback and atomic batch application.
 * **All external writes must go through the Op path.** These methods will be
 * removed once all internal callers are migrated to Op-based mutations.
 *
 * @deprecated Direct mutation methods (`addNode`, `removeNode`, `updateNode`,
 * `updateConnector`, etc.) are deprecated for external use. Emit Ops via the
 * Op_Buffer instead; the WASM Doc_Engine applies them and calls
 * `replaceDocument()` on writeback.
 */
export interface IDocumentStore extends IDocumentStoreReader {
  /**
   * @deprecated Use Op path (insert Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  addNode(node: NodeRecord): void;
  /**
   * @deprecated Use Op path (delete Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  removeNode(id: NodeId): void;
  /**
   * @deprecated Use Op path (set Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  updateNode(id: NodeId, patch: Partial<NodeRecord>): void;
  /**
   * Apply many node patches with a single nodes-array rewrite.
   * Still emits per-node change events (moved/rotated/scaled/…) for each
   * updated id so existing listeners keep working.
   *
   * @deprecated Use Op path (set Ops) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  updateNodes(updates: readonly NodeUpdate[]): void;

  /**
   * @deprecated Use Op path (insert Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  addConnector(connector: ConnectorRecord): void;
  /**
   * @deprecated Use Op path (delete Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  removeConnector(id: ConnectorId): void;
  /**
   * @deprecated Use Op path (set Op) instead. Retained for internal
   * engine use (gesture preview, commitBatch).
   * @internal
   */
  updateConnector(id: ConnectorId, patch: Partial<ConnectorRecord>): void;

  addGroup(group: SelectionGroupRecord): void;
  removeGroup(id: GroupId): void;
  updateGroup(id: GroupId, patch: Partial<SelectionGroupRecord>): void;
  /** Drop dangling memberRefs; remove groups with no remaining members. */
  pruneEmptyGroups(): void;

  updateViewport(viewport: ViewportState): void;
  updateGrid(grid: GridSettings): void;
  updateDefaults(defaults: DiagramDefaults): void;
  updateCustomColors(customColors: readonly string[]): void;
  updateDocumentName(name: string): void;
  updateDocumentMeta(meta: DocumentMetaBlock | undefined): void;
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

function rectsEqual(a: NodeRecord["bounds"], b: NodeRecord["bounds"]): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export class DocumentStore implements IDocumentStore {
  private doc: DiagramDocument;
  private readonly eventBus: IDiagramEventBus | undefined;
  private readonly minScale: number;
  private readonly maxScale: number;
  private readonly nodeIndex: DocumentStoreNodeIndex | undefined;
  private readonly connectorIndex: DocumentStoreConnectorIndex | undefined;
  private nodeSeq = 0;
  private connectorSeq = 0;
  private groupSeq = 0;

  constructor(initial: DiagramDocument, options: DocumentStoreOptions = {}) {
    this.doc = initial;
    this.eventBus = options.eventBus;
    this.minScale = options.minScale ?? MIN_NODE_SCALE;
    this.maxScale = options.maxScale ?? MAX_NODE_SCALE;
    this.nodeIndex = options.nodeIndex;
    this.connectorIndex = options.connectorIndex;
  }

  getDocument(): Readonly<DiagramDocument> {
    return this.doc;
  }

  replaceDocument(doc: DiagramDocument): void {
    this.doc = doc;
  }

  createNodeId(): NodeId {
    let id: string;
    do {
      this.nodeSeq += 1;
      id = `node-${this.nodeSeq}-${randomSuffix()}`;
    } while (this.findNode(asNodeId(id)) !== undefined);
    return asNodeId(id);
  }

  createConnectorId(): ConnectorId {
    let id: string;
    do {
      this.connectorSeq += 1;
      id = `connector-${this.connectorSeq}-${randomSuffix()}`;
    } while (this.findConnector(asConnectorId(id)) !== undefined);
    return asConnectorId(id);
  }

  createGroupId(): GroupId {
    let id: string;
    do {
      this.groupSeq += 1;
      id = `group-${this.groupSeq}-${randomSuffix()}`;
    } while (this.findGroup(asGroupId(id)) !== undefined);
    return asGroupId(id);
  }

  addNode(node: NodeRecord): void {
    if (this.findNode(node.id) !== undefined) {
      throw new Error(`addNode failed: a node with id '${node.id}' already exists in the document`);
    }
    const normalized: NodeRecord = {
      ...node,
      label: this.normalizeNodeLabel(node.label),
      rotation: normalizeAngle(node.rotation),
      scaleX: this.clampScale(node.scaleX),
      scaleY: this.clampScale(node.scaleY),
    };
    this.doc = { ...this.doc, nodes: [...this.doc.nodes, normalized] };
    this.eventBus?.emit("node:added", { nodeId: normalized.id });
  }

  removeNode(id: NodeId): void {
    const existing = this.requireNode(id, "removeNode");
    this.doc = {
      ...this.doc,
      nodes: this.doc.nodes.filter((node) => node.id !== existing.id),
    };
    this.eventBus?.emit("node:removed", { nodeId: id });
    this.pruneEmptyGroups();
  }

  updateNode(id: NodeId, patch: Partial<NodeRecord>): void {
    this.applyNodeUpdates([{ id, patch }], "updateNode");
  }

  updateNodes(updates: readonly NodeUpdate[]): void {
    this.applyNodeUpdates(updates, "updateNodes");
  }

  addConnector(connector: ConnectorRecord): void {
    if (this.findConnector(connector.id) !== undefined) {
      throw new Error(
        `addConnector failed: a connector with id '${connector.id}' already exists in the document`,
      );
    }
    this.doc = { ...this.doc, connectors: [...this.doc.connectors, connector] };
    this.eventBus?.emit("connector:added", { connectorId: connector.id });
  }

  removeConnector(id: ConnectorId): void {
    const existing = this.requireConnector(id, "removeConnector");
    this.doc = {
      ...this.doc,
      connectors: this.doc.connectors.filter((connector) => connector.id !== existing.id),
    };
    this.eventBus?.emit("connector:removed", { connectorId: id });
    this.pruneEmptyGroups();
  }

  updateConnector(id: ConnectorId, patch: Partial<ConnectorRecord>): void {
    const previous = this.requireConnector(id, "updateConnector");
    const next: ConnectorRecord = { ...previous, ...patch };
    this.doc = {
      ...this.doc,
      connectors: this.doc.connectors.map((connector) => (connector.id === id ? next : connector)),
    };
    // Keep connector index in sync with mutated record.
    if (this.connectorIndex !== undefined) {
      this.connectorIndex.update(id, next);
    }
    this.emitConnectorChanges(previous, next, patch);
  }

  getGroup(id: GroupId): SelectionGroupRecord | undefined {
    return this.findGroup(id);
  }

  addGroup(group: SelectionGroupRecord): void {
    if (this.findGroup(group.id) !== undefined) {
      throw new Error(`addGroup failed: a group with id '${group.id}' already exists in the document`);
    }
    const groups = [...(this.doc.groups ?? []), group];
    this.doc = { ...this.doc, groups };
  }

  removeGroup(id: GroupId): void {
    this.requireGroup(id, "removeGroup");
    const remaining = (this.doc.groups ?? []).filter((group) => group.id !== id);
    this.doc =
      remaining.length === 0
        ? omitGroups(this.doc)
        : { ...this.doc, groups: remaining };
  }

  updateGroup(id: GroupId, patch: Partial<SelectionGroupRecord>): void {
    const previous = this.requireGroup(id, "updateGroup");
    const next: SelectionGroupRecord = { ...previous, ...patch, id: previous.id };
    this.doc = {
      ...this.doc,
      groups: (this.doc.groups ?? []).map((group) => (group.id === id ? next : group)),
    };
  }

  pruneEmptyGroups(): void {
    const groups = this.doc.groups;
    if (groups === undefined || groups.length === 0) return;

    // Runtime: keep groups with ≥1 valid member (lock may use one-member groups).
    const pruned = pruneOrphanGroups(groups, this.doc.nodes, this.doc.connectors, 1);
    if (groupsEqual(groups, pruned)) return;
    this.doc = pruned.length === 0 ? omitGroups(this.doc) : { ...this.doc, groups: pruned };
  }

  updateViewport(viewport: ViewportState): void {
    this.doc = { ...this.doc, viewport };
    this.eventBus?.emit("viewport:changed", {
      panX: viewport.panX,
      panY: viewport.panY,
      zoom: viewport.zoom,
    });
  }

  updateGrid(grid: GridSettings): void {
    this.doc = { ...this.doc, grid };
    this.eventBus?.emit("grid:changed", { ...grid });
  }

  updateDefaults(defaults: DiagramDefaults): void {
    const previous = effectiveDiagramDefaults(this.doc);
    this.doc = { ...this.doc, defaults: { ...defaults } };
    this.eventBus?.emit("document:defaultsChanged", { previous, next: defaults });
  }

  updateCustomColors(customColors: readonly string[]): void {
    const previous = this.doc.customColors ?? [];
    const next = normalizeDocumentCustomColors(customColors);
    if (next.length === 0) {
      const { customColors: _removed, ...rest } = this.doc;
      this.doc = rest;
    } else {
      this.doc = { ...this.doc, customColors: next };
    }
    this.eventBus?.emit("document:customColorsChanged", { previous, next });
  }

  updateDocumentName(name: string): void {
    const documentId = this.doc.id;
    this.doc = { ...this.doc, name };
    this.eventBus?.emit("document:renamed", { documentId, name });
  }

  updateDocumentMeta(meta: DocumentMetaBlock | undefined): void {
    if (meta === undefined || Object.keys(meta).length === 0) {
      const { meta: _removed, ...rest } = this.doc;
      this.doc = rest;
      return;
    }
    this.doc = { ...this.doc, meta };
  }

  private applyNodeUpdates(updates: readonly NodeUpdate[], operation: string): void {
    if (updates.length === 0) return;

    // Last patch wins when the same id appears more than once.
    const patchById = new Map<NodeId, Partial<NodeRecord>>();
    for (const update of updates) {
      const existing = patchById.get(update.id);
      patchById.set(
        update.id,
        existing === undefined ? update.patch : { ...existing, ...update.patch },
      );
    }

    const changes: Array<{ readonly previous: NodeRecord; readonly next: NodeRecord }> = [];
    for (const [id, patch] of patchById) {
      const previous = this.requireNode(id, operation);
      changes.push({ previous, next: this.applyNodePatch(previous, patch) });
    }

    const nextById = new Map(changes.map((change) => [change.next.id, change.next]));
    this.doc = {
      ...this.doc,
      nodes: this.doc.nodes.map((node) => nextById.get(node.id) ?? node),
    };
    // Keep node index in sync with mutated records.
    if (this.nodeIndex !== undefined) {
      for (const { next } of changes) {
        this.nodeIndex.update(next.id, next);
      }
    }
    for (const { previous, next } of changes) {
      this.emitNodeChanges(previous, next);
    }
  }

  private applyNodePatch(previous: NodeRecord, patch: Partial<NodeRecord>): NodeRecord {
    const next: NodeRecord = { ...previous, ...patch };
    if (patch.rotation !== undefined) {
      next.rotation = normalizeAngle(patch.rotation);
    }
    if (patch.scaleX !== undefined) {
      next.scaleX = this.clampScale(patch.scaleX);
    }
    if (patch.scaleY !== undefined) {
      next.scaleY = this.clampScale(patch.scaleY);
    }
    return next;
  }

  private emitNodeChanges(previous: NodeRecord, next: NodeRecord): void {
    const bus = this.eventBus;
    if (!bus) return;
    if (!rectsEqual(previous.bounds, next.bounds)) {
      bus.emit("node:moved", {
        nodeId: next.id,
        previousBounds: previous.bounds,
        newBounds: next.bounds,
      });
    }
    if (previous.rotation !== next.rotation) {
      bus.emit("node:rotated", {
        nodeId: next.id,
        previousRotation: previous.rotation,
        newRotation: next.rotation,
      });
    }
    if (previous.scaleX !== next.scaleX || previous.scaleY !== next.scaleY) {
      bus.emit("node:scaled", {
        nodeId: next.id,
        previousScaleX: previous.scaleX,
        previousScaleY: previous.scaleY,
        newScaleX: next.scaleX,
        newScaleY: next.scaleY,
      });
    }
    if (previous.zIndex !== next.zIndex) {
      bus.emit("node:zChanged", {
        nodeId: next.id,
        previousZIndex: previous.zIndex,
        newZIndex: next.zIndex,
      });
    }
    if (patchTouchesStyle(previous, next)) {
      bus.emit("node:styled", { nodeId: next.id });
    }
  }

  private emitConnectorChanges(
    previous: ConnectorRecord,
    next: ConnectorRecord,
    patch: Partial<ConnectorRecord>,
  ): void {
    const bus = this.eventBus;
    if (!bus) return;

    if (patch.routing !== undefined && patch.routing !== previous.routing) {
      bus.emit("connector:routingChanged", {
        connectorId: next.id,
        previousRouting: previous.routing,
        newRouting: next.routing,
      });
    }

    if (patch.source !== undefined && !endpointRefsEqual(previous.source, next.source)) {
      bus.emit("connector:endpoint:changed", {
        connectorId: next.id,
        role: "source",
        previousEndpoint: previous.source,
        newEndpoint: next.source,
      });
    }

    if (patch.target !== undefined && !endpointRefsEqual(previous.target, next.target)) {
      bus.emit("connector:endpoint:changed", {
        connectorId: next.id,
        role: "target",
        previousEndpoint: previous.target,
        newEndpoint: next.target,
      });
    }

    if (patch.waypoints !== undefined) {
      const index = firstWaypointDiffIndex(previous.waypoints, next.waypoints);
      if (next.waypoints.length > previous.waypoints.length) {
        bus.emit("connector:waypoint:added", { connectorId: next.id, index });
      } else if (next.waypoints.length < previous.waypoints.length) {
        bus.emit("connector:waypoint:removed", { connectorId: next.id, index });
      } else if (index < next.waypoints.length) {
        bus.emit("connector:waypoint:moved", { connectorId: next.id, index });
      }
    }

    if (previous.zIndex !== next.zIndex) {
      bus.emit("connector:zChanged", {
        connectorId: next.id,
        previousZIndex: previous.zIndex,
        newZIndex: next.zIndex,
      });
    }

    if (
      previous.style !== next.style ||
      previous.arrowStart !== next.arrowStart ||
      previous.arrowEnd !== next.arrowEnd ||
      previous.label !== next.label
    ) {
      bus.emit("connector:styled", { connectorId: next.id });
    }
  }

  private normalizeNodeLabel(label: DiagramLabel): DiagramLabel {
    const defaults = effectiveDiagramDefaults(this.doc);
    let next = label;
    if (next.fontSize === undefined) {
      next = { ...next, fontSize: defaults.labelFontSize };
    }
    if (next.fontFamily === undefined) {
      next = { ...next, fontFamily: defaults.labelFontFamily };
    }
    if (next.fontWeight === undefined) {
      next = { ...next, fontWeight: defaults.labelFontWeight };
    }
    if (next.color === undefined) {
      next = { ...next, color: defaults.labelColor };
    }
    return next;
  }

  private clampScale(value: number): number {
    return Math.min(this.maxScale, Math.max(this.minScale, value));
  }

  private findNode(id: NodeId): NodeRecord | undefined {
    if (this.nodeIndex !== undefined) {
      const indexed = this.nodeIndex.get(id);
      if (indexed !== undefined) {
        return indexed;
      }
    }
    return this.doc.nodes.find((node) => node.id === id);
  }

  private findConnector(id: ConnectorId): ConnectorRecord | undefined {
    if (this.connectorIndex !== undefined) {
      const indexed = this.connectorIndex.get(id);
      if (indexed !== undefined) {
        return indexed;
      }
    }
    return this.doc.connectors.find((connector) => connector.id === id);
  }

  private findGroup(id: GroupId): SelectionGroupRecord | undefined {
    return (this.doc.groups ?? []).find((group) => group.id === id);
  }

  private requireNode(id: NodeId, operation: string): NodeRecord {
    const node = this.findNode(id);
    if (node === undefined) {
      throw new Error(`${operation} failed: no node with id '${id}' exists in the document`);
    }
    return node;
  }

  private requireConnector(id: ConnectorId, operation: string): ConnectorRecord {
    const connector = this.findConnector(id);
    if (connector === undefined) {
      throw new Error(`${operation} failed: no connector with id '${id}' exists in the document`);
    }
    return connector;
  }

  private requireGroup(id: GroupId, operation: string): SelectionGroupRecord {
    const group = this.findGroup(id);
    if (group === undefined) {
      throw new Error(`${operation} failed: no group with id '${id}' exists in the document`);
    }
    return group;
  }
}

function omitGroups(doc: DiagramDocument): DiagramDocument {
  const { groups: _removed, ...rest } = doc;
  return rest;
}

function groupsEqual(
  a: readonly SelectionGroupRecord[],
  b: readonly SelectionGroupRecord[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function patchTouchesStyle(previous: NodeRecord, next: NodeRecord): boolean {
  return (
    previous.style !== next.style ||
    previous.label !== next.label ||
    previous.data !== next.data
  );
}

/** First index at which two waypoint arrays differ (or the shorter length). */
function firstWaypointDiffIndex(a: readonly Point[], b: readonly Point[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (!pointsEqual(a[i] as Point, b[i] as Point)) return i;
  }
  return len;
}
