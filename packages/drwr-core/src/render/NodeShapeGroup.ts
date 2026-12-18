/**
 * Node_Shape_Group — wraps plugin renderers so shapes draw in local space inside
 * a transform group. Plugins never apply their own rotation/scale (Requirement
 * 10.5); this group owns the node transform for both backends.
 *
 * Transform order (pivot = center of Base_Bounds):
 *   translate(bounds.x, bounds.y)
 *     → translate(w/2, h/2) → rotate(θ) → scale(sx, sy) → translate(-w/2, -h/2)
 *     → drawLocal in 0..w × 0..h
 *
 * SVG uses two nested `<g>` groups (outer position, inner rotate/scale); Canvas
 * replays the same sequence on the context stack. Both derive from the shared
 * {@link NodeShapeGroup.toMatrix}, guaranteeing cross-backend parity (Property 8).
 */

import { buildNodeTransformMatrix, type AffineMatrix } from "../geometry";
import type { NodeRecord, Point } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEG_TO_RAD = Math.PI / 180;

export interface NodeTransform {
  readonly rotationDeg: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly pivot: Point;
}

export class NodeShapeGroup {
  /** The rotate/scale transform for a node, with pivot at the Base_Bounds center. */
  static buildTransform(node: NodeRecord): NodeTransform {
    return {
      rotationDeg: node.rotation,
      scaleX: node.scaleX,
      scaleY: node.scaleY,
      pivot: { x: node.bounds.width / 2, y: node.bounds.height / 2 },
    };
  }

  /** Canonical local→world affine matrix (shared by both backends and hit testing). */
  static toMatrix(node: NodeRecord): AffineMatrix {
    return buildNodeTransformMatrix(node);
  }

  /** Outer `<g>` transform: world position from the Base_Bounds origin. */
  static outerSvgTransform(node: NodeRecord): string {
    return `translate(${node.bounds.x}, ${node.bounds.y})`;
  }

  /** Inner `<g>` transform: pivot-centered rotate + scale. */
  static innerSvgTransform(node: NodeRecord): string {
    const { pivot, rotationDeg, scaleX, scaleY } = NodeShapeGroup.buildTransform(node);
    return (
      `translate(${pivot.x}, ${pivot.y}) ` +
      `rotate(${rotationDeg}) ` +
      `scale(${scaleX}, ${scaleY}) ` +
      `translate(${-pivot.x}, ${-pivot.y})`
    );
  }

  /** Create the outer + inner `<g>` under `parent`; return the inner group for `drawLocal`. */
  static createSvg(parent: SVGGElement, node: NodeRecord): SVGGElement {
    const outer = parent.ownerDocument.createElementNS(SVG_NS, "g");
    outer.setAttribute("data-node-id", String(node.id));
    outer.setAttribute("transform", NodeShapeGroup.outerSvgTransform(node));

    const inner = parent.ownerDocument.createElementNS(SVG_NS, "g");
    inner.setAttribute("data-node-transform", "rotate-scale");
    inner.setAttribute("transform", NodeShapeGroup.innerSvgTransform(node));

    outer.appendChild(inner);
    parent.appendChild(outer);
    return inner;
  }

  /** Save the context and apply the node transform; caller draws then calls {@link endCanvas}. */
  static beginCanvas(ctx: CanvasRenderingContext2D, node: NodeRecord): void {
    const { pivot, rotationDeg, scaleX, scaleY } = NodeShapeGroup.buildTransform(node);
    ctx.save();
    ctx.translate(node.bounds.x, node.bounds.y);
    ctx.translate(pivot.x, pivot.y);
    ctx.rotate(rotationDeg * DEG_TO_RAD);
    ctx.scale(scaleX, scaleY);
    ctx.translate(-pivot.x, -pivot.y);
  }

  static endCanvas(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }
}
