/**
 * Pure Event_Processor — document-in / document-out apply + invert.
 *
 * Sync apply is Doc_Engine WASM only (no retired TS Sync apply bodies on the
 * product path). DocumentStructurePatch (groups / defaults / customColors)
 * remains TypeScript. Invert builds inverse patches in TS from the before
 * snapshot and advances working state via WASM for Sync kinds.
 */

import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  GroupId,
  NodeId,
  NodeRecord,
  SelectionGroupRecord,
} from "../types";
import {
  FALLBACK_DIAGRAM_DEFAULTS,
  normalizeDocumentCustomColors,
} from "../types";
import {
  isDocumentStructurePatch,
  isSyncEvent,
  type DocumentStructurePatch,
  type EventBatch,
  type EventPatch,
  type SyncEvent,
} from "./eventBatch";
import type { CrdtOp } from "./crdtOps";
import type { DiagramEventMap } from "./eventMap";
import type { Rect } from "../types";
import { isSyncEventType, type SyncEventType } from "./syncEventSet";
import { getWasmDocEngine } from "./wasmDocEngine";

export interface EventProcessor {
  applySyncEvent(doc: DiagramDocument, event: SyncEvent): DiagramDocument;
  applyBatch(doc: DiagramDocument, batch: EventBatch): DiagramDocument;
}

/** Apply a single Sync_Event_Set patch via Doc_Engine WASM. Unknown Sync kinds throw. */
export function applySyncEvent(doc: DiagramDocument, event: SyncEvent): DiagramDocument {
  if (!isSyncEventType(event.type)) {
    throw new Error(`applySyncEvent: unknown Sync kind '${String(event.type)}'`);
  }
  return applySyncViaWasm(doc, [event]);
}

/** Apply an ordered batch left-to-right on a working copy; fail without partial success. */
export function applyBatch(doc: DiagramDocument, batch: EventBatch): DiagramDocument {
  let working = doc;
  let index = 0;
  const patches = batch.patches;
  while (index < patches.length) {
    const patch = patches[index]!;
    if (isSyncEvent(patch)) {
      const syncRun: SyncEvent[] = [];
      while (index < patches.length && isSyncEvent(patches[index]!)) {
        syncRun.push(patches[index]! as SyncEvent);
        index += 1;
      }
      working = applySyncViaWasm(working, syncRun);
      continue;
    }
    if (isDocumentStructurePatch(patch)) {
      working = applyStructurePatch(working, patch);
      index += 1;
      continue;
    }
    throw new Error(
      `applyBatch: unknown patch type '${String((patch as { type?: unknown }).type)}'`,
    );
  }
  return working;
}

/** Pure invert: before-doc + forward batch → inverse batch (reversed patch order). */
export function invertBatch(before: DiagramDocument, forward: EventBatch): EventBatch {
  let working = before;
  const inverse: EventPatch[] = [];
  for (const patch of forward.patches) {
    inverse.push(invertPatch(working, patch));
    working = applyPatch(working, patch);
  }
  return { patches: inverse.reverse() };
}

function applyPatch(doc: DiagramDocument, patch: EventPatch): DiagramDocument {
  if (isSyncEvent(patch)) {
    return applySyncViaWasm(doc, [patch]);
  }
  if (isDocumentStructurePatch(patch)) {
    return applyStructurePatch(doc, patch);
  }
  throw new Error(
    `applyBatch: unknown patch type '${String((patch as { type?: unknown }).type)}'`,
  );
}

function applySyncViaWasm(doc: DiagramDocument, events: readonly SyncEvent[]): DiagramDocument {
  const engine = getWasmDocEngine();
  engine.loadDocument(doc);
  let ts = engine.getClock();
  const ops = syncEventsToOps(events, { next: () => ++ts }, "_apply");
  if (ops.length === 0) {
    return engine.exportDocument();
  }
  const result = engine.applyOps(ops);
  if (!result.success) {
    const msg = result.errors?.[0]?.message ?? "apply failed";
    throw new Error(`applySyncEvent failed: ${msg}`);
  }
  return engine.exportDocument();
}

// ─── Internal SyncEvent → CrdtOp conversion (inlined from removed eventDesugarer) ──

interface InternalClock {
  next(): number;
}

