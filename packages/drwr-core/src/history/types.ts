/**
 * Command_History type contracts.
 *
 * `CommandKind` is the closed union of undoable operations. `ExecutionCommand<K>`
 * is the generic command contract: `apply` / `revert` are required; `merge` and
 * `isNoOp` are optional. `merge` is typed so only same-`K` commands can be folded
 * together (see `types.test-d.ts`).
 */

import type { EventBatch } from "../events/eventBatch";
import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDefaults,
  DiagramDocument,
  NodeId,
  NodeRecord,
  Rect,
  ScaleAxis,
  SelectionGroupRecord,
} from "../types";

export type CommandKind =
  | "addNode"
  | "removeNode"
  | "moveNode"
  | "moveNodes"
  | "rotateNode"
  | "rotateNodes"
  | "scaleNode"
  | "resizeNode"
  | "resizeNodes"
  | "styleNode"
  | "styleNodes"
  | "styleConnector"
  | "styleConnectors"
  | "zIndexNode"
  | "zIndexConnector"
  | "addConnector"
  | "removeConnector"
  | "routingChange"
  | "routingChanges"
  | "arrowsChange"
  | "arrowsChanges"
  | "waypointAdd"
  | "waypointMove"
  | "waypointRemove"
  | "endpointChange"
  | "endpointChanges"
  | "setLabel"
  | "setLabels"
  | "updateDocumentDefaults"
  | "updateDocumentCustomColors"
  | "deleteSelection"
  | "duplicateSelection"
  | "pasteSelection"
  | "zIndexNodes"
  | "zIndexScene"
  | "groupSelection"
  | "ungroupSelection"
  | "lockSelection"
  | "unlockSelection"
  | "placeTemplate"
  | "flipSelection";

/** Snapshot captured for a composite node delete: the node and removed connectors. */
export interface RemoveNodeSnapshot {
  readonly node: NodeRecord;
  /**
   * Connectors that had a port end on this node and are removed along with it.
   * Stored for undo (re-add on revert). Standalone lines (both ends free) are
   * never included here — only connectors with at least one port on a deleted node.
   */
  readonly removedConnectors: readonly ConnectorRecord[];
  /**
   * @deprecated Legacy field — kept for backward-compatible deserialization of
   * existing history entries. New snapshots always set this to `[]`.
   */
  readonly detachedConnectors: readonly {
    readonly previous: ConnectorRecord;
    readonly next: ConnectorRecord;
  }[];
}

/** The subject of a label edit — either a node or a connector. */
export type LabelTarget =
  | { readonly kind: "node"; readonly id: NodeId }
  | { readonly kind: "connector"; readonly id: ConnectorId };

/**
 * Typed forward/inverse payload shapes per command kind. Used for compile-time
 * documentation and by type tests; concrete command classes carry the equivalent
 * data as constructor fields.
 */
