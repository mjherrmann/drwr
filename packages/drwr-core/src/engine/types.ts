/**
 * Diagram_Engine public contract and selection state.
 *
 * `IDiagramEngine` is the surface plugins and tools depend on (via PluginContext /
 * ToolContext) without importing the concrete `DiagramEngine`, keeping the
 * dependency graph acyclic.
 */

import type {
  ConnectPreviewState,
  DocumentEventSink,
  EventOrigin,
  IDiagramEventBus,
  LabelEditTarget,
  PlacementPreviewState,
} from "../events";
import type { SnapGuide } from "../geometry";
import type { ExecutionCommand, ICommandHistory } from "../history";
import type { INodeIndex } from "../index/NodeIndex";
import type { IConnectorIndex } from "../index/ConnectorIndex";
import type { ISpatialIndex } from "../index/SpatialIndex";
import type { DiagramPlugin, PluginHost } from "../plugins";
import type { IDocumentStore } from "../store";
import type { DocumentMeta } from "../persistence";
import type { SerializedDiagramDocument } from "../persistence";
import type { PersistencePort } from "../persistence";
import type { TemplateSyncPort } from "../persistence/templates/TemplateSyncPort";
import type {
  ArrowHeadKind,
  ConnectorId,
  ConnectorRouting,
  DiagramDocument,
  DocumentId,
  GridSettings,
  GroupId,
  NodeId,
  Point,
  RenderBackendKind,
  Rect,
  SharedFromMeta,
} from "../types";
import type { GestureKind, IGestureSession } from "../viewport/gesture";

/** The current selection: leaf ids plus top-layer Selection_Group unit ids. */
export interface SelectionState {
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
  /** Top-layer selected Selection_Groups (unit selection). */
  readonly groupIds: readonly GroupId[];
}

/** Transient placement preview shown while dragging a new shape over the canvas. */
export type PlacementPreview = PlacementPreviewState;

/** Session-level defaults applied to newly created connectors. */
export interface ConnectorAuthoringDefaults {
  readonly routing: ConnectorRouting;
  readonly arrowEnd: ArrowHeadKind;
  readonly arrowStart: ArrowHeadKind;
}

export interface IDiagramEngine {
  readonly documentStore: IDocumentStore;
  readonly eventBus: IDiagramEventBus;
  readonly pluginHost: PluginHost;
  readonly commandHistory: ICommandHistory;
  readonly gestureSession: IGestureSession;
  /** App-wide template catalog (local IndexedDB in v1). */
  readonly templateCatalog: TemplateSyncPort | null;
  /** Persistence dispatch surface (default no-op until a plugin registers). */
  readonly persistence: PersistencePort;
  /** Set by the persistence plugin at install time. */
  setPersistence(port: PersistencePort): void;
  /** True when a persistence plugin registered a non-default implementation. */
  isPersistencePluginRegistered(): boolean;

  execute(command: ExecutionCommand): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  clearHistory(): void;

  beginGesture(kind: GestureKind, targetId: NodeId | ConnectorId, index?: number): void;
  commitGesture(command: ExecutionCommand | null): void;
  cancelGesture(): void;

  getSelection(): SelectionState;
  setSelection(selection: SelectionState): void;

  getRenderBackendKind(): RenderBackendKind;
  setRenderBackendKind(kind: RenderBackendKind): void;

  /**
   * Register the connect-drag preview reader (set by the connectors plugin at
   * install time). Keeps the surface controller free of plugin imports.
   */
  setConnectPreviewReader(reader: () => ConnectPreviewState | null): void;
  /** Read the current connect-drag preview (defaults to `null` when unset). */
  getConnectPreview(): ConnectPreviewState | null;

  /** Set (or clear with `null`) the transient placement preview; emits `placementPreview:changed`. */
  setPlacementPreview(preview: PlacementPreview | null): void;
  /** Read the current placement preview (defaults to `null` when unset). */
  getPlacementPreview(): PlacementPreview | null;

  /** Set (or clear with `null`) ephemeral snap guides; emits `snapGuides:changed`. */
  setSnapGuides(guides: readonly SnapGuide[] | null): void;
  /** Read the current snap guides (defaults to `null` when unset). */
  getSnapGuides(): readonly SnapGuide[] | null;

  /** Set (or clear) the subject AABB for perimeter guides during drag; emits `dragPerimeter:changed`. */
  setDragPerimeter(rect: Rect | null): void;
  /** Read the current drag perimeter rect (defaults to `null`). */
  getDragPerimeter(): Rect | null;