/** Convert a batch of SyncEvents to CrdtOps (private to eventProcessor). */
function syncEventsToOps(
  events: readonly SyncEvent[],
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const ops: CrdtOp[] = [];
  for (const event of events) {
    const eventOps = syncEventToOps(event, clock, peerId);
    for (const op of eventOps) {
      ops.push(op);
    }
  }
  return ops;
}

type InternalHandler<K extends SyncEventType> = (
  event: {
    readonly type: K;
    readonly bus: DiagramEventMap[K];
    readonly node?: NodeRecord | null;
    readonly connector?: ConnectorRecord | null;
  },
  clock: InternalClock,
  peerId: string,
) => CrdtOp[];

type InternalHandlerMap = { [K in SyncEventType]?: InternalHandler<K> };

const SYNC_HANDLERS: InternalHandlerMap = {
  "node:moved": desugarNodeMoved,
  "node:added": desugarNodeAdded,
  "node:removed": desugarNodeRemoved,
  "node:rotated": desugarNodeRotated,
  "node:scaled": desugarNodeScaled,
  "node:zChanged": desugarNodeZChanged,
  "node:styled": desugarNodeStyled,
  "connector:added": desugarConnectorAdded,
  "connector:removed": desugarConnectorRemoved,
  "connector:styled": desugarConnectorStyled,
  "connector:zChanged": desugarConnectorZChanged,
  "connector:routingChanged": desugarConnectorRoutingChanged,
  "connector:waypoint:added": desugarConnectorWaypointChanged,
  "connector:waypoint:moved": desugarConnectorWaypointChanged,
  "connector:waypoint:removed": desugarConnectorWaypointChanged,
  "connector:endpoint:changed": desugarConnectorEndpointChanged,
};

function syncEventToOps(event: SyncEvent, clock: InternalClock, peerId: string): CrdtOp[] {
  const handler = SYNC_HANDLERS[event.type];
  if (!handler) return [];
  return handler(event as never, clock, peerId);
}

