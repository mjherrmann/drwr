/**
 * Document_Store adapter — commits an EventBatch via existing store mutators
 * so Diagram_Event_Bus emits stay correct (design option B).
 *
 * Pure apply lives in eventProcessor.ts (no store imports). Callers that need
 * Event_Origin semantics wrap this in engine.withOrigin(...).
 */

import type { IDocumentStore } from "../store/DocumentStore";
import type { ConnectorRecord } from "../types";
import {
  isDocumentStructurePatch,
  isSyncEvent,
  type DocumentStructurePatch,
  type EventBatch,
  type EventPatch,
  type SyncEvent,
} from "./eventBatch";
import { debugEvent } from "./eventDebug";
import { applyBatch } from "./eventProcessor";

/**
 * Validate the batch with pure applyBatch, then walk patches through store
 * mutators. On mutator failure, restore the pre-batch snapshot (atomicity).
 */
export function commitBatch(store: IDocumentStore, batch: EventBatch): void {
  // Fail fast without touching the store when the batch is invalid.
  applyBatch(store.getDocument(), batch);

  if (batch.patches.length === 0) return;

  debugEvent(
    `commitBatch (${batch.patches.length} patch${batch.patches.length === 1 ? "" : "es"})`,
    batch.patches.map((patch) => patch.type),
  );

  const snapshot = store.getDocument();
  try {
    for (const patch of batch.patches) {
      debugEvent(`  patch ${patch.type}`, patch);
      commitPatch(store, patch);
    }
  } catch (error) {
    store.replaceDocument(snapshot);
    throw error;
  }
}

function commitPatch(store: IDocumentStore, patch: EventPatch): void {
  if (isSyncEvent(patch)) {
    commitSyncEvent(store, patch);
    return;
  }
  if (isDocumentStructurePatch(patch)) {
    commitStructurePatch(store, patch);
    return;
  }
  throw new Error(
    `commitBatch: unknown patch type '${String((patch as { type?: unknown }).type)}'`,
  );
}

function commitSyncEvent(store: IDocumentStore, event: SyncEvent): void {
  switch (event.type) {
    case "node:added": {
      if (event.node == null) throw new Error("commitBatch: node:added missing node");
      store.addNode(event.node);
      return;
    }
    case "node:removed": {
      store.removeNode(event.bus.nodeId);
      return;
    }
    case "node:moved": {
      store.updateNode(event.bus.nodeId, { bounds: event.bus.newBounds });
      return;
    }
    case "node:rotated": {
      store.updateNode(event.bus.nodeId, { rotation: event.bus.newRotation });
      return;
    }
    case "node:scaled": {
      store.updateNode(event.bus.nodeId, {
        scaleX: event.bus.newScaleX,
        scaleY: event.bus.newScaleY,
      });
      return;
    }
    case "node:zChanged": {
      store.updateNode(event.bus.nodeId, { zIndex: event.bus.newZIndex });
      return;
    }
    case "node:styled": {
      if (event.node == null) throw new Error("commitBatch: node:styled missing node");
      const { id: _id, ...patch } = event.node;
      store.updateNode(event.node.id, patch);
      return;
    }
    case "connector:added": {
      if (event.connector == null) {
        throw new Error("commitBatch: connector:added missing connector");
      }
      store.addConnector(event.connector);
      return;
    }
    case "connector:removed": {
      store.removeConnector(event.bus.connectorId);
      return;
    }
    case "connector:styled":
    case "connector:zChanged":
    case "connector:routingChanged":
    case "connector:waypoint:added":
    case "connector:waypoint:moved":
    case "connector:waypoint:removed":
    case "connector:endpoint:changed": {
      if (event.connector == null) {
        throw new Error(`commitBatch: ${event.type} missing connector`);
      }
      store.updateConnector(event.connector.id, connectorReplacePatch(event.connector));
      return;
    }
    default: {
      const _exhaustive: never = event;
      void _exhaustive;
      throw new Error("commitBatch: unsupported sync event");
    }
  }
}

function commitStructurePatch(store: IDocumentStore, patch: DocumentStructurePatch): void {
  switch (patch.type) {
    case "group:added":
      store.addGroup(patch.group);
      return;
    case "group:removed":
      store.removeGroup(patch.groupId);
      return;
    case "group:updated":
      store.updateGroup(patch.groupId, patch.patch);
      return;
    case "document:defaultsChanged":
      store.updateDefaults(patch.defaults);
      return;
    case "document:customColorsChanged":
      store.updateCustomColors(patch.customColors);
      return;
    default: {
      const _exhaustive: never = patch;
      void _exhaustive;
      throw new Error("commitBatch: unsupported structure patch");
    }
  }
}

/**
 * Full-record connector patches must carry optional keys (even when undefined)
 * so Object.assign-style merges clear arrows/labels on invert.
 */
function connectorReplacePatch(connector: ConnectorRecord): Partial<ConnectorRecord> {
  const { id: _id, ...rest } = connector;
  // Cast: exactOptionalPropertyTypes rejects explicit `undefined` on optional keys,
  // but updateConnector merge needs those keys present to clear arrows/labels.
  return {
    ...rest,
    arrowStart: connector.arrowStart,
    arrowEnd: connector.arrowEnd,
    label: connector.label,
  } as unknown as Partial<ConnectorRecord>;
}
