/**
 * Diagram_Engine — orchestrates the store, command history, plugin host, gesture
 * session, selection, and active render backend.
 *
 * Command routing (design "DiagramEngine — command routing"):
 *   execute(command): skip when the command is a no-op; otherwise reduce →
 *     invertBatch → commitBatch under `local` → batch history entry, then emit
 *     `history:changed`. Commands must implement `reduce`.
 *   undo()/redo(): pop the stack, revert/apply (batch entries commit inverse/
 *     forward only — no re-reduce), and emit `history:changed`. The store
 *     re-emits the same document event types on the reverse path, so renderers
 *     never need history awareness.
 *
 * Viewport, selection, and render-backend changes never call `execute` and never
 * touch the history stacks (Requirement 11.9).
 */

import { boundingBoxOfPoints, computeEffectiveGridUnit, getTransformedCorners, type SnapGuide } from "../geometry";
import {
  DiagramEventBus,
  DocumentEventRouter,
  type ConnectPreviewState,
  type DocumentEventSink,
  type EventOrigin,
  type IDiagramEventBus,
  type LabelEditTarget,
} from "../events";
import { commitBatch, invertBatch } from "../events";
import { applyRemoteRpc } from "../events/applyRemoteRpc";
import { debugEvent } from "../events/eventDebug";
import {
  connectorAdded,
  connectorRemoved,
  eventBatch,
  nodeAdded,
  nodeRemoved,
} from "../events/eventPatches";
import {
  BatchHistoryCommand,
  CommandHistory,
  createBatchHistoryCommand,
  isReduceCommand,
  isSelectionMutatingCommand,
  type ExecutionCommand,
  type ICommandHistory,
  type ReduceCommand,
} from "../history";
import { PluginHost } from "../plugins";
import {
  DocumentStore,
  createEmptyDocument,
  type IDocumentStore,
} from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  DocumentId,
  EndpointRef,
  GridSettings,
  NodeId,
  NodeRecord,
  Point,
  RenderBackendKind,
  Rect,
  SharedFromMeta,
} from "../types";
import type { DocumentMeta, TemplateSyncPort } from "../persistence";
import { DocumentSerializer } from "../persistence";
import { createNoopPersistencePort, type PersistencePort } from "../persistence";
import { createDelegatingSlot, type DelegatingSlot } from "../registry/delegatingSlot";
import type { SerializedDiagramDocument } from "../persistence";
import { GestureSession, type GestureKind, type IGestureSession } from "../viewport/gesture";
import type { DiagramPlugin } from "../plugins";
import type { IDiagramEngine, PlacementPreview, SelectionState, ConnectorAuthoringDefaults } from "./types";
import { NodeIndex, type INodeIndex } from "../index/NodeIndex";
import { ConnectorIndex, type IConnectorIndex } from "../index/ConnectorIndex";
import { SpatialIndex, type ISpatialIndex, type SpatialEntry } from "../index/SpatialIndex";
import { buildRoutingContext } from "../render";

const EMPTY_SELECTION: SelectionState = { nodeIds: [], connectorIds: [], groupIds: [] };

/** True when two placement previews share the same snap pose (ignore dry-run node ids). */
function placementPreviewUnchanged(
  previous: PlacementPreview | null,
  next: PlacementPreview | null,
): boolean {
  if (previous === next) return true;
  if (previous === null || next === null) return false;
  if (previous.snapped !== next.snapped) return false;
  const a = previous.rect;
  const b = next.rect;
  if (a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) {
    return false;
  }
  const prevType = previous.node?.type;
  const nextType = next.node?.type;
  if (prevType !== undefined && nextType !== undefined && prevType !== nextType) {
    return false;
  }
  return true;
}

