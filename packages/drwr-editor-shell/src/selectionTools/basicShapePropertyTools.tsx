/**
 * PropertiesPanel Tool_Library_Components for style / label (corner radius lives under Stroke).
 */

import {
  BatchSetLabelCommand,
  TOOL_CATEGORIES,
  createBatchSetConnectorLabelColorCommand,
  createBatchSetConnectorLabelFontFamilyCommand,
  createBatchSetConnectorLabelFontSizeCommand,
  createBatchSetConnectorLabelFontWeightCommand,
  createBatchSetConnectorLabelOpacityCommand,
  createBatchSetConnectorLabelTextCommand,
  createBatchSetConnectorLabelVerticalAdjustCommand,
  createBatchSetNodeLabelAlignmentCommand,
  createBatchSetNodeLabelColorCommand,
  createBatchSetNodeLabelFontFamilyCommand,
  createBatchSetNodeLabelFontSizeCommand,
  createBatchSetNodeLabelFontWeightCommand,
  createBatchSetNodeLabelOpacityCommand,
  createBatchSetNodeLabelTextCommand,
  createBatchSetNodeLabelVerticalAdjustCommand,
  createBatchUpdateConnectorStyleCommand,
  createBatchUpdateNodeStyleCommand,
} from "@drwr/core";
import type { SelectionToolUiProps } from "@drwr/react";
import {
  createBatchUpdateRectangleCornerRadiusCommand,
  effectiveWorldCornerRadius,
  maxAabbWorldCornerRadius,
} from "@drwr/plugin-shapes-basic";

import {
  commitSelectionToolGesture,
  executeSelectionToolCommit,
} from "../analytics";
import { STROKE_DASH_KINDS, type StrokeDashKind } from "../constants";
import { ColorPicker } from "../components/ColorPicker";
import {
  DEFAULT_LABEL_FONT_OPTION,
  FontPicker,
} from "../components/FontPicker";
import { LabelAlignmentGrid } from "../components/LabelAlignmentGrid";
import { RangeSlider } from "../components/RangeSlider";
import { VisualSelect } from "../components/VisualSelect";
import { dashOptions } from "../components/visualSelectIcons";
import {
  CORNER_RADIUS_MIN,
  CORNER_RADIUS_STEP,
  LABEL_SIZE_MAX,
  LABEL_SIZE_MIN,
  LABEL_SIZE_STEP,
  LABEL_VERTICAL_ADJUST_MAX,
  LABEL_VERTICAL_ADJUST_MIN,
  LABEL_VERTICAL_ADJUST_STEP,
  LABEL_WEIGHT_MAX,
  LABEL_WEIGHT_MIN,
  LABEL_WEIGHT_STEP,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  STROKE_WIDTH_STEP,
  agreedOf,
  asStrokeDashKind,
  commonOrFallback,
  labelEffective,
  resolveEligibleRecords,
  shouldShowLabelAlignmentGrid,
} from "./helpers";

const DASH_OPTIONS = dashOptions(STROKE_DASH_KINDS);

function executeMergedLabelCommands(
  engine: SelectionToolUiProps["engine"],
  tool: SelectionToolUiProps["tool"],
  selection: SelectionToolUiProps["selection"],
  commands: readonly BatchSetLabelCommand[],
): void {
  const entries = commands.flatMap((cmd) => cmd.entries);
  const merged = new BatchSetLabelCommand(entries);
  executeSelectionToolCommit(engine, tool, selection, merged);
}

export function StyleFillTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.nodes.length === 0) return null;

  const fillAgreed = agreedOf(eligible.nodes.map((n) => n.style.fill));
  const opacityAgreed = agreedOf(eligible.nodes.map((n) => n.style.fillOpacity));
  const fill = commonOrFallback(fillAgreed, "#ffffff");
  const fillOpacity = commonOrFallback(opacityAgreed, 1);

  const dispatch = (patch: { fill?: string; fillOpacity?: number }): void => {
    const cmd = createBatchUpdateNodeStyleCommand(
      engine.documentStore,
      eligible.nodeIds.map((nodeId) => ({ nodeId, patch })),
    );
    executeSelectionToolCommit(engine, tool, selection, cmd);
  };

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <ColorPicker
        aria-label="Fill"
        value={fill}
        opacity={fillOpacity}
        onChange={(color) => dispatch({ fill: color })}
        onOpacityChange={(opacity) => dispatch({ fillOpacity: opacity })}
      />
    </div>
  );
}