function desugarNodeMoved(
  event: { readonly bus: DiagramEventMap["node:moved"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { nodeId, previousBounds, newBounds } = event.bus;
  const ops: CrdtOp[] = [];
  const boundsFields: (keyof Rect)[] = ["x", "y", "width", "height"];
  for (const field of boundsFields) {
    if (previousBounds[field] !== newBounds[field]) {
      ops.push({
        op: "set",
        path: `/nodes/${nodeId}/bounds/${field}`,
        value: newBounds[field],
        ts: clock.next(),
        peer: peerId,
      });
    }
  }
  return ops;
}

function desugarNodeAdded(
  event: { readonly bus: DiagramEventMap["node:added"]; readonly node?: NodeRecord | null },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { nodeId } = event.bus;
  if (!event.node) return [];
  return [
    {
      op: "insert",
      path: "/nodes",
      id: String(nodeId),
      value: event.node as unknown as Record<string, unknown>,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarNodeRemoved(
  event: { readonly bus: DiagramEventMap["node:removed"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "delete",
      path: "/nodes",
      id: String(event.bus.nodeId),
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarNodeRotated(
  event: { readonly bus: DiagramEventMap["node:rotated"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "set",
      path: `/nodes/${event.bus.nodeId}/rotation`,
      value: event.bus.newRotation,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarNodeScaled(
  event: { readonly bus: DiagramEventMap["node:scaled"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { nodeId, previousScaleX, previousScaleY, newScaleX, newScaleY } = event.bus;
  const ops: CrdtOp[] = [];
  if (previousScaleX !== newScaleX) {
    ops.push({
      op: "set",
      path: `/nodes/${nodeId}/scaleX`,
      value: newScaleX,
      ts: clock.next(),
      peer: peerId,
    });
  }
  if (previousScaleY !== newScaleY) {
    ops.push({
      op: "set",
      path: `/nodes/${nodeId}/scaleY`,
      value: newScaleY,
      ts: clock.next(),
      peer: peerId,
    });
  }
  return ops;
}

function desugarNodeZChanged(
  event: { readonly bus: DiagramEventMap["node:zChanged"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "set",
      path: `/nodes/${event.bus.nodeId}/zIndex`,
      value: event.bus.newZIndex,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarNodeStyled(
  event: { readonly bus: DiagramEventMap["node:styled"]; readonly node?: NodeRecord | null },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { nodeId } = event.bus;
  if (!event.node) return [];
  const ops: CrdtOp[] = [];
  ops.push({
    op: "set",
    path: `/nodes/${nodeId}/style`,
    value: event.node.style as unknown,
    ts: clock.next(),
    peer: peerId,
  });
  ops.push({
    op: "set",
    path: `/nodes/${nodeId}/label`,
    value: event.node.label as unknown,
    ts: clock.next(),
    peer: peerId,
  });
  if (event.node.data !== undefined) {
    ops.push({
      op: "set",
      path: `/nodes/${nodeId}/data`,
      value: event.node.data as unknown,
      ts: clock.next(),
      peer: peerId,
    });
  }
  // Bounds can change with image payload updates (resize to natural aspect).
  ops.push({
    op: "set",
    path: `/nodes/${nodeId}/bounds`,
    value: event.node.bounds as unknown,
    ts: clock.next(),
    peer: peerId,
  });
  return ops;
}

function desugarConnectorAdded(
  event: { readonly bus: DiagramEventMap["connector:added"]; readonly connector?: ConnectorRecord | null },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { connectorId } = event.bus;
  if (!event.connector) return [];
  return [
    {
      op: "insert",
      path: "/connectors",
      id: String(connectorId),
      value: event.connector as unknown as Record<string, unknown>,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarConnectorRemoved(
  event: { readonly bus: DiagramEventMap["connector:removed"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "delete",
      path: "/connectors",
      id: String(event.bus.connectorId),
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarConnectorStyled(
  event: { readonly bus: DiagramEventMap["connector:styled"]; readonly connector?: ConnectorRecord | null },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { connectorId } = event.bus;
  if (!event.connector) return [];
  const ops: CrdtOp[] = [];
  ops.push({
    op: "set",
    path: `/connectors/${connectorId}/style`,
    value: event.connector.style as unknown,
    ts: clock.next(),
    peer: peerId,
  });
  if (event.connector.label !== undefined) {
    ops.push({
      op: "set",
      path: `/connectors/${connectorId}/label`,
      value: event.connector.label as unknown,
      ts: clock.next(),
      peer: peerId,
    });
  }
  if (event.connector.arrowStart !== undefined) {
    ops.push({
      op: "set",
      path: `/connectors/${connectorId}/arrowStart`,
      value: event.connector.arrowStart,
      ts: clock.next(),
      peer: peerId,
    });
  }
  if (event.connector.arrowEnd !== undefined) {
    ops.push({
      op: "set",
      path: `/connectors/${connectorId}/arrowEnd`,
      value: event.connector.arrowEnd,
      ts: clock.next(),
      peer: peerId,
    });
  }
  return ops;
}

function desugarConnectorZChanged(
  event: { readonly bus: DiagramEventMap["connector:zChanged"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "set",
      path: `/connectors/${event.bus.connectorId}/zIndex`,
      value: event.bus.newZIndex,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarConnectorRoutingChanged(
  event: { readonly bus: DiagramEventMap["connector:routingChanged"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  return [
    {
      op: "set",
      path: `/connectors/${event.bus.connectorId}/routing`,
      value: event.bus.newRouting,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarConnectorWaypointChanged(
  event: {
    readonly bus: DiagramEventMap["connector:waypoint:added"] | DiagramEventMap["connector:waypoint:moved"] | DiagramEventMap["connector:waypoint:removed"];
    readonly connector?: ConnectorRecord | null;
  },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const connectorId = event.bus.connectorId;
  if (!event.connector) return [];
  return [
    {
      op: "set",
      path: `/connectors/${connectorId}/waypoints`,
      value: event.connector.waypoints as unknown,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function desugarConnectorEndpointChanged(
  event: { readonly bus: DiagramEventMap["connector:endpoint:changed"] },
  clock: InternalClock,
  peerId: string,
): CrdtOp[] {
  const { connectorId, role, newEndpoint } = event.bus;
  return [
    {
      op: "set",
      path: `/connectors/${connectorId}/${role}`,
      value: newEndpoint as unknown,
      ts: clock.next(),
      peer: peerId,
    },
  ];
}

function applyStructurePatch(
  doc: DiagramDocument,
  patch: DocumentStructurePatch,
): DiagramDocument {
  switch (patch.type) {
    case "group:added":
      return addGroup(doc, patch.group);
    case "group:removed":
      return removeGroup(doc, patch.groupId);
    case "group:updated":
      return updateGroup(doc, patch.groupId, patch.patch);
    case "document:defaultsChanged":
      return { ...doc, defaults: { ...patch.defaults } };
    case "document:customColorsChanged": {
      const next = normalizeDocumentCustomColors(patch.customColors);
      if (next.length === 0) {
        const { customColors: _removed, ...rest } = doc;
        return rest;
      }
      return { ...doc, customColors: next };
    }
    default: {
      const _exhaustive: never = patch;
      void _exhaustive;
      throw new Error("applyStructurePatch: unsupported structure patch");
    }
  }
}

function invertPatch(before: DiagramDocument, patch: EventPatch): EventPatch {
  if (isSyncEvent(patch)) {
    return invertSyncEvent(before, patch);
  }
  if (isDocumentStructurePatch(patch)) {
    return invertStructurePatch(before, patch);
  }
  throw new Error(
    `invertBatch: unknown patch type '${String((patch as { type?: unknown }).type)}'`,
  );
}

function invertSyncEvent(before: DiagramDocument, event: SyncEvent): SyncEvent {
  switch (event.type) {
    case "node:added": {
      const nodeId = event.node?.id ?? event.bus.nodeId;
      return {
        type: "node:removed",
        bus: { nodeId },
      };
    }
    case "node:removed": {
      const node = requireNode(before, event.bus.nodeId, "invertBatch");
      return {
        type: "node:added",
        bus: { nodeId: node.id },
        node,
      };
    }
    case "node:moved": {
      // Prefer bus.previousBounds so inverse stays correct when the store was
      // already preview-mutated to newBounds before execute (gesture commit).
      return {
        type: "node:moved",
        bus: {
          nodeId: event.bus.nodeId,
          previousBounds: event.bus.newBounds,
          newBounds: event.bus.previousBounds,
        },
      };
    }
    case "node:rotated": {
      return {
        type: "node:rotated",
        bus: {
          nodeId: event.bus.nodeId,
          previousRotation: event.bus.newRotation,
          newRotation: event.bus.previousRotation,
        },
      };
    }
    case "node:scaled": {
      return {
        type: "node:scaled",
        bus: {
          nodeId: event.bus.nodeId,
          previousScaleX: event.bus.newScaleX,
          previousScaleY: event.bus.newScaleY,
          newScaleX: event.bus.previousScaleX,
          newScaleY: event.bus.previousScaleY,
        },
      };
    }
    case "node:zChanged": {
      return {
        type: "node:zChanged",
        bus: {
          nodeId: event.bus.nodeId,
          previousZIndex: event.bus.newZIndex,
          newZIndex: event.bus.previousZIndex,
        },
      };
    }
    case "node:styled": {
      const previous = requireNode(before, event.bus.nodeId, "invertBatch");
      return {
        type: "node:styled",
        bus: { nodeId: previous.id },
        node: previous,
      };
    }
    case "connector:added": {
      const connectorId = event.connector?.id ?? event.bus.connectorId;
      return {
        type: "connector:removed",
        bus: { connectorId },
      };
    }
    case "connector:removed": {
      const connector = requireConnector(before, event.bus.connectorId, "invertBatch");
      return {
        type: "connector:added",
        bus: { connectorId: connector.id },
        connector,
      };
    }
    case "connector:zChanged": {
      const previousZ = event.bus.previousZIndex;
      const nextZ = event.bus.newZIndex;
      const base =
        event.connector ??
        requireConnector(before, event.bus.connectorId, "invertBatch");
      return {
        type: "connector:zChanged",
        bus: {
          connectorId: event.bus.connectorId,
          previousZIndex: nextZ,
          newZIndex: previousZ,
        },
        connector: { ...base, zIndex: previousZ },
      };
    }
    case "connector:endpoint:changed": {
      const base =
        event.connector ??
        requireConnector(before, event.bus.connectorId, "invertBatch");
      const restored =
        event.bus.role === "source"
          ? { ...base, source: event.bus.previousEndpoint }
          : { ...base, target: event.bus.previousEndpoint };
      return {
        type: "connector:endpoint:changed",
        bus: {
          connectorId: event.bus.connectorId,
          role: event.bus.role,
          previousEndpoint: event.bus.newEndpoint,
          newEndpoint: event.bus.previousEndpoint,
        },
        connector: restored,
      };
    }
    case "connector:styled":
    case "connector:routingChanged":
    case "connector:waypoint:added":
    case "connector:waypoint:moved":
    case "connector:waypoint:removed": {
      const previous = requireConnector(before, event.bus.connectorId, "invertBatch");
      return {
        type: event.type,
        bus: event.bus,
        connector: previous,
      } as SyncEvent;
    }
    default: {
      const _exhaustive: never = event;
      void _exhaustive;
      throw new Error("invertBatch: unsupported sync event");
    }
  }
}

function invertStructurePatch(
  before: DiagramDocument,
  patch: DocumentStructurePatch,
): DocumentStructurePatch {
  switch (patch.type) {
    case "group:added":
      return { type: "group:removed", groupId: patch.group.id };
    case "group:removed": {
      const group = requireGroup(before, patch.groupId, "invertBatch");
      return { type: "group:added", group };
    }
    case "group:updated": {
      const previous = requireGroup(before, patch.groupId, "invertBatch");
      const { id: _id, ...rest } = previous;
      return { type: "group:updated", groupId: patch.groupId, patch: rest };
    }
    case "document:defaultsChanged": {
      const previous =
        before.defaults !== undefined
          ? { ...before.defaults }
          : { ...FALLBACK_DIAGRAM_DEFAULTS };
      return { type: "document:defaultsChanged", defaults: previous };
    }
    case "document:customColorsChanged":
      return {
        type: "document:customColorsChanged",
        customColors: [...(before.customColors ?? [])],
      };
    default: {
      const _exhaustive: never = patch;
      void _exhaustive;
      throw new Error("invertBatch: unsupported structure patch");
    }
  }
}

function addGroup(doc: DiagramDocument, group: SelectionGroupRecord): DiagramDocument {
  if (findGroup(doc, group.id) !== undefined) {
    throw new Error(`addGroup failed: a group with id '${group.id}' already exists in the document`);
  }
  return { ...doc, groups: [...(doc.groups ?? []), group] };
}

function removeGroup(doc: DiagramDocument, id: GroupId): DiagramDocument {
  requireGroup(doc, id, "removeGroup");
  const remaining = (doc.groups ?? []).filter((group) => group.id !== id);
  if (remaining.length === 0) {
    const { groups: _removed, ...rest } = doc;
    return rest;
  }
  return { ...doc, groups: remaining };
}

function updateGroup(
  doc: DiagramDocument,
  id: GroupId,
  patch: Partial<SelectionGroupRecord>,
): DiagramDocument {
  const previous = requireGroup(doc, id, "updateGroup");
  const next: SelectionGroupRecord = { ...previous, ...patch, id: previous.id };
  return {
    ...doc,
    groups: (doc.groups ?? []).map((group) => (group.id === id ? next : group)),
  };
}

function findNode(doc: DiagramDocument, id: NodeId): NodeRecord | undefined {
  return doc.nodes.find((node) => node.id === id);
}

function findConnector(doc: DiagramDocument, id: ConnectorId): ConnectorRecord | undefined {
  return doc.connectors.find((connector) => connector.id === id);
}

function findGroup(doc: DiagramDocument, id: GroupId): SelectionGroupRecord | undefined {
  return (doc.groups ?? []).find((group) => group.id === id);
}

function requireNode(doc: DiagramDocument, id: NodeId, operation: string): NodeRecord {
  const node = findNode(doc, id);
  if (node === undefined) {
    throw new Error(`${operation} failed: no node with id '${id}' exists in the document`);
  }
  return node;
}

function requireConnector(
  doc: DiagramDocument,
  id: ConnectorId,
  operation: string,
): ConnectorRecord {
  const connector = findConnector(doc, id);
  if (connector === undefined) {
    throw new Error(`${operation} failed: no connector with id '${id}' exists in the document`);
  }
  return connector;
}

function requireGroup(
  doc: DiagramDocument,
  id: GroupId,
  operation: string,
): SelectionGroupRecord {
  const group = findGroup(doc, id);
  if (group === undefined) {
    throw new Error(`${operation} failed: no group with id '${id}' exists in the document`);
  }
  return group;
}