/** Shallow equality: length + each guide's kind / axis / position. */
function snapGuidesUnchanged(
  previous: readonly SnapGuide[] | null,
  next: readonly SnapGuide[] | null,
): boolean {
  if (previous === next) return true;
  if (previous === null || next === null) return false;
  if (previous.length !== next.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    const a = previous[i]!;
    const b = next[i]!;
    if (a.kind !== b.kind || a.axis !== b.axis || a.position !== b.position) {
      return false;
    }
  }
  return true;
}

const DEFAULT_CONNECTOR_AUTHORING_DEFAULTS: ConnectorAuthoringDefaults = {
  routing: "bezier",
  arrowEnd: "triangle",
  arrowStart: "none",
};

export interface DiagramEngineOptions {
  readonly document?: DiagramDocument;
  readonly eventBus?: IDiagramEventBus;
  readonly pluginHost?: PluginHost;
  readonly commandHistory?: ICommandHistory;
  readonly maxHistoryDepth?: number;
  readonly initialRenderBackendKind?: RenderBackendKind;
  /** App-wide template catalog port (defaults to unbound / null). */
  readonly templateCatalog?: TemplateSyncPort | null;
}

export class DiagramEngine implements IDiagramEngine {
  readonly documentStore: IDocumentStore;
  readonly eventBus: IDiagramEventBus;
  readonly pluginHost: PluginHost;
  readonly commandHistory: ICommandHistory;
  readonly gestureSession: IGestureSession;
  readonly templateCatalog: TemplateSyncPort | null;
  readonly persistence: PersistencePort;
  private readonly persistenceSlot: DelegatingSlot<PersistencePort>;

  private readonly eventRouter: DocumentEventRouter;
  private selection: SelectionState = EMPTY_SELECTION;
  private renderBackendKind: RenderBackendKind;
  private readonly serializer: DocumentSerializer;
  private connectPreviewReader: () => ConnectPreviewState | null = () => null;
  private placementPreview: PlacementPreview | null = null;
  private snapGuides: readonly SnapGuide[] | null = null;
  private dragPerimeter: Rect | null = null;
  private labelEditTarget: LabelEditTarget | null = null;
  private codeBlockEditTarget: NodeId | null = null;
  private connectorAuthoringDefaults: ConnectorAuthoringDefaults = DEFAULT_CONNECTOR_AUTHORING_DEFAULTS;
  private hoveredNodeId: NodeId | null = null;
  private hoverPointerWorld: Point | null = null;
  private marqueeRect: Rect | null = null;
  private stickyMultiSelect = false;
  private readonly nodeIndex: INodeIndex = new NodeIndex();
  private readonly connectorIndex: IConnectorIndex = new ConnectorIndex();
  private readonly spatialIndex: ISpatialIndex = new SpatialIndex();

  constructor(options: DiagramEngineOptions = {}) {
    this.eventBus = options.eventBus ?? new DiagramEventBus();
    this.documentStore = new DocumentStore(options.document ?? createEmptyDocument(), {
      eventBus: this.eventBus,
      nodeIndex: this.nodeIndex,
      connectorIndex: this.connectorIndex,
    });
    this.commandHistory =
      options.commandHistory ??
      new CommandHistory(
        options.maxHistoryDepth === undefined ? {} : { maxDepth: options.maxHistoryDepth },
      );
    this.gestureSession = new GestureSession(
      this.documentStore,
      (command) => this.execute(command),
      (kind, targetId) => {
        this.eventBus.emit("gesture:preview", { kind, targetId });
      },
    );
    this.pluginHost = options.pluginHost ?? new PluginHost();
    this.pluginHost.attachEngine(this);
    this.templateCatalog = options.templateCatalog ?? null;
    this.eventRouter = new DocumentEventRouter({
      eventBus: this.eventBus,
      documentStore: this.documentStore,
    });
    this.renderBackendKind = options.initialRenderBackendKind ?? "svg";
    this.serializer = new DocumentSerializer(
      this.pluginHost.nodeRegistry,
      this.pluginHost.connectorRegistry,
    );
    this.wireIndexes();
    this.wireSpatialIndex();
    // Rebuild all indexes whenever a document is loaded (covers persistence
    // plugin path which emits document:loaded without calling engine.activateDocument).
    this.eventBus.on("document:loaded", () => {
      const doc = this.documentStore.getDocument();
      this.nodeIndex.rebuild(doc.nodes);
      this.connectorIndex.rebuild(doc.connectors);
      this.rebuildSpatialIndex(doc);
    });
    // Rebuild indexes from the initial document.
    const initialDoc = this.documentStore.getDocument();
    this.nodeIndex.rebuild(initialDoc.nodes);
    this.connectorIndex.rebuild(initialDoc.connectors);
    this.rebuildSpatialIndex(initialDoc);
    this.persistenceSlot = createDelegatingSlot(() => createNoopPersistencePort(this));
    this.persistence = this.persistenceSlot.surface;
  }

