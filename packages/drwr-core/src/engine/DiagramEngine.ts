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

import { DEFAULT_AUTOSAVE_DELAY_MS } from "../config";
import { boundingBoxOfPoints, computeEffectiveGridUnit, getTransformedCorners, type SnapGuide } from "../geometry";
import {
  DiagramEventBus,
  DocumentEventRouter,
  type ConnectPreviewState,
  type DiagramEventType,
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
  isDiagramDocumentEmpty,
  type IDocumentStore,
} from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  DocumentId,
  DocumentMetaBlock,
  EndpointRef,
  GridSettings,
  NodeId,
  NodeRecord,
  Point,
  RenderBackendKind,
  Rect,
  SharedFromMeta,
} from "../types";
import { asDocumentId } from "../types";
import type { DocumentMeta, IndexedDBRepository, TemplateSyncPort } from "../persistence";
import { CannotDeleteActiveDocumentError, DocumentSerializer } from "../persistence";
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

const AUTOSAVE_EVENTS: readonly DiagramEventType[] = [
  "node:added",
  "node:removed",
  "node:moved",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "node:styled",
  "connector:added",
  "connector:removed",
  "connector:styled",
  "connector:zChanged",
  "connector:routingChanged",
  "connector:waypoint:added",
  "connector:waypoint:moved",
  "connector:waypoint:removed",
  "viewport:changed",
  "grid:changed",
  "document:defaultsChanged",
  "document:customColorsChanged",
  "connector:endpoint:changed",
];

export interface DiagramEngineOptions {
  readonly document?: DiagramDocument;
  readonly eventBus?: IDiagramEventBus;
  readonly pluginHost?: PluginHost;
  readonly commandHistory?: ICommandHistory;
  readonly maxHistoryDepth?: number;
  readonly initialRenderBackendKind?: RenderBackendKind;
  readonly repository?: IndexedDBRepository;
  readonly autosaveDelayMs?: number;
  readonly enableAutosave?: boolean;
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
  private readonly repository: IndexedDBRepository | null;
  private readonly serializer: DocumentSerializer;
  private readonly autosaveDelayMs: number;
  private readonly enableAutosave: boolean;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveInFlight: Promise<void> | null = null;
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
    this.repository = options.repository ?? null;
    this.serializer = new DocumentSerializer(
      this.pluginHost.nodeRegistry,
      this.pluginHost.connectorRegistry,
    );
    this.autosaveDelayMs = options.autosaveDelayMs ?? DEFAULT_AUTOSAVE_DELAY_MS;
    this.enableAutosave = options.enableAutosave ?? this.repository !== null;
    if (this.enableAutosave && this.repository !== null) {
      this.wireAutosave();
    }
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

