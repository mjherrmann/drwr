/**
 * Registry of node type definitions.
 *
 * Rejects duplicate `typeId` and incomplete renderer triads at registration
 * (Requirements 3.6–3.8). Provides bounds, ports, and hit-test delegation used by
 * the render surfaces and Hit_Tester.
 */

import { pointInTransformedRect } from "../geometry";
import type { NodeRecord, Point, Rect } from "../types";
import type {
  GetPortsContext,
  NodeRegistry,
  NodeTypeDefinition,
  PaletteItem,
  PortDefinition,
} from "./types";
import { assertNodeTriad } from "./validation";

export class DefaultNodeRegistry implements NodeRegistry {
  private readonly definitions = new Map<string, NodeTypeDefinition>();

  register(def: NodeTypeDefinition): void {
    if (this.definitions.has(def.typeId)) {
      throw new Error(
        `node type '${def.typeId}' registration failed: a node type with this id is already registered`,
      );
    }
    assertNodeTriad(def);
    this.definitions.set(def.typeId, def);
  }

  get(typeId: string): NodeTypeDefinition | undefined {
    return this.definitions.get(typeId);
  }

  has(typeId: string): boolean {
    return this.definitions.has(typeId);
  }

  getPaletteItems(): readonly PaletteItem[] {
    const items: PaletteItem[] = [];
    for (const def of this.definitions.values()) {
      if (def.palette !== undefined) items.push(def.palette);
    }
    return items;
  }

  getBounds(node: NodeRecord): Rect {
    // Base_Bounds is the intrinsic template size; scale/rotation are applied by
    // the transform layer, not stored in bounds.
    return node.bounds;
  }

  getPorts(node: NodeRecord, ctx?: GetPortsContext): readonly PortDefinition[] {
    const def = this.requireType(node);
    return def.getPorts(node, ctx);
  }

  hitTest(node: NodeRecord, worldPoint: Point): boolean {
    const def = this.get(node.type);
    if (def?.hitTest !== undefined) {
      return def.hitTest(node, worldPoint);
    }
    // Default: precise oriented/scaled-rectangle containment against Base_Bounds.
    return pointInTransformedRect(worldPoint, node);
  }

  private requireType(node: NodeRecord): NodeTypeDefinition {
    const def = this.definitions.get(node.type);
    if (def === undefined) {
      throw new Error(
        `node type '${node.type}' is not registered; register its plugin before using node '${node.id}'`,
      );
    }
    return def;
  }
}