  /** Set (or clear) the element whose canvas label is hidden during inline DOM edit. */
  setLabelEditTarget(target: LabelEditTarget | null): void;
  getLabelEditTarget(): LabelEditTarget | null;

  /** Set (or clear) the code-block whose canvas text is hidden during DOM edit. */
  setCodeBlockEditTarget(nodeId: NodeId | null): void;
  getCodeBlockEditTarget(): NodeId | null;

  /** Replace grid settings on the document store (emits `grid:changed`). */
  updateGrid(grid: GridSettings): void;
  /** Toggle grid snapping while preserving the current `gridUnitPx`. */
  setGridSnapEnabled(enabled: boolean): void;
  /** Zoom-adaptive grid spacing for interactive snap and display. */
  getEffectiveGridUnit(): number;

  getConnectorAuthoringDefaults(): ConnectorAuthoringDefaults;
  setConnectorAuthoringDefaults(
    patch: Partial<Pick<ConnectorAuthoringDefaults, "routing" | "arrowEnd" | "arrowStart">>,
  ): void;

  getHoveredNodeId(): NodeId | null;
  setHoveredNodeId(nodeId: NodeId | null): void;

  /** Latest pointer world position while a node is hovered (for local idle port affordances). */
  getHoverPointerWorld(): Point | null;
  setHoverPointerWorld(pointerWorld: Point | null): void;

  /**
   * Session-only sticky multi-select: when true, primary click/marquee behaves as
   * Additive_Modifier without Cmd/Ctrl (Requirement 8.1). Not persisted.
   */
  getStickyMultiSelect(): boolean;
  setStickyMultiSelect(enabled: boolean): void;

  /** Transient marquee rectangle during drag-select (null when inactive). */
  getMarqueeRect(): Rect | null;
  setMarqueeRect(rect: Rect | null): void;

  /** O(1) node lookup index (Map-backed, event-synced). */
  getNodeIndex(): INodeIndex;
  /** O(1) connector lookup index (Map-backed, event-synced). */
  getConnectorIndex(): IConnectorIndex;
  /** R-tree spatial index for range/proximity queries (event-synced). */
  getSpatialIndex(): ISpatialIndex;

  registerPlugin(plugin: DiagramPlugin): void;

  /** Register a Document_Event_Sink on the engine's always-on router. */
  registerEventSink(sink: DocumentEventSink): () => void;
  unregisterEventSink(sinkId: string): void;
  /**
   * Run `fn` with a temporary Event_Origin on the router (default origin is `local`).
   * Remote collaboration applies use `withOrigin("remote", …)`.
   */
  withOrigin<T>(origin: EventOrigin, fn: () => T): T;

  /**
   * Apply a collaboration gateway RPC (`document.sync` / `diagram.notify`) under
   * Event_Origin `remote`. Feature_Artifacts must call this instead of embedding
   * a second Doc_Engine / Event_Processor.
   */
  applyRemoteRpc(
    method: "document.sync" | "diagram.notify",
    params: unknown,
  ): { readonly ok: true } | { readonly ok: false; readonly reason: string };

  saveDocument(): Promise<void>;
  createDocument(options?: { name?: string }): Promise<void>;
  deleteDocument(id: DocumentId): Promise<void>;
  /** True when the document has no nodes and no connectors (active or stored). */
  isDocumentEmpty(id: DocumentId): Promise<boolean>;
  renameDocument(name: string): void;
  updateDocumentMeta(
    id: DocumentId,
    patch: { readonly description?: string; readonly tags?: readonly string[] },
  ): Promise<void>;
  importDocument(
    data: SerializedDiagramDocument | string,
    options?: { asNew?: true },
  ): Promise<void>;
  /** Document serialize/deserialize (shape registry–aware). */
  getDocumentSerializer(): import("../persistence/DocumentSerializer").DocumentSerializer;
  /**
   * Guest join: mint a new local library id for a remote snapshot (do not reuse
   * the host Diagram_Id), activate it, and emit `document:loaded` so the SPA
   * can open a tab. Leaves the previously active document intact in the library.
   */
  adoptGuestSharedCopy(
    remote: DiagramDocument,
    options: {
      readonly sessionId: string;
      readonly sharedFrom: SharedFromMeta;
    },
  ): Promise<void>;
  /**
   * Upsert into the local library without activating (owner remote hydrate).
   */
  upsertStoredDocument(doc: DiagramDocument): Promise<void>;
  flushAutosave(): Promise<void>;
  loadDocument(id: DocumentId): Promise<void>;
  listDocuments(): Promise<readonly DocumentMeta[]>;
}