  /** Persist the current document via the configured repository. */
  async saveDocument(): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.save();
      return;
    }
    if (this.repository === null) {
      throw new Error("saveDocument failed: no IndexedDB repository is configured on this engine");
    }
    const doc = this.documentStore.getDocument();
    this.eventBus.emit("document:saveStarted", { documentId: doc.id });
    await this.repository.save(doc);
    this.eventBus.emit("document:saved", { documentId: doc.id });
  }

  /** Create a new empty document, persist it, and make it active. */
  async createDocument(options?: { name?: string }): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.create(options);
      return;
    }
    if (this.repository === null) {
      throw new Error("createDocument failed: no IndexedDB repository is configured on this engine");
    }
    const list = await this.repository.list();
    const baseName = options?.name ?? "Untitled";
    const name = disambiguateDocumentName(
      baseName,
      list.map((entry) => entry.name),
    );
    const doc = createEmptyDocument({ id: mintDocumentId(), name });
    await this.repository.save(doc);
    this.activateDocument(doc);
    await this.emitDocumentListChanged();
  }

  /** Delete a stored document. Throws if the id is the currently loaded document. */
  async deleteDocument(id: DocumentId): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.delete(id);
      return;
    }
    if (this.repository === null) {
      throw new Error("deleteDocument failed: no IndexedDB repository is configured on this engine");
    }
    if (id === this.documentStore.getDocument().id) {
      throw new CannotDeleteActiveDocumentError(id);
    }
    await this.repository.delete(id);
    await this.emitDocumentListChanged();
  }

  /** True when the document has no nodes and no connectors (in-memory or from repository). */
  async isDocumentEmpty(id: DocumentId): Promise<boolean> {
    if (this.isPersistencePluginRegistered()) {
      return this.persistence.isDocumentEmpty(id);
    }
    if (id === this.documentStore.getDocument().id) {
      return isDiagramDocumentEmpty(this.documentStore.getDocument());
    }
    if (this.repository === null) {
      throw new Error("isDocumentEmpty failed: no IndexedDB repository is configured on this engine");
    }
    const doc = await this.repository.load(id);
    return isDiagramDocumentEmpty(doc);
  }

  /** Rename the active document and schedule autosave. */
  renameDocument(name: string): void {
    if (this.isPersistencePluginRegistered()) {
      this.persistence.rename(name);
      return;
    }
    this.documentStore.updateDocumentName(name);
    this.scheduleAutosave();
  }

  /**
   * Update description/tags for a document by id. Active document updates the
   * in-memory store; other documents are patched in IndexedDB without switching.
   */
  async updateDocumentMeta(
    id: DocumentId,
    patch: { readonly description?: string; readonly tags?: readonly string[] },
  ): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.updateMeta(id, patch);
      return;
    }
    if (this.repository === null) {
      throw new Error(
        "updateDocumentMeta failed: no IndexedDB repository is configured on this engine",
      );
    }
    const hasDescription = Object.prototype.hasOwnProperty.call(patch, "description");
    const hasTags = Object.prototype.hasOwnProperty.call(patch, "tags");

    if (id === this.documentStore.getDocument().id) {
      const current = this.documentStore.getDocument().meta;
      const next = mergeDocumentMeta(current, {
        description: hasDescription
          ? normalizeMetaDescription(patch.description)
          : current?.description,
        tags: hasTags ? normalizeMetaTags(patch.tags) : current?.tags,
      });
      this.documentStore.updateDocumentMeta(next);
      await this.saveDocument();
      await this.emitDocumentListChanged();
      return;
    }

    const doc = await this.repository.load(id);
    const nextMeta = mergeDocumentMeta(doc.meta, {
      description: hasDescription
        ? normalizeMetaDescription(patch.description)
        : doc.meta?.description,
      tags: hasTags ? normalizeMetaTags(patch.tags) : doc.meta?.tags,
    });
    let nextDoc: DiagramDocument;
    if (nextMeta === undefined) {
      const { meta: _m, ...rest } = doc;
      nextDoc = rest;
    } else {
      nextDoc = { ...doc, meta: nextMeta };
    }
    await this.repository.save(nextDoc);
    await this.emitDocumentListChanged();
  }

  /**
   * Upsert a document into IndexedDB without activating it (remote library hydrate).
   */
  async upsertStoredDocument(doc: DiagramDocument): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.upsertStoredDocument(doc);
      return;
    }
    if (this.repository === null) {
      throw new Error(
        "upsertStoredDocument failed: no IndexedDB repository is configured on this engine",
      );
    }
    await this.repository.save(doc);
    await this.emitDocumentListChanged();
  }

  /** Import serialized document data as a new persisted document and load it. */
  async importDocument(
    data: SerializedDiagramDocument | string,
    _options?: { asNew?: true },
  ): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.import(data, _options);
      return;
    }
    if (this.repository === null) {
      throw new Error("importDocument failed: no IndexedDB repository is configured on this engine");
    }
    const parsed: SerializedDiagramDocument =
      typeof data === "string" ? (JSON.parse(data) as SerializedDiagramDocument) : data;
    const deserialized = this.serializer.deserialize(parsed);
    const list = await this.repository.list();
    const name = disambiguateDocumentName(
      deserialized.name,
      list.map((entry) => entry.name),
    );
    const doc: DiagramDocument = { ...deserialized, id: mintDocumentId(), name };
    await this.repository.save(doc);
    await this.loadDocument(doc.id);
    await this.emitDocumentListChanged();
  }

  /**
   * Guest join: reuse an existing local entry for the same session (dedup) or
   * mint a new local id for the remote snapshot. Activate + emit `document:loaded`
   * so tabs can open. Preserves the previous library doc.
   */
  async adoptGuestSharedCopy(
    remote: DiagramDocument,
    options: {
      readonly sessionId: string;
      readonly sharedFrom: SharedFromMeta;
    },
  ): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.adoptSharedCopy(remote, options);
      return;
    }
    if (this.repository !== null) {
      await this.flushAutosave();
      const list = await this.repository.list();

      // Dedup: reuse existing local entry with matching sessionId (same share link).
      const existing = list.find(
        (entry) => entry.sessionId === options.sessionId,
      );
      if (existing !== undefined) {
        const prior = await this.repository.load(existing.id);
        const doc: DiagramDocument = {
          ...remote,
          id: existing.id,
          name: remote.name || existing.name,
          // Keep the client's last pan/zoom; remote snapshots are not camera authority.
          viewport: prior.viewport,
          meta: {
            ...remote.meta,
            sessionId: options.sessionId,
            sharedFrom: options.sharedFrom,
          },
        };
        await this.repository.save(doc);
        this.activateDocument(doc);
        await this.emitDocumentListChanged();
        return;
      }

      // No existing local copy — mint new id with disambiguated name.
      const localId = mintDocumentId();
      const name = disambiguateDocumentName(
        remote.name,
        list.map((entry) => entry.name),
      );
      const doc: DiagramDocument = {
        ...remote,
        id: localId,
        name,
        meta: {
          ...remote.meta,
          sessionId: options.sessionId,
          sharedFrom: options.sharedFrom,
        },
      };
      await this.repository.save(doc);
      this.activateDocument(doc);
      await this.emitDocumentListChanged();
      return;
    }

    // No repository — in-memory only (tests / ephemeral).
    const localId = mintDocumentId();
    const doc: DiagramDocument = {
      ...remote,
      id: localId,
      name: remote.name,
      meta: {
        ...remote.meta,
        sessionId: options.sessionId,
        sharedFrom: options.sharedFrom,
      },
    };
    this.activateDocument(doc);
  }

  /**
   * Await any in-flight autosave and flush a pending debounced save immediately.
   */
  async flushAutosave(): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.flush();
      return;
    }
    if (this.repository === null) return;
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    if (this.autosaveInFlight !== null) {
      await this.autosaveInFlight;
    }
    this.autosaveInFlight = this.saveDocument()
      .catch((error: unknown) => {
        this.handleSaveError(error);
      })
      .finally(() => {
        this.autosaveInFlight = null;
      });
    await this.autosaveInFlight;
  }

  /** Load a document by id, replace in-memory state, and clear history. */
  async loadDocument(id: DocumentId): Promise<void> {
    if (this.isPersistencePluginRegistered()) {
      await this.persistence.load(id);
      return;
    }
    if (this.repository === null) {
      throw new Error("loadDocument failed: no IndexedDB repository is configured on this engine");
    }
    const doc = await this.repository.load(id);
    this.activateDocument(doc);
  }

  /** List stored document metadata. */
  async listDocuments(): Promise<readonly DocumentMeta[]> {
    if (this.isPersistencePluginRegistered()) {
      return this.persistence.list();
    }
    if (this.repository === null) {
      throw new Error("listDocuments failed: no IndexedDB repository is configured on this engine");
    }
    return this.repository.list();
  }

  /** Expose the serializer for round-trip validation in tests. */
  getDocumentSerializer(): DocumentSerializer {
    return this.serializer;
  }

  private wireAutosave(): void {
    for (const event of AUTOSAVE_EVENTS) {
      this.eventBus.on(event, () => this.scheduleAutosave());
    }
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

  private scheduleAutosave(): void {
    if (this.repository === null) return;
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
    }
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      this.autosaveInFlight = this.saveDocument()
        .catch((error: unknown) => {
          this.handleSaveError(error);
        })
        .finally(() => {
          this.autosaveInFlight = null;
        });
    }, this.autosaveDelayMs);
  }

  private handleSaveError(error: unknown): void {
    console.error("autosave failed:", error);
    const doc = this.documentStore.getDocument();
    this.eventBus.emit("document:saveFailed", { documentId: doc.id, error });
  }

  private async emitDocumentListChanged(): Promise<void> {
    if (this.repository === null) return;
    const documents = await this.repository.list();
    this.eventBus.emit("document:listChanged", { documents });
  }

  /**
   * Replace the in-memory document and notify listeners.
   * Emits `viewport:changed` so UI (e.g. TopBar zoom %) matches the loaded sheet
   * even when consumers do not listen to `document:loaded`.
   */
  private activateDocument(doc: DiagramDocument): void {
    this.documentStore.replaceDocument(doc);
    this.setSelection(EMPTY_SELECTION);
    this.clearHistory();
    // Emitting document:loaded triggers the index rebuild listener.
    this.eventBus.emit("document:loaded", { documentId: doc.id });
    this.eventBus.emit("viewport:changed", {
      panX: doc.viewport.panX,
      panY: doc.viewport.panY,
      zoom: doc.viewport.zoom,
    });
  }

  private emitHistoryChanged(): void {
    this.eventBus.emit("history:changed", {
      canUndo: this.commandHistory.canUndo(),
      canRedo: this.commandHistory.canRedo(),
      pastCount: this.commandHistory.pastCount,
    });
  }
}