  execute(command: ExecutionCommand): void {
    if (command.isNoOp?.(this.documentStore) === true) {
      return;
    }
    if (!isReduceCommand(command)) {
      throw new Error(
        `DiagramEngine.execute: command '${command.kind}' must implement reduce()`,
      );
    }
    this.executeReduce(command);
    if (isSelectionMutatingCommand(command)) {
      this.setSelection(command.nextSelection);
    }
    this.emitHistoryChanged();
  }

  /** Reduce → invert → adapter sync → commit under local → batch history. */
  private executeReduce(command: ReduceCommand): void {
    const before = this.documentStore.getDocument();
    const forward = command.reduce(before);
    const inverse = invertBatch(before, forward);
    this.withOrigin("local", () => {
      command.syncAdapterEffects?.("forward");
      debugEvent(`execute reduce ${command.kind}`, {
        label: command.label,
        patches: forward.patches.map((patch) => patch.type),
      });
      commitBatch(this.documentStore, forward);
    });
    this.commandHistory.execute(createBatchHistoryCommand(command, forward, inverse));
  }

  undo(): void {
    const command = this.commandHistory.undo();
    if (command === null) return;
    debugEvent(`undo ${command.kind}`, { label: command.label });
    command.revert(this.documentStore);
    if (isSelectionMutatingCommand(command)) {
      this.setSelection(command.previousSelection);
    }
    this.emitHistoryChanged();
  }

  redo(): void {
    const command = this.commandHistory.redo();
    if (command === null) return;
    debugEvent(`redo ${command.kind}`, { label: command.label });
    command.apply(this.documentStore);
    if (isSelectionMutatingCommand(command)) {
      this.setSelection(command.nextSelection);
    }
    this.emitHistoryChanged();
  }

  canUndo(): boolean {
    return this.commandHistory.canUndo();
  }

  canRedo(): boolean {
    return this.commandHistory.canRedo();
  }

  /** Clear the undo/redo history (called after a document is loaded). */
  clearHistory(): void {
    this.commandHistory.clear();
    this.emitHistoryChanged();
  }

  beginGesture(kind: GestureKind, targetId: NodeId | ConnectorId, index?: number): void {
    this.gestureSession.begin(kind, targetId, index);
    this.eventBus.emit("gesture:preview", { kind, targetId });
  }

  commitGesture(command: ExecutionCommand | null): void {
    this.gestureSession.commit(command);
  }

  cancelGesture(): void {
    this.gestureSession.cancel();
  }

  getSelection(): SelectionState {
    return this.selection;
  }

  setSelection(selection: SelectionState): void {
    this.selection = selection;
    this.eventBus.emit("selection:changed", {
      nodeIds: selection.nodeIds,
      connectorIds: selection.connectorIds,
      groupIds: selection.groupIds,
    });
  }

  getRenderBackendKind(): RenderBackendKind {
    return this.renderBackendKind;
  }

  setRenderBackendKind(kind: RenderBackendKind): void {
    if (kind === this.renderBackendKind) return;
    this.renderBackendKind = kind;
    this.eventBus.emit("renderBackend:changed", { kind });
  }