export function StyleStrokeTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.nodes.length === 0 && eligible.connectors.length === 0) return null;

  const strokes = [
    ...eligible.nodes.map((n) => n.style.stroke),
    ...eligible.connectors.map((c) => c.style.stroke),
  ];
  const widths = [
    ...eligible.nodes.map((n) => n.style.strokeWidth),
    ...eligible.connectors.map((c) => c.style.strokeWidth),
  ];
  const opacities = [
    ...eligible.nodes.map((n) => n.style.strokeOpacity),
    ...eligible.connectors.map((c) => c.style.opacity),
  ];
  const dashes = [
    ...eligible.nodes.map((n) => asStrokeDashKind(n.style.strokeDasharray)),
    ...eligible.connectors.map((c) => asStrokeDashKind(c.style.strokeDasharray)),
  ];
  const stroke = commonOrFallback(agreedOf(strokes), "#000000");
  const strokeWidth = commonOrFallback(agreedOf(widths), 1);
  const strokeOpacity = commonOrFallback(agreedOf(opacities), 1);
  const strokeType = commonOrFallback(agreedOf(dashes), "solid" as StrokeDashKind);

  const dispatch = (patch: {
    stroke?: string;
    strokeWidth?: number;
    opacity?: number;
    strokeDasharray?: StrokeDashKind;
  }): void => {
    commitSelectionToolGesture(tool, selection, () => {
      const store = engine.documentStore;
      let applied = false;
      if (eligible.nodeIds.length > 0) {
        const nodePatch: {
          stroke?: string;
          strokeWidth?: number;
          strokeOpacity?: number;
          strokeDasharray?: StrokeDashKind;
        } = {};
        if (patch.stroke !== undefined) nodePatch.stroke = patch.stroke;
        if (patch.strokeWidth !== undefined) nodePatch.strokeWidth = patch.strokeWidth;
        if (patch.opacity !== undefined) nodePatch.strokeOpacity = patch.opacity;
        if (patch.strokeDasharray !== undefined) {
          nodePatch.strokeDasharray = patch.strokeDasharray;
        }
        const nodeCmd = createBatchUpdateNodeStyleCommand(
          store,
          eligible.nodeIds.map((nodeId) => ({ nodeId, patch: nodePatch })),
        );
        if (!nodeCmd.isNoOp()) {
          engine.execute(nodeCmd);
          applied = true;
        }
      }
      if (eligible.connectorIds.length > 0) {
        const connectorPatch: {
          stroke?: string;
          strokeWidth?: number;
          opacity?: number;
          strokeDasharray?: StrokeDashKind;
        } = {};
        if (patch.stroke !== undefined) connectorPatch.stroke = patch.stroke;
        if (patch.strokeWidth !== undefined) connectorPatch.strokeWidth = patch.strokeWidth;
        if (patch.opacity !== undefined) connectorPatch.opacity = patch.opacity;
        if (patch.strokeDasharray !== undefined) {
          connectorPatch.strokeDasharray = patch.strokeDasharray;
        }
        const connectorCmd = createBatchUpdateConnectorStyleCommand(
          store,
          eligible.connectorIds.map((connectorId) => ({
            connectorId,
            patch: connectorPatch,
          })),
        );
        if (!connectorCmd.isNoOp()) {
          engine.execute(connectorCmd);
          applied = true;
        }
      }
      return applied;
    });
  };

  const cornerEligible = resolveEligibleRecords(
    engine,
    selection,
    TOOL_CATEGORIES.cornerRadius,
  );
  const showCornerRadius = cornerEligible.nodes.length > 0;
  const radii = showCornerRadius
    ? cornerEligible.nodes.map((n) => effectiveWorldCornerRadius(n))
    : [];
  const maxes = showCornerRadius
    ? cornerEligible.nodes.map((n) =>
        Math.max(CORNER_RADIUS_MIN, Math.floor(maxAabbWorldCornerRadius(n))),
      )
    : [];
  const cornerRadius = commonOrFallback(agreedOf(radii), 0);
  const cornerRadiusMax = maxes.length > 0 ? Math.min(...maxes) : CORNER_RADIUS_MIN;

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <div className="properties-stroke-row">
        <ColorPicker
          aria-label="Stroke"
          value={stroke}
          opacity={strokeOpacity}
          onChange={(color) => dispatch({ stroke: color })}
          onOpacityChange={(opacity) => dispatch({ opacity })}
        />
        <VisualSelect
          aria-label="Stroke type"
          value={strokeType}
          options={DASH_OPTIONS}
          onChange={(next) => dispatch({ strokeDasharray: next })}
        />
        <label className="properties-inline-control properties-stroke-row__width">
          <span className="properties-inline-control__row">
            Width
            <span className="properties-inline-control__value" aria-hidden="true">
              {strokeWidth}
            </span>
          </span>
          <RangeSlider
            className="properties-inline-slider"
            aria-label="Stroke width"
            min={STROKE_WIDTH_MIN}
            max={STROKE_WIDTH_MAX}
            step={STROKE_WIDTH_STEP}
            value={strokeWidth}
            onChange={(width) => dispatch({ strokeWidth: width })}
          />
        </label>
      </div>
      {showCornerRadius ? (
        <label className="properties-inline-control">
          <span className="properties-inline-control__row">
            Corner radius
            <span className="properties-inline-control__value" aria-hidden="true">
              {cornerRadius}
            </span>
          </span>
          <RangeSlider
            className="properties-inline-slider"
            aria-label="Corner radius"
            min={CORNER_RADIUS_MIN}
            max={Math.max(CORNER_RADIUS_MIN, cornerRadiusMax)}
            step={CORNER_RADIUS_STEP}
            value={Math.min(cornerRadius, cornerRadiusMax)}
            onChange={(radius) => {
              const cmd = createBatchUpdateRectangleCornerRadiusCommand(
                engine.documentStore,
                cornerEligible.nodeIds.map((nodeId) => ({ nodeId, newRadius: radius })),
              );
              executeSelectionToolCommit(
                engine,
                { toolId: tool.toolId, category: TOOL_CATEGORIES.cornerRadius },
                selection,
                cmd,
              );
            }}
          />
        </label>
      ) : null}
    </div>
  );
}