export interface CommandPayloadMap {
  addNode: { forward: { node: NodeRecord }; inverse: { nodeId: NodeId } };
  removeNode: { forward: { nodeId: NodeId }; inverse: RemoveNodeSnapshot };
  moveNode: { forward: { nodeId: NodeId; bounds: Rect }; inverse: { nodeId: NodeId; bounds: Rect } };
  moveNodes: {
    forward: { entries: readonly { nodeId: NodeId; bounds: Rect }[] };
    inverse: { entries: readonly { nodeId: NodeId; bounds: Rect }[] };
  };
  rotateNode: {
    forward: { nodeId: NodeId; rotation: number };
    inverse: { nodeId: NodeId; rotation: number };
  };
  rotateNodes: {
    forward: { entries: readonly { nodeId: NodeId; rotation: number; boundsX: number; boundsY: number }[] };
    inverse: { entries: readonly { nodeId: NodeId; rotation: number; boundsX: number; boundsY: number }[] };
  };
  scaleNode: {
    forward: { nodeId: NodeId; scaleX: number; scaleY: number; axis?: ScaleAxis };
    inverse: { nodeId: NodeId; scaleX: number; scaleY: number };
  };
  resizeNode: {
    forward: {
      nodeId: NodeId;
      scaleX: number;
      scaleY: number;
      boundsX: number;
      boundsY: number;
      axis: ScaleAxis;
    };
    inverse: {
      nodeId: NodeId;
      scaleX: number;
      scaleY: number;
      boundsX: number;
      boundsY: number;
      axis: ScaleAxis;
    };
  };
  resizeNodes: {
    forward: {
      entries: readonly {
        nodeId: NodeId;
        scaleX: number;
        scaleY: number;
        boundsX: number;
        boundsY: number;
      }[];
      axis: ScaleAxis;
    };
    inverse: {
      entries: readonly {
        nodeId: NodeId;
        scaleX: number;
        scaleY: number;
        boundsX: number;
        boundsY: number;
      }[];
      axis: ScaleAxis;
    };
  };
  styleNode: { forward: { nodeId: NodeId }; inverse: { nodeId: NodeId } };
  styleNodes: {
    forward: { entries: readonly { nodeId: NodeId }[] };
    inverse: { entries: readonly { nodeId: NodeId }[] };
  };
  styleConnector: { forward: { connectorId: ConnectorId }; inverse: { connectorId: ConnectorId } };
  styleConnectors: {
    forward: { entries: readonly { connectorId: ConnectorId }[] };
    inverse: { entries: readonly { connectorId: ConnectorId }[] };
  };
  zIndexNode: {
    forward: { nodeId: NodeId; zIndex: number };
    inverse: { nodeId: NodeId; zIndex: number };
  };
  zIndexConnector: {
    forward: { connectorId: ConnectorId; zIndex: number };
    inverse: { connectorId: ConnectorId; zIndex: number };
  };
  addConnector: { forward: { connector: ConnectorRecord }; inverse: { connectorId: ConnectorId } };
  removeConnector: {
    forward: { connectorId: ConnectorId };
    inverse: { connector: ConnectorRecord };
  };
  routingChange: { forward: { connectorId: ConnectorId }; inverse: { connectorId: ConnectorId } };
  routingChanges: {
    forward: { entries: readonly { connectorId: ConnectorId }[] };
    inverse: { entries: readonly { connectorId: ConnectorId }[] };
  };
  arrowsChange: { forward: { connectorId: ConnectorId }; inverse: { connectorId: ConnectorId } };
  arrowsChanges: {
    forward: { entries: readonly { connectorId: ConnectorId }[] };
    inverse: { entries: readonly { connectorId: ConnectorId }[] };
  };
  waypointAdd: { forward: { connectorId: ConnectorId; index: number }; inverse: { connectorId: ConnectorId; index: number } };
  waypointMove: { forward: { connectorId: ConnectorId; index: number }; inverse: { connectorId: ConnectorId; index: number } };
  waypointRemove: { forward: { connectorId: ConnectorId; index: number }; inverse: { connectorId: ConnectorId; index: number } };
  endpointChange: {
    forward: { connectorId: ConnectorId; role: "source" | "target" };
    inverse: { connectorId: ConnectorId; role: "source" | "target" };
  };
  endpointChanges: {
    forward: {
      entries: readonly { connectorId: ConnectorId; role: "source" | "target" }[];
    };
    inverse: {
      entries: readonly { connectorId: ConnectorId; role: "source" | "target" }[];
    };
  };
  setLabel: { forward: { target: LabelTarget }; inverse: { target: LabelTarget } };
  setLabels: {
    forward: { entries: readonly { target: LabelTarget }[] };
    inverse: { entries: readonly { target: LabelTarget }[] };
  };
  updateDocumentDefaults: {
    forward: { defaults: DiagramDefaults };
    inverse: { defaults: DiagramDefaults };
  };
  updateDocumentCustomColors: {
    forward: { customColors: readonly string[] };
    inverse: { customColors: readonly string[] };
  };
  deleteSelection: {
    forward: { nodeIds: readonly NodeId[]; connectorIds: readonly ConnectorId[] };
    inverse: {
      nodeSnapshots: readonly RemoveNodeSnapshot[];
      standaloneConnectors: readonly ConnectorRecord[];
    };
  };
  duplicateSelection: {
    forward: { nodes: readonly NodeRecord[] };
    inverse: { nodeIds: readonly NodeId[] };
  };
  pasteSelection: {
    forward: { nodes: readonly NodeRecord[]; connectors: readonly ConnectorRecord[] };
    inverse: { nodeIds: readonly NodeId[]; connectorIds: readonly ConnectorId[] };
  };
  zIndexNodes: {
    forward: { entries: readonly { nodeId: NodeId; newZIndex: number }[] };
    inverse: { entries: readonly { nodeId: NodeId; previousZIndex: number }[] };
  };
  zIndexScene: {
    forward: {
      entries: readonly (
        | { kind: "node"; id: NodeId; newZIndex: number }
        | { kind: "connector"; id: ConnectorId; newZIndex: number }
      )[];
    };
    inverse: {
      entries: readonly (
        | { kind: "node"; id: NodeId; previousZIndex: number }
        | { kind: "connector"; id: ConnectorId; previousZIndex: number }
      )[];
    };
  };
  groupSelection: {
    forward: { group: SelectionGroupRecord };
    inverse: { groupId: SelectionGroupRecord["id"] };
  };
  ungroupSelection: {
    forward: { group: SelectionGroupRecord };
    inverse: { group: SelectionGroupRecord };
  };
  lockSelection: {
    forward: { group: SelectionGroupRecord };
    inverse: { group: SelectionGroupRecord | { groupId: SelectionGroupRecord["id"] } };
  };
  unlockSelection: {
    forward: { group: SelectionGroupRecord };
    inverse: { group: SelectionGroupRecord };
  };
  placeTemplate: {
    forward: {
      nodes: readonly NodeRecord[];
      connectors: readonly ConnectorRecord[];
      groups: readonly SelectionGroupRecord[];
      instanceGroup: SelectionGroupRecord;
    };
    inverse: {
      nodeIds: readonly NodeId[];
      connectorIds: readonly ConnectorId[];
      groupIds: readonly SelectionGroupRecord["id"][];
    };
  };
}