  /** Register the connect-drag preview reader (set by the connectors plugin). */
  setConnectPreviewReader(reader: () => ConnectPreviewState | null): void {
    this.connectPreviewReader = reader;
  }

  /** Read the current connect-drag preview (defaults to `null` when unset). */
  getConnectPreview(): ConnectPreviewState | null {
    return this.connectPreviewReader();
  }

  /**
   * Set (or clear with `null`) the transient placement preview and emit
   * `placementPreview:changed` so the surface controller repaints without
   * mutating the document. No-ops when the snapped rect / type are unchanged
   * so drag-over does not rebuild the scene on every pointer tick.
   * Clearing the preview also clears snap guides.
   */
  setPlacementPreview(preview: PlacementPreview | null): void {
    if (preview === null) {
      this.setSnapGuides(null);
    }
    if (placementPreviewUnchanged(this.placementPreview, preview)) return;
    this.placementPreview = preview;
    this.eventBus.emit("placementPreview:changed", { preview });
  }

  /** Read the current placement preview (defaults to `null` when unset). */
  getPlacementPreview(): PlacementPreview | null {
    return this.placementPreview;
  }

  /**
   * Set (or clear with `null`) ephemeral snap guides and emit
   * `snapGuides:changed`. No-ops when content is unchanged (length + each
   * guide's kind / axis / position).
   */
  setSnapGuides(guides: readonly SnapGuide[] | null): void {
    if (snapGuidesUnchanged(this.snapGuides, guides)) return;
    this.snapGuides = guides;
    this.eventBus.emit("snapGuides:changed", { guides });
  }

  /** Read the current snap guides (defaults to `null` when unset). */
  getSnapGuides(): readonly SnapGuide[] | null {
    return this.snapGuides;
  }

  /** Set (or clear) the subject AABB for perimeter guides during drag. */
  setDragPerimeter(rect: Rect | null): void {
    this.dragPerimeter = rect;
  }

  /** Read the current drag perimeter rect. */
  getDragPerimeter(): Rect | null {
    return this.dragPerimeter;
  }

  setLabelEditTarget(target: LabelEditTarget | null): void {
    this.labelEditTarget = target;
    this.eventBus.emit("labelEdit:changed", { target });
  }

  getLabelEditTarget(): LabelEditTarget | null {
    return this.labelEditTarget;
  }

  setCodeBlockEditTarget(nodeId: NodeId | null): void {
    this.codeBlockEditTarget = nodeId;
    this.eventBus.emit("codeBlockEdit:changed", { nodeId });
  }

  getCodeBlockEditTarget(): NodeId | null {
    return this.codeBlockEditTarget;
  }

  /** Replace grid settings on the document store (emits `grid:changed`). */
  updateGrid(grid: GridSettings): void {
    this.documentStore.updateGrid(grid);
    if (!grid.snapEnabled) {
      this.setSnapGuides(null);
    }
  }

  /** Toggle grid snapping while preserving the current `gridUnitPx`. */
  setGridSnapEnabled(enabled: boolean): void {
    const current = this.documentStore.getDocument().grid;
    if (current.snapEnabled === enabled) return;
    this.updateGrid({ ...current, snapEnabled: enabled });
  }

  /** Zoom-adaptive grid spacing for interactive snap and display. */
  getEffectiveGridUnit(): number {
    const doc = this.documentStore.getDocument();
    return computeEffectiveGridUnit(doc.grid.gridUnitPx, doc.viewport.zoom);
  }

  getConnectorAuthoringDefaults(): ConnectorAuthoringDefaults {
    return this.connectorAuthoringDefaults;
  }