export function LabelTextTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.nodes.length === 0 && eligible.connectors.length === 0) return null;

  const texts = [
    ...eligible.nodes.map((n) => n.label.text),
    ...eligible.connectors.map((c) => c.label?.text ?? ""),
  ];
  const agreed = agreedOf(texts);
  const display = agreed.kind === "common" ? agreed.value : "";
  const keySeed = `${eligible.nodeIds.join(",")}|${eligible.connectorIds.join(",")}|${display}|${agreed.kind}`;

  return (
    <label className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <input
        type="text"
        aria-label="Label text"
        defaultValue={display}
        placeholder={agreed.kind === "mixed" ? "Mixed" : undefined}
        key={keySeed}
        onBlur={(e) => {
          const text = e.target.value;
          const store = engine.documentStore;
          const commands: BatchSetLabelCommand[] = [];
          if (eligible.nodeIds.length > 0) {
            commands.push(createBatchSetNodeLabelTextCommand(store, eligible.nodeIds, text));
          }
          if (eligible.connectorIds.length > 0) {
            commands.push(
              createBatchSetConnectorLabelTextCommand(store, eligible.connectorIds, text),
            );
          }
          executeMergedLabelCommands(engine, tool, selection, commands);
        }}
      />
    </label>
  );
}

/** Font-family picker and label alignment (nodes only) on one row. */
export function LabelFontTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.nodes.length === 0 && eligible.connectors.length === 0) return null;

  const families = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).fontFamily),
    ...eligible.connectors.map((c) => labelEffective(engine, c).fontFamily),
  ];
  const fontFamily = commonOrFallback(
    agreedOf(families),
    DEFAULT_LABEL_FONT_OPTION.value,
  );

  const showAlign = shouldShowLabelAlignmentGrid(
    eligible.nodes,
    engine.pluginHost.nodeRegistry,
  );
  const aligns = eligible.nodes.map((n) => ({
    align: n.label.align ?? "center",
    verticalAlign: n.label.verticalAlign ?? "middle",
  }));
  const agreedAlign = agreedOf(
    aligns,
    (a, b) => a.align === b.align && a.verticalAlign === b.verticalAlign,
  );
  const alignLabel =
    agreedAlign.kind === "common"
      ? {
          text: "",
          align: agreedAlign.value.align,
          verticalAlign: agreedAlign.value.verticalAlign,
        }
      : { text: "", align: "center" as const, verticalAlign: "middle" as const };

  const dispatchFontFamily = (next: string): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelFontFamilyCommand(store, eligible.nodeIds, next));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontFamilyCommand(store, eligible.connectorIds, next),
      );
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  return (
    <div className="properties-label-font-row">
      <div className="properties-label-font-row__font">
        <span className="properties-inline-control__caption">Font</span>
        <FontPicker
          aria-label="Label font"
          value={fontFamily}
          onChange={dispatchFontFamily}
        />
      </div>
      {showAlign ? (
        <LabelAlignmentGrid
          label={alignLabel}
          onSelect={(align, verticalAlign) => {
            const cmd = createBatchSetNodeLabelAlignmentCommand(
              engine.documentStore,
              eligible.nodeIds,
              align,
              verticalAlign,
              engine.pluginHost.nodeRegistry,
            );
            executeSelectionToolCommit(engine, tool, selection, cmd);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Colour (+ opacity in picker), size, weight, and vertical adjust.
 * Alignment lives next to the font chooser ({@link LabelFontTool}).
 */
export function LabelPaintTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.nodes.length === 0 && eligible.connectors.length === 0) return null;

  const colors = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).color),
    ...eligible.connectors.map((c) => labelEffective(engine, c).color),
  ];
  const opacities = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).opacity),
    ...eligible.connectors.map((c) => labelEffective(engine, c).opacity),
  ];
  const sizes = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).fontSize),
    ...eligible.connectors.map((c) => labelEffective(engine, c).fontSize),
  ];
  const weights = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).fontWeight),
    ...eligible.connectors.map((c) => labelEffective(engine, c).fontWeight),
  ];
  const verticalAdjusts = [
    ...eligible.nodes.map((n) => labelEffective(engine, n).verticalAdjust),
    ...eligible.connectors.map((c) => labelEffective(engine, c).verticalAdjust),
  ];
  const color = commonOrFallback(agreedOf(colors), "#000000");
  const opacity = commonOrFallback(agreedOf(opacities), 1);
  const fontSize = commonOrFallback(agreedOf(sizes), 14);
  const fontWeight = commonOrFallback(agreedOf(weights), 400);
  const verticalAdjust = commonOrFallback(agreedOf(verticalAdjusts), 0);

  const dispatchColor = (next: string): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelColorCommand(store, eligible.nodeIds, next));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(createBatchSetConnectorLabelColorCommand(store, eligible.connectorIds, next));
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  const dispatchOpacity = (next: number): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelOpacityCommand(store, eligible.nodeIds, next));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelOpacityCommand(store, eligible.connectorIds, next),
      );
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  const dispatchSize = (next: number): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelFontSizeCommand(store, eligible.nodeIds, next));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontSizeCommand(store, eligible.connectorIds, next),
      );
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  const dispatchWeight = (next: number): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelFontWeightCommand(store, eligible.nodeIds, next));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontWeightCommand(store, eligible.connectorIds, next),
      );
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  const dispatchVerticalAdjust = (next: number): void => {
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(
        createBatchSetNodeLabelVerticalAdjustCommand(store, eligible.nodeIds, next),
      );
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelVerticalAdjustCommand(store, eligible.connectorIds, next),
      );
    }
    executeMergedLabelCommands(engine, tool, selection, commands);
  };

  return (
    <div className="properties-label-paint">
      <div className="properties-label-paint-row">
        <div className="properties-label-paint-row__colour">
          <ColorPicker
            aria-label="Label colour"
            value={color}
            opacity={opacity}
            onChange={dispatchColor}
            onOpacityChange={dispatchOpacity}
          />
        </div>
        <label className="properties-inline-control properties-label-paint-row__size">
          <span className="properties-inline-control__row">
            Size
            <span className="properties-inline-control__value" aria-hidden="true">
              {fontSize}
            </span>
          </span>
          <RangeSlider
            className="properties-inline-slider"
            aria-label="Label text size"
            min={LABEL_SIZE_MIN}
            max={LABEL_SIZE_MAX}
            step={LABEL_SIZE_STEP}
            value={fontSize}
            onChange={dispatchSize}
          />
        </label>
      </div>
      <div className="properties-label-paint-row">
        <label className="properties-inline-control properties-label-paint-row__weight">
          <span className="properties-inline-control__row">
            Weight
            <span className="properties-inline-control__value" aria-hidden="true">
              {fontWeight}
            </span>
          </span>
          <RangeSlider
            className="properties-inline-slider"
            aria-label="Label text weight"
            min={LABEL_WEIGHT_MIN}
            max={LABEL_WEIGHT_MAX}
            step={LABEL_WEIGHT_STEP}
            value={fontWeight}
            onChange={dispatchWeight}
          />
        </label>
        <label className="properties-inline-control properties-label-paint-row__adjust">
          <span className="properties-inline-control__row">
            Shift
            <span className="properties-inline-control__value" aria-hidden="true">
              {verticalAdjust}
            </span>
          </span>
          <RangeSlider
            className="properties-inline-slider"
            aria-label="Label vertical adjust"
            min={LABEL_VERTICAL_ADJUST_MIN}
            max={LABEL_VERTICAL_ADJUST_MAX}
            step={LABEL_VERTICAL_ADJUST_STEP}
            value={verticalAdjust}
            onChange={dispatchVerticalAdjust}
          />
        </label>
      </div>
    </div>
  );
}