/**
 * An undoable command. Migrated commands implement `reduce`; `apply` / `revert`
 * are thin wrappers (see BaseCommand) for direct call sites. DiagramEngine
 * execute uses the reduce path and pushes a BatchHistoryCommand; undo/redo
 * commit stored inverse/forward batches (never re-`reduce`).
 *
 * `merge` (optional) folds a later same-kind command into this one for gesture
 * coalescing; `isNoOp` (optional) suppresses empty entries.
 */
export interface ExecutionCommand<K extends CommandKind = CommandKind> {
  readonly kind: K;
  readonly label?: string;
  apply(store: IDocumentStore): void;
  revert(store: IDocumentStore): void;
  /**
   * Pure Command_Reduce: document snapshot → EventBatch. Required for engine
   * execute (`isReduceCommand`); BatchHistoryCommand entries omit it.
   */
  reduce?(doc: DiagramDocument): EventBatch;
  /**
   * Plugin hook for adapter-owned state outside `DiagramDocument` (corner-radius
   * maps, image/code-block payloads). Reduce path calls this after planning the
   * batch on execute/redo (`forward`) and on undo (`inverse`). Must not mutate
   * the store — only adapter side maps.
   */
  syncAdapterEffects?(phase: "forward" | "inverse"): void;
  merge?(next: ExecutionCommand<K>): ExecutionCommand<K> | null;
  isNoOp?(store: IDocumentStore): boolean;
}
