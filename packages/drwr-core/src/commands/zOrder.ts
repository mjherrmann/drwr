/**
 * Z-order helpers — bring forward / send backward for nodes and connectors in
 * one shared stacking space.
 *
 * Paint order is a single list (connectors + nodes) sorted by `zIndex`. Menu
 * actions move an item to a new index in that list, then densify ranks to
 * `0..n-1` so the visual stack matches list order. Frame-band nodes stay below
 * all non-frame nodes and connectors (Frame_Z_Band).
 */

import {
  createZIndexSceneCommand,
  type SceneZIndexEntry,
  type ZIndexSceneCommand,
} from "../history";
import type { NodeRegistry } from "../plugins/types";
import { compareSceneDrawItems, type SceneDrawItem } from "../render/scene";
import type { IDocumentStore } from "../store";
import type { ConnectorId, NodeId } from "../types";
import {
  clampStackIndexForBand,
  countFrameStackItems,
  isFrameStackItem,
  partitionStackByFrameBand,
} from "./frameZBand";

export type ZOrderCommand = ZIndexSceneCommand;

type StackTarget =
  | { readonly kind: "node"; readonly id: NodeId }
  | { readonly kind: "connector"; readonly id: ConnectorId };

function sortedStack(store: IDocumentStore): SceneDrawItem[] {
  const doc = store.getDocument();
  const items: SceneDrawItem[] = [
    ...doc.connectors.map(
      (connector, index): SceneDrawItem => ({
        kind: "connector",
        connector,
        zIndex: connector.zIndex,
        index,
      }),
    ),
    ...doc.nodes.map(
      (node, index): SceneDrawItem => ({
        kind: "node",
        node,
        zIndex: node.zIndex,
        index,
      }),
    ),
  ];
  return items.sort(compareSceneDrawItems);
}

function matchesTarget(item: SceneDrawItem, target: StackTarget): boolean {
  return target.kind === "node"
    ? item.kind === "node" && item.node.id === target.id
    : item.kind === "connector" && item.connector.id === target.id;
}

function densifyEntries(stack: readonly SceneDrawItem[]): readonly SceneZIndexEntry[] {
  const entries: SceneZIndexEntry[] = [];
  stack.forEach((item, zIndex) => {
    if (item.kind === "node") {
      if (item.node.zIndex !== zIndex) {
        entries.push({
          kind: "node",
          id: item.node.id,
          previousZIndex: item.node.zIndex,
          newZIndex: zIndex,
        });
      }
      return;
    }
    if (item.connector.zIndex !== zIndex) {
      entries.push({
        kind: "connector",
        id: item.connector.id,
        previousZIndex: item.connector.zIndex,
        newZIndex: zIndex,
      });
    }
  });
  return entries;
}

function densifyWithFrameBand(
  stack: readonly SceneDrawItem[],
  registry: NodeRegistry | undefined,
): readonly SceneZIndexEntry[] {
  const ordered =
    registry === undefined ? stack : partitionStackByFrameBand(stack, registry);
  return densifyEntries(ordered);
}

function createStackMoveCommand(
  store: IDocumentStore,
  target: StackTarget,
  toIndex: number,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  const fromIndex = stack.findIndex((item) => matchesTarget(item, target));
  if (fromIndex < 0) return null;

  const clamped =
    registry === undefined
      ? Math.max(0, Math.min(stack.length - 1, toIndex))
      : clampStackIndexForBand(stack, fromIndex, toIndex, registry);
  if (fromIndex === clamped) return null;

  const next = [...stack];
  const [item] = next.splice(fromIndex, 1);
  if (item === undefined) return null;
  next.splice(clamped, 0, item);
  const entries = densifyWithFrameBand(next, registry);
  if (entries.length === 0) return null;
  return createZIndexSceneCommand(entries);
}

function createStackStepCommand(
  store: IDocumentStore,
  target: StackTarget,
  delta: 1 | -1,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  const fromIndex = stack.findIndex((item) => matchesTarget(item, target));
  if (fromIndex < 0) return null;
  return createStackMoveCommand(store, target, fromIndex + delta, registry);
}

function frontIndexForTarget(
  stack: readonly SceneDrawItem[],
  target: StackTarget,
  registry: NodeRegistry | undefined,
): number {
  const fromIndex = stack.findIndex((item) => matchesTarget(item, target));
  if (fromIndex < 0) return stack.length - 1;
  if (registry === undefined) return stack.length - 1;
  const item = stack[fromIndex]!;
  if (isFrameStackItem(item, registry)) {
    return Math.max(0, countFrameStackItems(stack, registry) - 1);
  }
  return stack.length - 1;
}

function backIndexForTarget(
  stack: readonly SceneDrawItem[],
  target: StackTarget,
  registry: NodeRegistry | undefined,
): number {
  const fromIndex = stack.findIndex((item) => matchesTarget(item, target));
  if (fromIndex < 0) return 0;
  if (registry === undefined) return 0;
  const item = stack[fromIndex]!;
  if (isFrameStackItem(item, registry)) return 0;
  return countFrameStackItems(stack, registry);
}

export function createBringForwardCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return createStackStepCommand(store, { kind: "node", id: nodeId }, 1, registry);
}

export function createSendBackwardCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return createStackStepCommand(store, { kind: "node", id: nodeId }, -1, registry);
}

export function createBringToFrontCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  return createStackMoveCommand(
    store,
    { kind: "node", id: nodeId },
    frontIndexForTarget(stack, { kind: "node", id: nodeId }, registry),
    registry,
  );
}

export function createSendToBackCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  return createStackMoveCommand(
    store,
    { kind: "node", id: nodeId },
    backIndexForTarget(stack, { kind: "node", id: nodeId }, registry),
    registry,
  );
}

export function createBringConnectorForwardCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return createStackStepCommand(
    store,
    { kind: "connector", id: connectorId },
    1,
    registry,
  );
}

export function createSendConnectorBackwardCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return createStackStepCommand(
    store,
    { kind: "connector", id: connectorId },
    -1,
    registry,
  );
}

export function createBringConnectorToFrontCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  return createStackMoveCommand(
    store,
    { kind: "connector", id: connectorId },
    frontIndexForTarget(stack, { kind: "connector", id: connectorId }, registry),
    registry,
  );
}

export function createSendConnectorToBackCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  const stack = sortedStack(store);
  return createStackMoveCommand(
    store,
    { kind: "connector", id: connectorId },
    backIndexForTarget(stack, { kind: "connector", id: connectorId }, registry),
    registry,
  );
}
