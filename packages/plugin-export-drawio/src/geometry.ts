import type { SerializedNode } from "@drwr/core";

/** Visual size and top-left for draw.io after applying scale around the base center. */
export interface DrawioNodeGeometry {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
}

/**
 * Map a drwr node (Base_Bounds + scale + rotation) to draw.io cell geometry.
 * Scale is baked into width/height so the visual center matches; rotation stays a style.
 */
export function nodeToDrawioGeometry(node: SerializedNode): DrawioNodeGeometry {
  const baseW = Math.max(node.bounds.width, 1);
  const baseH = Math.max(node.bounds.height, 1);
  const sx = Math.abs(node.scaleX) || 1;
  const sy = Math.abs(node.scaleY) || 1;
  const width = baseW * sx;
  const height = baseH * sy;
  const centerX = node.bounds.x + baseW / 2;
  const centerY = node.bounds.y + baseH / 2;
  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
    rotation: normalizeRotation(node.rotation),
  };
}

function normalizeRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const mod = ((degrees % 360) + 360) % 360;
  return mod === 0 ? 0 : mod;
}

/** Cardinal / corner / parametric port → draw.io exit/entry fractions. */
export function portToConnectionPoint(
  portId: string | undefined,
): { readonly x: number; readonly y: number } | undefined {
  if (portId === undefined || portId.length === 0) return undefined;

  switch (portId) {
    case "north":
      return { x: 0.5, y: 0 };
    case "east":
      return { x: 1, y: 0.5 };
    case "south":
      return { x: 0.5, y: 1 };
    case "west":
      return { x: 0, y: 0.5 };
    case "nw":
      return { x: 0, y: 0 };
    case "ne":
      return { x: 1, y: 0 };
    case "se":
      return { x: 1, y: 1 };
    case "sw":
      return { x: 0, y: 1 };
    default:
      break;
  }

  const parametric = /^p:([nesw]):([01](?:\.\d+)?)$/.exec(portId);
  if (parametric === null) return undefined;
  const edge = parametric[1]!;
  const t = clamp01(Number(parametric[2]));
  switch (edge) {
    case "n":
      return { x: t, y: 0 };
    case "e":
      return { x: 1, y: t };
    case "s":
      return { x: t, y: 1 };
    case "w":
      return { x: 0, y: t };
    default:
      return undefined;
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}