  setConnectorAuthoringDefaults(
    patch: Partial<Pick<ConnectorAuthoringDefaults, "routing" | "arrowEnd" | "arrowStart">>,
  ): void {
    const next: ConnectorAuthoringDefaults = {
      ...this.connectorAuthoringDefaults,
      ...patch,
    };
    if (
      next.routing === this.connectorAuthoringDefaults.routing &&
      next.arrowEnd === this.connectorAuthoringDefaults.arrowEnd &&
      next.arrowStart === this.connectorAuthoringDefaults.arrowStart
    ) {
      return;
    }
    this.connectorAuthoringDefaults = next;
    this.eventBus.emit("connectorDefaults:changed", { defaults: next });
  }

  getHoveredNodeId(): NodeId | null {
    return this.hoveredNodeId;
  }

  setHoveredNodeId(nodeId: NodeId | null): void {
    this.hoveredNodeId = nodeId;
  }

  getHoverPointerWorld(): Point | null {
    return this.hoverPointerWorld;
  }

  setHoverPointerWorld(pointerWorld: Point | null): void {
    this.hoverPointerWorld = pointerWorld;
  }

  getStickyMultiSelect(): boolean {
    return this.stickyMultiSelect;
  }

  setStickyMultiSelect(enabled: boolean): void {
    this.stickyMultiSelect = enabled;
  }

  getMarqueeRect(): Rect | null {
    return this.marqueeRect;
  }

  setMarqueeRect(rect: Rect | null): void {
    if (
      rect === this.marqueeRect ||
      (rect !== null &&
        this.marqueeRect !== null &&
        rect.x === this.marqueeRect.x &&
        rect.y === this.marqueeRect.y &&
        rect.width === this.marqueeRect.width &&
        rect.height === this.marqueeRect.height)
    ) {
      return;
    }
    this.marqueeRect = rect;
    this.eventBus.emit("marquee:changed", { rect });
  }

  getNodeIndex(): INodeIndex {
    return this.nodeIndex;
  }

  getConnectorIndex(): IConnectorIndex {
    return this.connectorIndex;
  }

  getSpatialIndex(): ISpatialIndex {
    return this.spatialIndex;
  }

  /** Install a plugin (threads a PluginContext with this engine into `install`). */
  registerPlugin(plugin: DiagramPlugin): void {
    this.pluginHost.register(plugin);
  }

  /** Set by the persistence plugin at install time. */
  setPersistence(port: PersistencePort): void {
    this.persistenceSlot.register(port);
  }

  isPersistencePluginRegistered(): boolean {
    return !this.persistenceSlot.isDefault();
  }

  registerEventSink(sink: DocumentEventSink): () => void {
    return this.eventRouter.register(sink);
  }

  unregisterEventSink(sinkId: string): void {
    this.eventRouter.unregister(sinkId);
  }

  withOrigin<T>(origin: EventOrigin, fn: () => T): T {
    return this.eventRouter.withOrigin(origin, fn);
  }

