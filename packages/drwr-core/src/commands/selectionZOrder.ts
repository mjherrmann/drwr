/**
 * Z-order helpers for multi-node selections.
 *
 * Selected nodes move as a block in the shared document stack (nodes +
 * connectors). Unselected items keep their relative order; ranks are densified
 * to `0..n-1` after the move. Frame-band partition is applied on densify so
 * frames stay below non-frame nodes and connectors.
 */

import {
  createZIndexSceneCommand,
  type SceneZIndexEntry,
  type ZIndexSceneCommand,
} from "../history";
import type { NodeRegistry } from "../plugins/types";
import { compareSceneDrawItems, type SceneDrawItem } from "../render/scene";
import type { IDocumentStore } from "../store";
import type { NodeId } from "../types";
import { isFrameStackItem, partitionStackByFrameBand } from "./frameZBand";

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

function selectedNodeIds(nodeIds: readonly NodeId[]): ReadonlySet<NodeId> {
  return new Set(nodeIds);
}

function isSelectedNode(item: SceneDrawItem, selected: ReadonlySet<NodeId>): boolean {
  return item.kind === "node" && selected.has(item.node.id);
}

/**
 * Split a selection block into frame-band vs rest so "to back" / "to front"
 * respect Frame_Z_Band when a registry is supplied.
 */
function placeSelectedBlocks(
  stack: readonly SceneDrawItem[],
  selected: ReadonlySet<NodeId>,
  place: "front" | "back",
  registry: NodeRegistry | undefined,
): SceneDrawItem[] {
  const block = stack.filter((item) => isSelectedNode(item, selected));
  const rest = stack.filter((item) => !isSelectedNode(item, selected));
  if (registry === undefined) {
    return place === "front" ? [...rest, ...block] : [...block, ...rest];
  }

  const blockFrames = block.filter((item) => isFrameStackItem(item, registry));
  const blockRest = block.filter((item) => !isFrameStackItem(item, registry));
  const unselectedFrames = rest.filter((item) => isFrameStackItem(item, registry));
  const unselectedRest = rest.filter((item) => !isFrameStackItem(item, registry));

  if (place === "front") {
    return [
      ...unselectedFrames,
      ...blockFrames,
      ...unselectedRest,
      ...blockRest,
    ];
  }
  return [
    ...blockFrames,
    ...unselectedFrames,
    ...blockRest,
    ...unselectedRest,
  ];
}

function moveSelectedBlock(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  place: "front" | "back",
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  if (nodeIds.length === 0) return null;
  const selected = selectedNodeIds(nodeIds);
  const stack = sortedStack(store);
  const block = stack.filter((item) => isSelectedNode(item, selected));
  if (block.length === 0) return null;
  const next = placeSelectedBlocks(stack, selected, place, registry);
  const entries = densifyWithFrameBand(next, registry);
  if (entries.length === 0) return null;
  return createZIndexSceneCommand(entries);
}

function stepSelectedBlock(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  direction: "forward" | "backward",
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  if (nodeIds.length === 0) return null;
  const selected = selectedNodeIds(nodeIds);
  const stack = [...sortedStack(store)];
  let moved = false;

  if (direction === "forward") {
    for (let i = stack.length - 2; i >= 0; i -= 1) {
      const current = stack[i]!;
      const above = stack[i + 1]!;
      if (!isSelectedNode(current, selected) || isSelectedNode(above, selected)) continue;
      if (
        registry !== undefined &&
        isFrameStackItem(current, registry) &&
        !isFrameStackItem(above, registry)
      ) {
        continue;
      }
      if (
        registry !== undefined &&
        !isFrameStackItem(current, registry) &&
        isFrameStackItem(above, registry)
      ) {
        continue;
      }
      stack[i] = above;
      stack[i + 1] = current;
      moved = true;
    }
  } else {
    for (let i = 1; i < stack.length; i += 1) {
      const current = stack[i]!;
      const below = stack[i - 1]!;
      if (!isSelectedNode(current, selected) || isSelectedNode(below, selected)) continue;
      if (
        registry !== undefined &&
        !isFrameStackItem(current, registry) &&
        isFrameStackItem(below, registry)
      ) {
        continue;
      }
      if (
        registry !== undefined &&
        isFrameStackItem(current, registry) &&
        !isFrameStackItem(below, registry)
      ) {
        continue;
      }
      stack[i - 1] = current;
      stack[i] = below;
      moved = true;
    }
  }

  if (!moved) return null;
  const entries = densifyWithFrameBand(stack, registry);
  if (entries.length === 0) return null;
  return createZIndexSceneCommand(entries);
}

export function createBringSelectionToFrontCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return moveSelectedBlock(store, nodeIds, "front", registry);
}

export function createSendSelectionToBackCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return moveSelectedBlock(store, nodeIds, "back", registry);
}

export function createBringSelectionForwardCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return stepSelectedBlock(store, nodeIds, "forward", registry);
}

export function createSendSelectionBackwardCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  registry?: NodeRegistry,
): ZIndexSceneCommand | null {
  return stepSelectedBlock(store, nodeIds, "backward", registry);
}
