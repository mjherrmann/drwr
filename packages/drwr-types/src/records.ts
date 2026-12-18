/**
 * The document's node and connector records.
 *
 * A node stores `bounds` as its Base_Bounds (the intrinsic template size at
 * scale 1); `rotation`, `scaleX`, and `scaleY` are applied by the transform layer
 * and never mutate `bounds.width` / `bounds.height`. Connectors reference their
 * endpoints by node id plus an optional port id.
 */

import type { ConnectorId, GroupId, NodeId } from "./ids";
import type { ArrowHeadKind, ConnectorRouting, Point, Rect } from "./primitives";
import type { ConnectorStyle, DiagramLabel, ShapeStyle } from "./style";

/** Direct child of a Selection_Group (node, connector, or nested group). */
export type GroupMemberRef =
  | { readonly kind: "node"; readonly id: NodeId }
  | { readonly kind: "connector"; readonly id: ConnectorId }
  | { readonly kind: "group"; readonly id: GroupId };

/**
 * Persistent Selection_Group record. User-created groups have
 * `memberRefs.length ≥ 2`. Optional `locked` / `templateInstance` /
 * `createdByLock` are shared schema for lock and template specs.
 */
export interface SelectionGroupRecord {
  readonly id: GroupId;
  /** Ordered direct members; length ≥ 2 for user-created groups. */
  readonly memberRefs: readonly GroupMemberRef[];
  /** Authoring freeze — owned by selection-lock-unlock; absent/false here. */
  readonly locked?: boolean;
  /**
   * True when Lock created this group (group-then-lock / single lock).
   * False when Lock only flagged an existing group. Unlock dissolves when
   * true (or absent on legacy locks); keeps the group when false.
   */
  readonly createdByLock?: boolean;
  /** Non-ungroupable stamp — owned by save-as-template; absent/false here. */
  readonly templateInstance?: boolean;
}

/** A node instance in the diagram. */
export interface NodeRecord {
  readonly id: NodeId;
  readonly type: string;
  /** Base_Bounds: intrinsic size at scale 1. Never mutated by scale. */
  readonly bounds: Rect;
  /** Rotation in degrees, normalized to `[0, 360)` by the store. */
  rotation: number;
  scaleX: number;
  scaleY: number;
  readonly zIndex: number;
  readonly style: ShapeStyle;
  readonly label: DiagramLabel;
  /**
   * Adapter-owned unstructured payload (code block content, image src, etc.).
   * Travels with the CRDT so remote peers receive plugin data automatically.
   * Plugins write here via their command's `reduce()` and read via their
   * adapter helpers (which fall back to this field on cache miss).
   */
  readonly data?: Record<string, unknown>;
}

/** Port-attached connector endpoint (node + optional named port). */
export interface PortEndpointRef {
  readonly kind: "port";
  readonly nodeId: NodeId;
  /** Named port; omit for legacy center attachment. */
  readonly portId?: string;
}

/** Free world-space connector endpoint (not bound to a node). */
export interface FreeEndpointRef {
  readonly kind: "free";
  readonly position: Point;
}

/** A connector endpoint: port-attached or free world position. */
export type EndpointRef = PortEndpointRef | FreeEndpointRef;

/** A connector (edge) between two node endpoints. */
export interface ConnectorRecord {
  readonly id: ConnectorId;
  readonly type: string;
  readonly source: EndpointRef;
  readonly target: EndpointRef;
  readonly routing: ConnectorRouting;
  readonly waypoints: readonly Point[];
  /** Stacking order shared with nodes; higher draws and hits above lower. */
  readonly zIndex: number;
  readonly style: ConnectorStyle;
  /** Arrow head at the source endpoint; absent means `"none"`. */
  readonly arrowStart?: ArrowHeadKind;
  /** Arrow head at the target endpoint; absent means `"none"`. */
  readonly arrowEnd?: ArrowHeadKind;
  readonly label?: DiagramLabel;
}
