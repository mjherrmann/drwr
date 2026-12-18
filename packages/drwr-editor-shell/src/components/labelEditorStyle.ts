import type { CSSProperties } from "react";

import {
  LABEL_COLOR,
  effectiveHorizontalAlign,
  effectiveLabelFontFamily,
  effectiveLabelFontWeight,
  effectiveVerticalAlign,
  labelDomAnchorTransform,
  type DiagramLabel,
  type LabelHorizontalAlign,
  type NodeLabelEditorClientBox,
} from "@drwr/core";

function textAlignFor(align: LabelHorizontalAlign): CSSProperties["textAlign"] {
  switch (align) {
    case "left":
      return "left";
    case "right":
      return "right";
    default:
      return "center";
  }
}

/** Inline label editor positioning — matches canvas label anchor and scale. */
export function inlineLabelEditorStyle(options: {
  readonly clientX: number;
  readonly clientY: number;
  readonly label?: DiagramLabel;
  readonly labelFontSize: number;
  readonly labelColor?: string;
  readonly labelOpacity?: number;
  readonly fontScale?: number;
  readonly rotationDeg?: number;
}): CSSProperties {
  const h = effectiveHorizontalAlign(options.label);
  const v = effectiveVerticalAlign(options.label);
  const fontSize = options.labelFontSize * (options.fontScale ?? 1);
  const color = options.labelColor ?? LABEL_COLOR;

  return {
    position: "fixed",
    left: options.clientX,
    top: options.clientY,
    transform: labelDomAnchorTransform(h, v, options.rotationDeg ?? 0),
    textAlign: textAlignFor(h),
    fontFamily: effectiveLabelFontFamily(options.label),
    fontWeight: effectiveLabelFontWeight(options.label),
    fontSize,
    color,
    opacity: options.labelOpacity ?? 1,
    lineHeight: 1,
  };
}

/** Wrapped node label editor — fixed width/height box aligned to canvas word wrap. */
export function wrappedNodeLabelEditorStyle(
  box: NodeLabelEditorClientBox,
  labelColor: string = LABEL_COLOR,
  labelOpacity: number = 1,
  fontFamily?: string,
  fontWeight?: number,
): CSSProperties {
  return {
    position: "fixed",
    left: box.clientX,
    top: box.clientY,
    width: box.width,
    minHeight: box.contentHeight,
    transform: box.rotationDeg !== 0 ? `rotate(${box.rotationDeg}deg)` : undefined,
    transformOrigin: "top left",
    textAlign: textAlignFor(box.horizontalAlign),
    fontFamily: fontFamily ?? effectiveLabelFontFamily(undefined),
    fontWeight: fontWeight ?? effectiveLabelFontWeight(undefined),
    fontSize: box.fontSize,
    lineHeight: `${box.lineHeight}px`,
    color: labelColor,
    opacity: labelOpacity,
    resize: "none",
    overflow: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  };
}
