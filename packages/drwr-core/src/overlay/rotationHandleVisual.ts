/**
 * Rotation handle visual — stem, circular grip, and curved-arrow icon.
 * Distinct from resize-handle dots; sized for legibility at canvas zoom.
 */

import { screenSizeToWorld } from "../geometry";
import type { Point } from "../types";
import {
  OVERLAY_HANDLE_FILL_VAR,
  OVERLAY_HANDLE_STROKE_VAR,
  overlayColorAttr,
  readOverlayColor,
} from "../render/overlayColors";

const SVG_NS = "http://www.w3.org/2000/svg";
const STEM_WIDTH = 1.5;
const LINE_WIDTH = 2;
/** Visible grip radius (larger than resize-handle dots for recognition). */
export const ROTATION_HANDLE_VISUAL_RADIUS = 10;
const ARC_RADIUS = 6;
/** Arc length of the rotate icon — at least three-quarters of a full circle. */
const ARC_SWEEP = (Math.PI * 3) / 2;
const ARROW_SIZE = 3.5;

function rotationArcAngles(
  handle: Point,
  towardShape: Point,
): { start: number; end: number } {
  const toward = Math.atan2(towardShape.y - handle.y, towardShape.x - handle.x);
  // Leave the open gap centered on the stem (toward the shape).
  const gap = Math.PI * 2 - ARC_SWEEP;
  const start = toward + gap / 2;
  return { start, end: start + ARC_SWEEP };
}

function pointOnArc(center: Point, angle: number, zoom: number): Point {
  const arcRadius = screenSizeToWorld(ARC_RADIUS, zoom);
  return {
    x: center.x + arcRadius * Math.cos(angle),
    y: center.y + arcRadius * Math.sin(angle),
  };
}

function arcSvgPath(center: Point, start: number, end: number, zoom: number): string {
  const startPt = pointOnArc(center, start, zoom);
  const endPt = pointOnArc(center, end, zoom);
  const arcRadius = screenSizeToWorld(ARC_RADIUS, zoom);
  const largeArc = end - start > Math.PI ? 1 : 0;
  return `M ${startPt.x} ${startPt.y} A ${arcRadius} ${arcRadius} 0 ${largeArc} 1 ${endPt.x} ${endPt.y}`;
}

function arrowheadPoints(handle: Point, endAngle: number, zoom: number): [Point, Point, Point] {
  const tip = pointOnArc(handle, endAngle, zoom);
  const tangent = endAngle + Math.PI / 2;
  const arrowSize = screenSizeToWorld(ARROW_SIZE, zoom);
  const back = {
    x: tip.x - arrowSize * Math.cos(tangent),
    y: tip.y - arrowSize * Math.sin(tangent),
  };
  const wing = arrowSize * 0.65;
  const left = {
    x: back.x - wing * Math.cos(tangent - Math.PI / 2),
    y: back.y - wing * Math.sin(tangent - Math.PI / 2),
  };
  const right = {
    x: back.x - wing * Math.cos(tangent + Math.PI / 2),
    y: back.y - wing * Math.sin(tangent + Math.PI / 2),
  };
  return [left, tip, right];
}

function strokeSvgElement(el: SVGElement): void {
  el.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  el.setAttribute("stroke-width", String(LINE_WIDTH));
  el.setAttribute("vector-effect", "non-scaling-stroke");
  el.setAttribute("fill", "none");
  el.setAttribute("stroke-linecap", "round");
  el.setAttribute("stroke-linejoin", "round");
}

function drawStemSvg(parent: SVGGElement, anchor: Point, handle: Point): void {
  const line = parent.ownerDocument.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", String(anchor.x));
  line.setAttribute("y1", String(anchor.y));
  line.setAttribute("x2", String(handle.x));
  line.setAttribute("y2", String(handle.y));
  line.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  line.setAttribute("stroke-width", String(STEM_WIDTH));
  line.setAttribute("vector-effect", "non-scaling-stroke");
  line.setAttribute("data-rotation-handle", "stem");
  parent.appendChild(line);
}

function drawBackingCircleSvg(parent: SVGGElement, handle: Point, zoom: number): void {
  const circle = parent.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(handle.x));
  circle.setAttribute("cy", String(handle.y));
  circle.setAttribute("r", String(screenSizeToWorld(ROTATION_HANDLE_VISUAL_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_HANDLE_FILL_VAR));
  circle.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  circle.setAttribute("stroke-width", String(STEM_WIDTH));
  circle.setAttribute("vector-effect", "non-scaling-stroke");
  circle.setAttribute("data-rotation-handle", "backing");
  parent.appendChild(circle);
}

/** Draws stem, grip, and rotate-arrow icon at `handle`. */
export function drawRotationHandleSvg(
  parent: SVGGElement,
  handle: Point,
  towardShape: Point,
  zoom: number,
): void {
  const doc = parent.ownerDocument;
  const { start, end } = rotationArcAngles(handle, towardShape);

  drawStemSvg(parent, towardShape, handle);
  drawBackingCircleSvg(parent, handle, zoom);

  const arc = doc.createElementNS(SVG_NS, "path");
  arc.setAttribute("d", arcSvgPath(handle, start, end, zoom));
  strokeSvgElement(arc);
  arc.setAttribute("data-rotation-handle", "arc");
  parent.appendChild(arc);

  const [left, tip, right] = arrowheadPoints(handle, end, zoom);
  const arrow = doc.createElementNS(SVG_NS, "polygon");
  arrow.setAttribute(
    "points",
    [left, tip, right].map((p) => `${p.x},${p.y}`).join(" "),
  );
  arrow.setAttribute("fill", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  arrow.setAttribute("stroke", "none");
  arrow.setAttribute("data-rotation-handle", "arrow");
  parent.appendChild(arrow);
}

export function drawRotationHandleCanvas(
  ctx: CanvasRenderingContext2D,
  handle: Point,
  towardShape: Point,
  zoom: number,
): void {
  const { start, end } = rotationArcAngles(handle, towardShape);
  const visualRadius = screenSizeToWorld(ROTATION_HANDLE_VISUAL_RADIUS, zoom);
  const arcRadius = screenSizeToWorld(ARC_RADIUS, zoom);

  ctx.save();
  ctx.strokeStyle = readOverlayColor(OVERLAY_HANDLE_STROKE_VAR);
  ctx.fillStyle = readOverlayColor(OVERLAY_HANDLE_FILL_VAR);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.lineWidth = screenSizeToWorld(STEM_WIDTH, zoom);
  ctx.beginPath();
  ctx.moveTo(towardShape.x, towardShape.y);
  ctx.lineTo(handle.x, handle.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(handle.x, handle.y, visualRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.lineWidth = screenSizeToWorld(LINE_WIDTH, zoom);
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, arcRadius, start, end);
  ctx.stroke();

  const [left, tip, right] = arrowheadPoints(handle, end, zoom);
  ctx.fillStyle = readOverlayColor(OVERLAY_HANDLE_STROKE_VAR);
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
