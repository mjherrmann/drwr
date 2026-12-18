/**
 * The typed Diagram_Event_Map.
 *
 * Maps each event name to its payload shape. The Document_Store emits the
 * document-mutation events; the Diagram_Engine emits `selection:changed`,
 * `history:changed`, `renderBackend:changed`, and `document:loaded`.
 */

import type { ConnectorAuthoringDefaults } from "../engine/types";
import type { DocumentMeta } from "../persistence";
import type {
  ArrowHeadKind,
  ConnectorId,
  ConnectorRouting,
  ConnectorStyle,
  DiagramDefaults,
  DocumentId,
  EndpointRef,
  GridSettings,
  GroupId,
  NodeId,
  NodeRecord,
  Point,
  Rect,
  RenderBackendKind,
} from "../types";
import type { SnapGuide } from "../geometry/alignmentSnap";
import type { GestureKind } from "../viewport/gesture";

/** Payload for `history:changed`. */
export interface HistoryChangedPayload {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly pastCount: number;
}

/** Payload for `selection:changed`. */
export interface SelectionChangedPayload {
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
  readonly groupIds: readonly GroupId[];
}

/** Payload for `tool:changed`. */
export interface ToolChangedPayload {
  readonly toolId: string;
}

/**
 * Transient connect-drag preview (plugin-owned values, core-owned shape).
 *
 * Populated by Connection_Tool and Endpoint_Reconnect_Tool during pointer drag;
 * cleared on pointer-up. While dragging, the overlay draws a routed connector
 * path (not a straight rubber band) using {@link previewSourcePoint} and
 * {@link previewTargetPoint}.
 */
export interface ConnectPreviewState {
  readonly phase: "idle" | "dragging";
  /** Drag origin port (create) or dragged endpoint ref (reconnect). */
  readonly source: EndpointRef;
  readonly sourcePosition: Point;
  readonly pointerWorld: Point;
  readonly nearestTarget: { readonly endpoint: EndpointRef; readonly position: Point } | null;
  readonly previewKind: "create" | "reconnect";
  /**
   * Endpoints omitted from magnet highlights and proximity marks.
   * Create: `[source]`. Reconnect: `[draggedEndpoint, oppositeEndpoint]`.
   */
  readonly excludeEndpoints: readonly EndpointRef[];
  readonly routing: ConnectorRouting;
  readonly waypoints: readonly Point[];
  readonly style: ConnectorStyle;
  readonly arrowStart?: ArrowHeadKind;
  readonly arrowEnd?: ArrowHeadKind;
  readonly connectorSource: EndpointRef;
  readonly connectorTarget: EndpointRef;
  readonly previewSourcePoint: Point;
  readonly previewTargetPoint: Point;
  /** When reconnecting, the live connector hidden from the scene during drag. */
  readonly reconnectConnectorId?: ConnectorId;
}

/** True when the scene pass should omit `connectorId` in favour of the overlay preview. */
export function shouldHideConnectorForConnectPreview(
  connectorId: ConnectorId,
  preview: ConnectPreviewState | null | undefined,
): boolean {
  return (
    preview?.phase === "dragging" &&
    preview.previewKind === "reconnect" &&
    preview.reconnectConnectorId === connectorId
  );
}

/** Payload for `connectPreview:changed`. */
export interface ConnectPreviewChangedPayload {
  readonly preview: ConnectPreviewState | null;
}

/** Payload for `connectorDefaults:changed`. */
export interface ConnectorDefaultsChangedPayload {
  readonly defaults: ConnectorAuthoringDefaults;
}

/** Payload for `node:hover`. */
export interface NodeHoverPayload {
  readonly nodeId: NodeId | null;
}

/** Payload for `hoverPointer:changed` (pointer moves while a node is hovered). */
export interface HoverPointerChangedPayload {
  readonly pointerWorld: Point | null;
}

/**
 * Transient placement preview shown while dragging a new shape over the canvas.
 * The engine owns the value; the surface controller draws the prospective node
 * as a placement ghost (or a dashed AABB when only `rect` is available).
 * The node is dry-run only — not added to the document until drop.
 */
export interface PlacementPreviewState {
  readonly rect: Rect;
  readonly snapped: boolean;
  /** Prospective node pose for an in-place shape ghost (not in the document). */
  readonly node?: NodeRecord;
}

/** Payload for `placementPreview:changed`. */
export interface PlacementPreviewChangedPayload {
  readonly preview: PlacementPreviewState | null;
}

/** Payload for `snapGuides:changed`. */
export interface SnapGuidesChangedPayload {
  readonly guides: readonly SnapGuide[] | null;
}

/** Payload for `contextmenu:requested`. */
export type ContextMenuRequestedPayload =
  | {
      readonly kind: "node";
      readonly nodeId: NodeId;
      /** Viewport client X suitable for `position: fixed` CSS. */
      readonly clientX: number;
      /** Viewport client Y suitable for `position: fixed` CSS. */
      readonly clientY: number;
    }
  | {
      readonly kind: "connector";
      readonly connectorId: ConnectorId;
      readonly clientX: number;
      readonly clientY: number;
    };

export type LabelEditTarget =
  | { readonly kind: "node"; readonly nodeId: NodeId }
  | { readonly kind: "connector"; readonly connectorId: ConnectorId };

export interface LabelEditRequestedPayload {
  readonly target: LabelEditTarget;
  /** Viewport client X suitable for `position: fixed` Label_Editor. */
  readonly clientX: number;
  readonly clientY: number;
}