function mintDocumentId(): DocumentId {
  return asDocumentId(`doc-${Math.random().toString(36).slice(2, 8)}`);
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

function disambiguateDocumentName(baseName: string, existingNames: readonly string[]): string {
  const names = new Set(existingNames);
  if (!names.has(baseName)) return baseName;
  let suffix = 2;
  while (names.has(`${baseName} ${suffix}`)) {
    suffix += 1;
  }
  return `${baseName} ${suffix}`;
}

function normalizeMetaDescription(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeMetaTags(raw: readonly string[] | undefined): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  const tags = raw.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
  return tags.length > 0 ? tags : undefined;
}

function mergeDocumentMeta(
  current: DocumentMetaBlock | undefined,
  fields: {
    readonly description: string | undefined;
    readonly tags: readonly string[] | undefined;
  },
): DocumentMetaBlock | undefined {
  const sharedFrom = current?.sharedFrom;
  const sessionId = current?.sessionId;
  const next: DocumentMetaBlock = {
    ...(sharedFrom !== undefined ? { sharedFrom } : {}),
    ...(sessionId !== undefined ? { sessionId } : {}),
    ...(fields.description !== undefined ? { description: fields.description } : {}),
    ...(fields.tags !== undefined ? { tags: fields.tags } : {}),
  };
  return Object.keys(next).length === 0 ? undefined : next;
}