  applyRemoteRpc(
    method: "document.sync" | "diagram.notify",
    params: unknown,
  ): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
    // Snapshot before for remote-delete detection.
    const before = this.documentStore.getDocument();
    const result = applyRemoteRpc(this, method, params);
    // Full document sync replaces the entire document — rebuild indexes so
    // remotely-added shapes are selectable via hit-testing.
    if (method === "document.sync" && result.ok) {
      const doc = this.documentStore.getDocument();
      this.eventBus.emit("document:loaded", { documentId: doc.id });
      // Push undoable entries for nodes/connectors removed by the remote peer
      // so local user can Ctrl+Z to recover them.
      this.recordRemoteDeletes(before, doc);
    }
    return result;
  }

  /**
   * Detect nodes/connectors that disappeared in a remote document.sync and
   * push a synthetic undo entry for each removal so the local user can revert.
   */
  private recordRemoteDeletes(
    before: Readonly<DiagramDocument>,
    after: Readonly<DiagramDocument>,
  ): void {
    const afterNodeIds = new Set(after.nodes.map((n) => n.id));
    const afterConnectorIds = new Set(after.connectors.map((c) => c.id));

    const removedNodes = before.nodes.filter((n) => !afterNodeIds.has(n.id));
    const removedConnectors = before.connectors.filter((c) => !afterConnectorIds.has(c.id));

    if (removedNodes.length === 0 && removedConnectors.length === 0) return;

    // Build forward (delete) and inverse (re-add) batches.
    const forwardPatches = [
      ...removedNodes.map((n) => nodeRemoved(n.id)),
      ...removedConnectors.map((c) => connectorRemoved(c.id)),
    ];
    const inversePatches = [
      ...removedNodes.map((n) => nodeAdded(n)),
      ...removedConnectors.map((c) => connectorAdded(c)),
    ];

    const command = new BatchHistoryCommand({
      kind: "removeNode",
      label: "Remote delete",
      forward: eventBatch(forwardPatches),
      inverse: eventBatch(inversePatches),
    });
    this.commandHistory.execute(command);
    this.emitHistoryChanged();
  }

  /** Persist the current document through the active {@link PersistencePort}. */
  async saveDocument(): Promise<void> {
    await this.persistence.save();
  }

  /** Create a new empty document, persist it, and make it active. */
  async createDocument(options?: { name?: string }): Promise<void> {
    await this.persistence.create(options);
  }

  /** Delete a stored document. Throws if the id is the currently loaded document. */
  async deleteDocument(id: DocumentId): Promise<void> {
    await this.persistence.delete(id);
  }

  /** True when the document has no nodes and no connectors (in-memory or from storage). */
  async isDocumentEmpty(id: DocumentId): Promise<boolean> {
    return this.persistence.isDocumentEmpty(id);
  }

  /** Rename the active document and schedule autosave when storage supports it. */
  renameDocument(name: string): void {
    this.persistence.rename(name);
  }

  /** Update description/tags for a document by id. */
  async updateDocumentMeta(
    id: DocumentId,
    patch: { readonly description?: string; readonly tags?: readonly string[] },
  ): Promise<void> {
    await this.persistence.updateMeta(id, patch);
  }

  /** Upsert a stored document without activating it (remote library hydrate). */
  async upsertStoredDocument(doc: DiagramDocument): Promise<void> {
    await this.persistence.upsertStoredDocument(doc);
  }

  /** Import serialized document data as a new persisted document and load it. */
  async importDocument(
    data: SerializedDiagramDocument | string,
    _options?: { asNew?: true },
  ): Promise<void> {
    await this.persistence.import(data, _options);
  }

  /**
   * Guest join: reuse an existing local entry for the same session (dedup) or
   * mint a new local id for the remote snapshot.
   */
  async adoptGuestSharedCopy(
    remote: DiagramDocument,
    options: {
      readonly sessionId: string;
      readonly sharedFrom: SharedFromMeta;
    },
  ): Promise<void> {
    await this.persistence.adoptSharedCopy(remote, options);
  }

  /** Await any in-flight autosave and flush a pending debounced save immediately. */
  async flushAutosave(): Promise<void> {
    await this.persistence.flush();
  }

  /** Load a document by id, replace in-memory state, and clear history. */
  async loadDocument(id: DocumentId): Promise<void> {
    await this.persistence.load(id);
  }

  /** List stored document metadata. */
  async listDocuments(): Promise<readonly DocumentMeta[]> {
    return this.persistence.list();
  }

  /** Expose the serializer for round-trip validation in tests. */
  getDocumentSerializer(): DocumentSerializer {
    return this.serializer;
  }

  /** Subscribe indexes to incremental mutation events. */
  private wireIndexes(): void {
    this.eventBus.on("node:added", ({ nodeId }) => {
      const node = this.documentStore.getDocument().nodes.find((n) => n.id === nodeId);
      if (node !== undefined) {
        this.nodeIndex.add(node);
      }
    });
    this.eventBus.on("node:removed", ({ nodeId }) => {
      this.nodeIndex.remove(nodeId);
    });
    this.eventBus.on("connector:added", ({ connectorId }) => {
      const connector = this.documentStore
        .getDocument()
        .connectors.find((c) => c.id === connectorId);
      if (connector !== undefined) {
        this.connectorIndex.add(connector);
      }
    });
    this.eventBus.on("connector:removed", ({ connectorId }) => {
      this.connectorIndex.remove(connectorId);
    });

    // Rebuild indexes when a document is loaded through any path (including
    // the persistence plugin which has its own activateDocument).
    this.eventBus.on("document:loaded", () => {
      const doc = this.documentStore.getDocument();
      this.nodeIndex.rebuild(doc.nodes);
      this.connectorIndex.rebuild(doc.connectors);
      this.rebuildSpatialIndex(doc);
    });
  }

  /** Subscribe the spatial index to node/connector mutation events. */
  private wireSpatialIndex(): void {
    this.eventBus.on("node:added", ({ nodeId }) => {
      const node = this.documentStore.getDocument().nodes.find((n) => n.id === nodeId);
      if (node !== undefined) {
        this.spatialIndex.upsert(spatialEntryFromNode(node));
      }
    });

    this.eventBus.on("node:removed", ({ nodeId }) => {
      this.spatialIndex.remove(nodeId);
    });

    this.eventBus.on("node:moved", ({ nodeId }) => {
      const node = this.documentStore.getDocument().nodes.find((n) => n.id === nodeId);
      if (node !== undefined) {
        this.spatialIndex.upsert(spatialEntryFromNode(node));
      }
      // Recompute spatial entries for connectors attached to this node
      this.upsertConnectorsAttachedToNode(nodeId);
    });

    this.eventBus.on("node:rotated", ({ nodeId }) => {
      const node = this.documentStore.getDocument().nodes.find((n) => n.id === nodeId);
      if (node !== undefined) {
        this.spatialIndex.upsert(spatialEntryFromNode(node));
      }
    });

    this.eventBus.on("node:scaled", ({ nodeId }) => {
      const node = this.documentStore.getDocument().nodes.find((n) => n.id === nodeId);
      if (node !== undefined) {
        this.spatialIndex.upsert(spatialEntryFromNode(node));
      }
    });

    this.eventBus.on("connector:added", ({ connectorId }) => {
      const connector = this.documentStore
        .getDocument()
        .connectors.find((c) => c.id === connectorId);
      if (connector !== undefined) {
        this.spatialIndex.upsert(this.spatialEntryFromConnector(connector));
      }
    });

    this.eventBus.on("connector:removed", ({ connectorId }) => {
      this.spatialIndex.remove(connectorId);
    });

    this.eventBus.on("connector:waypoint:added", ({ connectorId }) => {
      this.upsertConnectorSpatial(connectorId);
    });

    this.eventBus.on("connector:waypoint:moved", ({ connectorId }) => {
      this.upsertConnectorSpatial(connectorId);
    });

    this.eventBus.on("connector:waypoint:removed", ({ connectorId }) => {
      this.upsertConnectorSpatial(connectorId);
    });

    this.eventBus.on("connector:endpoint:changed", ({ connectorId }) => {
      this.upsertConnectorSpatial(connectorId);
    });
  }

  /** Re-upsert a connector's spatial entry from the current document state. */
  private upsertConnectorSpatial(connectorId: ConnectorId): void {
    const connector = this.documentStore
      .getDocument()
      .connectors.find((c) => c.id === connectorId);
    if (connector !== undefined) {
      this.spatialIndex.upsert(this.spatialEntryFromConnector(connector));
    }
  }

  /** Recompute spatial entries for all connectors attached to a given node. */
  private upsertConnectorsAttachedToNode(nodeId: NodeId): void {
    const doc = this.documentStore.getDocument();
    for (const connector of doc.connectors) {
      const srcAttached = connector.source.kind === "port" && connector.source.nodeId === nodeId;
      const tgtAttached = connector.target.kind === "port" && connector.target.nodeId === nodeId;
      if (srcAttached || tgtAttached) {
        this.spatialIndex.upsert(this.spatialEntryFromConnector(connector));
      }
    }
  }

  /** Compute a SpatialEntry AABB from a ConnectorRecord's endpoints + waypoints. */
  private spatialEntryFromConnector(connector: ConnectorRecord): SpatialEntry {
    // Compute the actual rendered path for a tight AABB, with fixed padding
    // for hit tolerance. Falls back to endpoint/waypoint AABB if path
    // computation fails (missing registry entry or routing context).
    const pathPoints = this.computeConnectorPathPoints(connector);
    if (pathPoints !== null && pathPoints.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pathPoints) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      // Fixed padding on each side for hit tolerance
      const padding = 20;
      return {
        id: connector.id,
        kind: "connector",
        minX: minX - padding,
        minY: minY - padding,
        maxX: maxX + padding,
        maxY: maxY + padding,
      };
    }

    // Fallback: endpoint/waypoint AABB with padding
    const points = this.collectConnectorPoints(connector);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (!isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 0;
      maxY = 0;
    }
    const padding = 20;
    return {
      id: connector.id,
      kind: "connector",
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding,
    };
  }

  /** Compute the rendered path points for a connector, or null if unavailable. */
  private computeConnectorPathPoints(connector: ConnectorRecord): readonly Point[] | null {
    const def = this.pluginHost.connectorRegistry.get(connector.type);
    if (def === undefined) return null;
    const doc = this.documentStore.getDocument();
    const routing = buildRoutingContext(doc, this.pluginHost.nodeRegistry, connector);
    if (routing === null) return null;
    try {
      const path = def.computePath(routing);
      return path.points;
    } catch {
      return null;
    }
  }

  /** Gather world-space points (endpoint positions + waypoints) for AABB computation. */
  private collectConnectorPoints(connector: ConnectorRecord): Point[] {
    const points: Point[] = [];
    points.push(this.resolveEndpointPosition(connector.source));
    points.push(this.resolveEndpointPosition(connector.target));
    for (const wp of connector.waypoints) {
      points.push(wp);
    }
    return points;
  }

  /** Resolve an endpoint to a world-space position (center of node for port endpoints). */
  private resolveEndpointPosition(endpoint: EndpointRef): Point {
    if (endpoint.kind === "free") {
      return endpoint.position;
    }
    // Port endpoint — use center of the attached node's bounds.
    const node = this.nodeIndex.get(endpoint.nodeId);
    if (node !== undefined) {
      return {
        x: node.bounds.x + node.bounds.width / 2,
        y: node.bounds.y + node.bounds.height / 2,
      };
    }
    // Node not found (edge case during removal sequences); return origin.
    return { x: 0, y: 0 };
  }

  /** Rebuild the spatial index from all nodes and connectors in a document. */
  private rebuildSpatialIndex(doc: DiagramDocument): void {
    const entries: SpatialEntry[] = [];
    for (const node of doc.nodes) {
      entries.push(spatialEntryFromNode(node));
    }
    for (const connector of doc.connectors) {
      entries.push(this.spatialEntryFromConnector(connector));
    }
    this.spatialIndex.rebuild(entries);
  }

  private emitHistoryChanged(): void {
    this.eventBus.emit("history:changed", {
      canUndo: this.commandHistory.canUndo(),
      canRedo: this.commandHistory.canRedo(),
      pastCount: this.commandHistory.pastCount,
    });
  }
}

/** Create a SpatialEntry from a NodeRecord's bounding box. */
function spatialEntryFromNode(node: NodeRecord): SpatialEntry {
  const aabb = boundingBoxOfPoints(getTransformedCorners(node));
  return {
    id: node.id,
    kind: "node",
    minX: aabb.x,
    minY: aabb.y,
    maxX: aabb.x + aabb.width,
    maxY: aabb.y + aabb.height,
  };
}