/** Payload for `code-block:editRequested` (DOM Code_Block_Editor overlay). */
export interface CodeBlockEditRequestedPayload {
  readonly nodeId: NodeId;
  /** Viewport client X suitable for `position: fixed` Code_Block_Editor. */
  readonly clientX: number;
  readonly clientY: number;
  /** World-space visual AABB (after scale/rotate) for sizing the editor. */
  readonly worldBounds: Rect;
}

/** Payload for `image:selectRequested` (OS file picker for Image_Node). */
export interface ImageSelectRequestedPayload {
  readonly nodeId: NodeId;
}

/** Payload for `document:renamed`. */
export interface DocumentRenamedPayload {
  readonly documentId: DocumentId;
  readonly name: string;
}

/** Payload for `document:listChanged`. */
export interface DocumentListChangedPayload {
  readonly documents: readonly DocumentMeta[];
}

/** Payload for `document:saveStarted`. */
export interface DocumentSaveStartedPayload {
  readonly documentId: DocumentId;
}

/** Payload for `document:saveFailed`. */
export interface DocumentSaveFailedPayload {
  readonly documentId: DocumentId;
  readonly error: unknown;
}

export interface DiagramEventMap {
  "node:added": { readonly nodeId: NodeId };
  "node:removed": { readonly nodeId: NodeId };
  "node:moved": {
    readonly nodeId: NodeId;
    readonly previousBounds: Rect;
    readonly newBounds: Rect;
  };
  "node:rotated": {
    readonly nodeId: NodeId;
    readonly previousRotation: number;
    readonly newRotation: number;
  };
  "node:scaled": {
    readonly nodeId: NodeId;
    readonly previousScaleX: number;
    readonly previousScaleY: number;
    readonly newScaleX: number;
    readonly newScaleY: number;
  };
  "node:zChanged": {
    readonly nodeId: NodeId;
    readonly previousZIndex: number;
    readonly newZIndex: number;
  };
  "node:styled": { readonly nodeId: NodeId };
  "connector:added": { readonly connectorId: ConnectorId };
  "connector:removed": { readonly connectorId: ConnectorId };
  "connector:styled": { readonly connectorId: ConnectorId };
  "connector:zChanged": {
    readonly connectorId: ConnectorId;
    readonly previousZIndex: number;
    readonly newZIndex: number;
  };
  "connector:routingChanged": {
    readonly connectorId: ConnectorId;
    readonly previousRouting: ConnectorRouting;
    readonly newRouting: ConnectorRouting;
  };
  "connector:waypoint:added": { readonly connectorId: ConnectorId; readonly index: number };
  "connector:waypoint:moved": { readonly connectorId: ConnectorId; readonly index: number };
  "connector:waypoint:removed": { readonly connectorId: ConnectorId; readonly index: number };
  "connector:endpoint:changed": {
    readonly connectorId: ConnectorId;
    readonly role: "source" | "target";
    readonly previousEndpoint: EndpointRef;
    readonly newEndpoint: EndpointRef;
  };
  "viewport:changed": { readonly panX: number; readonly panY: number; readonly zoom: number };
  "grid:changed": GridSettings;
  "selection:changed": SelectionChangedPayload;
  "marquee:changed": { readonly rect: Rect | null };
  "tool:changed": ToolChangedPayload;
  "connectPreview:changed": ConnectPreviewChangedPayload;
  "connectorDefaults:changed": ConnectorDefaultsChangedPayload;
  "node:hover": NodeHoverPayload;
  "hoverPointer:changed": HoverPointerChangedPayload;
  "placementPreview:changed": PlacementPreviewChangedPayload;
  "snapGuides:changed": SnapGuidesChangedPayload;
  "contextmenu:requested": ContextMenuRequestedPayload;
  /** Emitted when an open context menu should close (UI dismiss / outside click). */
  "contextmenu:dismissed": Record<string, never>;
  "label:editRequested": LabelEditRequestedPayload;
  "labelEdit:changed": { readonly target: LabelEditTarget | null };
  "code-block:editRequested": CodeBlockEditRequestedPayload;
  "codeBlockEdit:changed": { readonly nodeId: NodeId | null };
  "image:selectRequested": ImageSelectRequestedPayload;
  "history:changed": HistoryChangedPayload;
  "renderBackend:changed": { readonly kind: RenderBackendKind };
  "document:loaded": { readonly documentId: DocumentId };
  "document:saved": { readonly documentId: DocumentId };
  "document:renamed": DocumentRenamedPayload;
  "document:listChanged": DocumentListChangedPayload;
  "document:saveStarted": DocumentSaveStartedPayload;
  "document:saveFailed": DocumentSaveFailedPayload;
  "document:defaultsChanged": {
    readonly previous: DiagramDefaults;
    readonly next: DiagramDefaults;
  };
  "document:customColorsChanged": {
    readonly previous: readonly string[];
    readonly next: readonly string[];
  };
  /** Emitted after gesture begin and each live preview mutate (triggers overlay rerender). */
  "gesture:preview": {
    readonly kind: GestureKind;
    readonly targetId: NodeId | ConnectorId;
  };
  /** Emitted after the app-wide template catalog changes (upsert/delete). */
  "templateCatalog:changed": Record<string, never>;
}

export type DiagramEventType = keyof DiagramEventMap;

export type DiagramEventHandler<K extends DiagramEventType> = (payload: DiagramEventMap[K]) => void;
