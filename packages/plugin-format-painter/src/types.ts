/**
 * Style clipboard types for the Format Painter plugin.
 */

import type {
  ConnectorId,
  ConnectorStyle,
  LabelHorizontalAlign,
  NodeId,
  ShapeStyle,
} from "@drwr/core";

/** What kind of element was the copy source. */
export type ClipboardSourceKind = "node" | "connector";

export interface LabelStyleSnapshot {
  readonly fontSize?: number;
  readonly fontFamily?: string;
  readonly fontWeight?: number;
  readonly color?: string;
  readonly opacity?: number;
  readonly align?: LabelHorizontalAlign;
}

export interface StyleClipboard {
  readonly sourceKind: ClipboardSourceKind;
  readonly shapeStyle?: ShapeStyle;
  readonly connectorStyle?: ConnectorStyle;
  readonly labelStyle?: LabelStyleSnapshot;
  readonly cornerRadius?: number;
}

export interface PasteTargetSet {
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
}
