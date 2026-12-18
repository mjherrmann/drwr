/**
 * Shared Style / Label / Connector field rows used for both document defaults
 * and selection apply. Same chrome either way; selection-only extras append
 * below when eligible targets exist.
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
  createBatchUpdateConnectorArrowsCommand,
  createBatchUpdateConnectorRoutingCommand,
  createBatchUpdateConnectorStyleCommand,
  createBatchUpdateNodeStyleCommand,
  createUpdateDocumentDefaultsCommand,
  effectiveConnectorCrossing,
  effectiveDiagramDefaults,
  type ArrowHeadKind,
  type ConnectorCrossingMode,
  type ConnectorRouting,
  type DiagramDefaults,
  type DiagramEngine,
  type SelectionState,
} from "@drwr/core";
import {
  useConnectorAuthoringDefaults,
  useDiagramEngine,
  useSelection,
} from "@drwr/react";
import {
  createBatchUpdateRectangleCornerRadiusCommand,
  effectiveWorldCornerRadius,
  maxAabbWorldCornerRadius,
} from "@drwr/plugin-shapes-basic";

import {
  commitSelectionToolGesture,
  executeSelectionToolCommit,
  trackEvent,
} from "../analytics";
import { ARROW_HEAD_KINDS, CROSSING_MODES, ROUTING_MODES, STROKE_DASH_KINDS, type StrokeDashKind } from "../constants";
import { ColorPicker } from "../components/ColorPicker";
import { FontPicker } from "../components/FontPicker";
import { LabelAlignmentGrid } from "../components/LabelAlignmentGrid";
import { RangeSlider } from "../components/RangeSlider";
import { VisualSelect } from "../components/VisualSelect";
import {
  arrowHeadOptions,
  crossingOptions,
  dashOptions,
  routingOptions,
} from "../components/visualSelectIcons";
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
import "../selectionTools/DiagramDefaultsTool.css";

const CROSSING_OPTIONS = crossingOptions(CROSSING_MODES);
const ROUTING_OPTIONS = routingOptions(ROUTING_MODES);
const ARROW_END_OPTIONS = arrowHeadOptions("end", ARROW_HEAD_KINDS);
const ARROW_START_OPTIONS = arrowHeadOptions("start", ARROW_HEAD_KINDS);
const DASH_OPTIONS = dashOptions(STROKE_DASH_KINDS);

const STYLE_META = { toolId: "unified-style", category: TOOL_CATEGORIES.style };
const LABEL_META = { toolId: "unified-label", category: TOOL_CATEGORIES.label };
const CONNECTOR_META = {
  toolId: "unified-connector",
  category: TOOL_CATEGORIES.connector,
};

function isSelectionEmpty(selection: SelectionState): boolean {
  return (
    selection.nodeIds.length === 0 &&
    selection.connectorIds.length === 0 &&
    selection.groupIds.length === 0
  );
}

function dispatchDefaults(engine: DiagramEngine, patch: Partial<DiagramDefaults>): void {
  const cmd = createUpdateDocumentDefaultsCommand(engine.documentStore, patch);
  if (cmd.isNoOp()) return;
  engine.execute(cmd);
  trackEvent("default_set", {
    tool_id: "diagram-defaults",
    tool_category: TOOL_CATEGORIES.diagramDefaults,
    fields: Object.keys(patch).join(","),
  });
}

function DefaultsSwatch({
  caption,
  children,
  span = 1,
  title,
}: {
  readonly caption?: string;
  readonly children: React.ReactNode;
  readonly span?: number;
  readonly title?: string;
}): React.ReactElement {
  return (
    <div
      className="defaults-floating-card__swatch"
      style={span > 1 ? { gridColumn: `span ${span}` } : undefined}
      title={title}
    >
      {caption !== undefined ? (
        <span className="defaults-floating-card__swatch-label">{caption}</span>
      ) : null}
      {children}
    </div>
  );
}

function executeMergedLabelCommands(
  engine: DiagramEngine,
  selection: SelectionState,
  commands: readonly BatchSetLabelCommand[],
): void {
  const entries = commands.flatMap((cmd) => cmd.entries);
  executeSelectionToolCommit(
    engine,
    LABEL_META,
    selection,
    new BatchSetLabelCommand(entries),
  );
}

/** Shared Style chrome: fill, stroke, width, corner radius (+ selection stroke extras). */
export function StyleCategoryFields(): React.ReactElement {
  const engine = useDiagramEngine();
  const selection = useSelection();
  const empty = isSelectionEmpty(selection);
  const defaults = effectiveDiagramDefaults(engine.documentStore.getDocument());
  const eligible = resolveEligibleRecords(engine, selection, TOOL_CATEGORIES.style);
  const applyToSelection = !empty && eligible.nodes.length + eligible.connectors.length > 0;

  // Corner radius eligibility (only shapes that support it, e.g. rectangle)
  const cornerEligible = resolveEligibleRecords(engine, selection, TOOL_CATEGORIES.cornerRadius);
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

  let fill = defaults.fill;
  let fillOpacity = 1;
  let stroke = defaults.stroke;
  let strokeOpacity = 1;
  let strokeWidth = defaults.strokeWidth;
  let strokeDash: StrokeDashKind = "solid";
  const editFillSelection = applyToSelection && eligible.nodes.length > 0;

  if (applyToSelection) {
    if (eligible.nodes.length > 0) {
      fill = commonOrFallback(
        agreedOf(eligible.nodes.map((n) => n.style.fill)),
        defaults.fill,
      );
      fillOpacity = commonOrFallback(
        agreedOf(eligible.nodes.map((n) => n.style.fillOpacity)),
        1,
      );
    }
    const strokes = [
      ...eligible.nodes.map((n) => n.style.stroke),
      ...eligible.connectors.map((c) => c.style.stroke),
    ];
    const opacities = [
      ...eligible.nodes.map((n) => n.style.strokeOpacity),
      ...eligible.connectors.map((c) => c.style.opacity),
    ];
    const widths = [
      ...eligible.nodes.map((n) => n.style.strokeWidth),
      ...eligible.connectors.map((c) => c.style.strokeWidth),
    ];
    const dashes = [
      ...eligible.nodes.map((n) => asStrokeDashKind(n.style.strokeDasharray)),
      ...eligible.connectors.map((c) => asStrokeDashKind(c.style.strokeDasharray)),
    ];
    stroke = commonOrFallback(agreedOf(strokes), defaults.stroke);
    strokeOpacity = commonOrFallback(agreedOf(opacities), 1);
    strokeWidth = commonOrFallback(agreedOf(widths), defaults.strokeWidth);
    strokeDash = commonOrFallback(agreedOf(dashes), "solid" as StrokeDashKind);
  }

  const setFill = (color: string): void => {
    if (!editFillSelection) {
      dispatchDefaults(engine, { fill: color });
      return;
    }
    executeSelectionToolCommit(
      engine,
      STYLE_META,
      selection,
      createBatchUpdateNodeStyleCommand(
        engine.documentStore,
        eligible.nodeIds.map((nodeId) => ({ nodeId, patch: { fill: color } })),
      ),
    );
  };

  const setFillOpacity = (opacity: number): void => {
    if (!editFillSelection) return;
    executeSelectionToolCommit(
      engine,
      STYLE_META,
      selection,
      createBatchUpdateNodeStyleCommand(
        engine.documentStore,
        eligible.nodeIds.map((nodeId) => ({
          nodeId,
          patch: { fillOpacity: opacity },
        })),
      ),
    );
  };

  const setStroke = (color: string): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { stroke: color });
      return;
    }
    commitSelectionToolGesture(STYLE_META, selection, () => {
      let applied = false;
      if (eligible.nodeIds.length > 0) {
        const cmd = createBatchUpdateNodeStyleCommand(
          engine.documentStore,
          eligible.nodeIds.map((nodeId) => ({ nodeId, patch: { stroke: color } })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      if (eligible.connectorIds.length > 0) {
        const cmd = createBatchUpdateConnectorStyleCommand(
          engine.documentStore,
          eligible.connectorIds.map((connectorId) => ({
            connectorId,
            patch: { stroke: color },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      return applied;
    });
  };

  const setStrokeOpacity = (opacity: number): void => {
    if (!applyToSelection) return;
    commitSelectionToolGesture(STYLE_META, selection, () => {
      let applied = false;
      if (eligible.nodeIds.length > 0) {
        const cmd = createBatchUpdateNodeStyleCommand(
          engine.documentStore,
          eligible.nodeIds.map((nodeId) => ({
            nodeId,
            patch: { strokeOpacity: opacity },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      if (eligible.connectorIds.length > 0) {
        const cmd = createBatchUpdateConnectorStyleCommand(
          engine.documentStore,
          eligible.connectorIds.map((connectorId) => ({
            connectorId,
            patch: { opacity },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      return applied;
    });
  };

  const setStrokeWidth = (width: number): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { strokeWidth: width });
      return;
    }
    commitSelectionToolGesture(STYLE_META, selection, () => {
      let applied = false;
      if (eligible.nodeIds.length > 0) {
        const cmd = createBatchUpdateNodeStyleCommand(
          engine.documentStore,
          eligible.nodeIds.map((nodeId) => ({
            nodeId,
            patch: { strokeWidth: width },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      if (eligible.connectorIds.length > 0) {
        const cmd = createBatchUpdateConnectorStyleCommand(
          engine.documentStore,
          eligible.connectorIds.map((connectorId) => ({
            connectorId,
            patch: { strokeWidth: width },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      return applied;
    });
  };

  const setStrokeDash = (dash: StrokeDashKind): void => {
    if (!applyToSelection) return;
    commitSelectionToolGesture(STYLE_META, selection, () => {
      let applied = false;
      if (eligible.nodeIds.length > 0) {
        const cmd = createBatchUpdateNodeStyleCommand(
          engine.documentStore,
          eligible.nodeIds.map((nodeId) => ({
            nodeId,
            patch: { strokeDasharray: dash },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      if (eligible.connectorIds.length > 0) {
        const cmd = createBatchUpdateConnectorStyleCommand(
          engine.documentStore,
          eligible.connectorIds.map((connectorId) => ({
            connectorId,
            patch: { strokeDasharray: dash },
          })),
        );
        if (!cmd.isNoOp()) {
          engine.execute(cmd);
          applied = true;
        }
      }
      return applied;
    });
  };

  return (
    <>
      <div className="defaults-floating-card__fields">
        <DefaultsSwatch caption="Fill">
          <ColorPicker
            aria-label={editFillSelection ? "Fill" : "Default fill colour"}
            value={fill}
            onChange={setFill}
            {...(editFillSelection
              ? { opacity: fillOpacity, onOpacityChange: setFillOpacity }
              : {})}
          />
        </DefaultsSwatch>
        <DefaultsSwatch caption="Stroke">
          <ColorPicker
            aria-label={applyToSelection ? "Stroke" : "Default stroke colour"}
            value={stroke}
            onChange={setStroke}
            {...(applyToSelection
              ? { opacity: strokeOpacity, onOpacityChange: setStrokeOpacity }
              : {})}
          />
        </DefaultsSwatch>
        <DefaultsSwatch caption="Style">
          <VisualSelect
            aria-label={applyToSelection ? "Stroke style" : "Default stroke style"}
            value={strokeDash}
            options={DASH_OPTIONS}
            onChange={setStrokeDash}
          />
        </DefaultsSwatch>
      </div>
      <label className="defaults-floating-card__slider defaults-floating-card__slider--row">
        <span className="defaults-floating-card__slider-meta">
          Stroke width
          <span className="defaults-floating-card__slider-value" aria-hidden="true">
            {strokeWidth}
          </span>
        </span>
        <RangeSlider
          className="defaults-floating-card__slider-input"
          aria-label={applyToSelection ? "Stroke width" : "Default stroke width"}
          min={STROKE_WIDTH_MIN}
          max={STROKE_WIDTH_MAX}
          step={STROKE_WIDTH_STEP}
          value={strokeWidth}
          onChange={setStrokeWidth}
        />
      </label>
      {showCornerRadius ? (
        <label className="defaults-floating-card__slider defaults-floating-card__slider--row">
          <span className="defaults-floating-card__slider-meta">
            Corner radius
            <span className="defaults-floating-card__slider-value" aria-hidden="true">
              {cornerRadius}
            </span>
          </span>
          <RangeSlider
            className="defaults-floating-card__slider-input"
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
                { toolId: STYLE_META.toolId, category: TOOL_CATEGORIES.cornerRadius },
                selection,
                cmd,
              );
            }}
          />
        </label>
      ) : null}
    </>
  );
}

/** Shared Label chrome: colour, font, weight, size (+ text/align+shift when selected). */
export function LabelCategoryFields(): React.ReactElement {
  const engine = useDiagramEngine();
  const selection = useSelection();
  const empty = isSelectionEmpty(selection);
  const defaults = effectiveDiagramDefaults(engine.documentStore.getDocument());
  const eligible = resolveEligibleRecords(engine, selection, TOOL_CATEGORIES.label);
  const applyToSelection = !empty && eligible.nodes.length + eligible.connectors.length > 0;

  let labelColor = defaults.labelColor;
  let labelOpacity = 1;
  let labelFontFamily = defaults.labelFontFamily;
  let labelFontSize = defaults.labelFontSize;
  let labelFontWeight = defaults.labelFontWeight;
  let labelVerticalAdjust = 0;

  if (applyToSelection) {
    const targets = [
      ...eligible.nodes.map((n) => labelEffective(engine, n)),
      ...eligible.connectors.map((c) => labelEffective(engine, c)),
    ];
    labelColor = commonOrFallback(
      agreedOf(targets.map((t) => t.color)),
      defaults.labelColor,
    );
    labelOpacity = commonOrFallback(agreedOf(targets.map((t) => t.opacity)), 1);
    labelFontFamily = commonOrFallback(
      agreedOf(targets.map((t) => t.fontFamily)),
      defaults.labelFontFamily,
    );
    labelFontSize = commonOrFallback(
      agreedOf(targets.map((t) => t.fontSize)),
      defaults.labelFontSize,
    );
    labelFontWeight = commonOrFallback(
      agreedOf(targets.map((t) => t.fontWeight)),
      defaults.labelFontWeight,
    );
    labelVerticalAdjust = commonOrFallback(
      agreedOf(targets.map((t) => t.verticalAdjust)),
      0,
    );
  }

  const setColor = (color: string): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { labelColor: color });
      return;
    }
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelColorCommand(store, eligible.nodeIds, color));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelColorCommand(store, eligible.connectorIds, color),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const setOpacity = (opacity: number): void => {
    if (!applyToSelection) return;
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(
        createBatchSetNodeLabelOpacityCommand(store, eligible.nodeIds, opacity),
      );
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelOpacityCommand(store, eligible.connectorIds, opacity),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const setFontFamily = (family: string): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { labelFontFamily: family });
      return;
    }
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(
        createBatchSetNodeLabelFontFamilyCommand(store, eligible.nodeIds, family),
      );
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontFamilyCommand(store, eligible.connectorIds, family),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const setFontSize = (size: number): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { labelFontSize: size });
      return;
    }
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(createBatchSetNodeLabelFontSizeCommand(store, eligible.nodeIds, size));
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontSizeCommand(store, eligible.connectorIds, size),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const setFontWeight = (weight: number): void => {
    if (!applyToSelection) {
      dispatchDefaults(engine, { labelFontWeight: weight });
      return;
    }
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(
        createBatchSetNodeLabelFontWeightCommand(store, eligible.nodeIds, weight),
      );
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelFontWeightCommand(store, eligible.connectorIds, weight),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const setVerticalAdjust = (next: number): void => {
    if (!applyToSelection) return;
    const store = engine.documentStore;
    const commands: BatchSetLabelCommand[] = [];
    if (eligible.nodeIds.length > 0) {
      commands.push(
        createBatchSetNodeLabelVerticalAdjustCommand(store, eligible.nodeIds, next),
      );
    }
    if (eligible.connectorIds.length > 0) {
      commands.push(
        createBatchSetConnectorLabelVerticalAdjustCommand(
          store,
          eligible.connectorIds,
          next,
        ),
      );
    }
    executeMergedLabelCommands(engine, selection, commands);
  };

  const showText =
    applyToSelection &&
    eligible.nodes.length + eligible.connectors.length === 1;
  const showAlign =
    applyToSelection &&
    shouldShowLabelAlignmentGrid(eligible.nodes, engine.pluginHost.nodeRegistry);

  let textDisplay = "";
  let textMixed = false;
  if (showText) {
    const texts = [
      ...eligible.nodes.map((n) => n.label.text),
      ...eligible.connectors.map((c) => c.label?.text ?? ""),
    ];
    const agreed = agreedOf(texts);
    textMixed = agreed.kind === "mixed";
    textDisplay = agreed.kind === "common" ? agreed.value : "";
  }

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

  return (
    <>
      <div className="defaults-floating-card__fields">
        <DefaultsSwatch caption="Colour">
          <ColorPicker
            aria-label={applyToSelection ? "Label colour" : "Default label colour"}
            value={labelColor}
            onChange={setColor}
            {...(applyToSelection
              ? { opacity: labelOpacity, onOpacityChange: setOpacity }
              : {})}
          />
        </DefaultsSwatch>
        <DefaultsSwatch caption="Font" span={3}>
          <FontPicker
            aria-label={applyToSelection ? "Label font" : "Default label font"}
            value={labelFontFamily}
            onChange={setFontFamily}
          />
        </DefaultsSwatch>
      </div>
      <label className="defaults-floating-card__slider defaults-floating-card__slider--row">
        <span className="defaults-floating-card__slider-meta">
          Weight
          <span className="defaults-floating-card__slider-value" aria-hidden="true">
            {labelFontWeight}
          </span>
        </span>
        <RangeSlider
          className="defaults-floating-card__slider-input"
          aria-label={
            applyToSelection ? "Label text weight" : "Default label text weight"
          }
          min={LABEL_WEIGHT_MIN}
          max={LABEL_WEIGHT_MAX}
          step={LABEL_WEIGHT_STEP}
          value={labelFontWeight}
          onChange={setFontWeight}
        />
      </label>
      <label className="defaults-floating-card__slider defaults-floating-card__slider--row">
        <span className="defaults-floating-card__slider-meta">
          Font size
          <span className="defaults-floating-card__slider-value" aria-hidden="true">
            {labelFontSize}
          </span>
        </span>
        <RangeSlider
          className="defaults-floating-card__slider-input"
          aria-label={applyToSelection ? "Label text size" : "Default label text size"}
          min={LABEL_SIZE_MIN}
          max={LABEL_SIZE_MAX}
          step={LABEL_SIZE_STEP}
          value={labelFontSize}
          onChange={setFontSize}
        />
      </label>
      {showText ? (
        <label className="properties-field unified-category-extra">
          <span className="properties-field__label">Text</span>
          <input
            type="text"
            aria-label="Label text"
            defaultValue={textDisplay}
            placeholder={textMixed ? "Mixed" : undefined}
            key={`${eligible.nodeIds.join(",")}|${eligible.connectorIds.join(",")}|${textDisplay}`}
            onBlur={(event) => {
              const text = event.target.value;
              const store = engine.documentStore;
              const commands: BatchSetLabelCommand[] = [];
              if (eligible.nodeIds.length > 0) {
                commands.push(
                  createBatchSetNodeLabelTextCommand(store, eligible.nodeIds, text),
                );
              }
              if (eligible.connectorIds.length > 0) {
                commands.push(
                  createBatchSetConnectorLabelTextCommand(
                    store,
                    eligible.connectorIds,
                    text,
                  ),
                );
              }
              executeMergedLabelCommands(engine, selection, commands);
            }}
          />
        </label>
      ) : null}
      {showAlign || applyToSelection ? (
        <div className="unified-category-extra defaults-floating-card__align-row">
          {showAlign ? (
            <LabelAlignmentGrid
              label={alignLabel}
              onSelect={(align, verticalAlign) => {
                executeSelectionToolCommit(
                  engine,
                  LABEL_META,
                  selection,
                  createBatchSetNodeLabelAlignmentCommand(
                    engine.documentStore,
                    eligible.nodeIds,
                    align,
                    verticalAlign,
                    engine.pluginHost.nodeRegistry,
                  ),
                );
              }}
            />
          ) : null}
          {applyToSelection ? (
            <label className="defaults-floating-card__slider defaults-floating-card__slider--grow">
              <span className="defaults-floating-card__slider-meta">
                Shift
                <span className="defaults-floating-card__slider-value" aria-hidden="true">
                  {labelVerticalAdjust}
                </span>
              </span>
              <RangeSlider
                className="defaults-floating-card__slider-input"
                aria-label="Label vertical adjust"
                min={LABEL_VERTICAL_ADJUST_MIN}
                max={LABEL_VERTICAL_ADJUST_MAX}
                step={LABEL_VERTICAL_ADJUST_STEP}
                value={labelVerticalAdjust}
                onChange={setVerticalAdjust}
              />
            </label>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** Shared Connector chrome: crossing, routing, arrow end. */
export function ConnectorCategoryFields(): React.ReactElement {
  const engine = useDiagramEngine();
  const selection = useSelection();
  const connectorAuthoring = useConnectorAuthoringDefaults();
  const empty = isSelectionEmpty(selection);
  const eligible = resolveEligibleRecords(engine, selection, TOOL_CATEGORIES.connector);
  const applyToSelection = !empty && eligible.connectors.length > 0;
  const connectorCrossing = effectiveConnectorCrossing(engine.documentStore.getDocument());

  let routing: ConnectorRouting = connectorAuthoring.routing;
  let arrowEnd: ArrowHeadKind = connectorAuthoring.arrowEnd;
  let arrowStart: ArrowHeadKind = connectorAuthoring.arrowStart;
  if (applyToSelection) {
    routing = commonOrFallback(
      agreedOf(eligible.connectors.map((c) => c.routing)),
      connectorAuthoring.routing,
    );
    arrowEnd = commonOrFallback(
      agreedOf(eligible.connectors.map((c) => c.arrowEnd ?? "none")),
      connectorAuthoring.arrowEnd,
    );
    arrowStart = commonOrFallback(
      agreedOf(eligible.connectors.map((c) => c.arrowStart ?? "none")),
      connectorAuthoring.arrowStart,
    );
  }

  return (
    <div className="defaults-floating-card__fields">
      <DefaultsSwatch caption="Route" span={1} title="Connector routing">
        <VisualSelect
          aria-label={applyToSelection ? "Route type" : "Default connector routing"}
          value={routing}
          options={ROUTING_OPTIONS}
          onChange={(next: ConnectorRouting) => {
            if (!applyToSelection) {
              connectorAuthoring.setConnectorAuthoringDefaults({ routing: next });
              trackEvent("default_set", {
                tool_id: "diagram-defaults",
                tool_category: TOOL_CATEGORIES.diagramDefaults,
                fields: "connectorAuthoringRouting",
              });
              return;
            }
            executeSelectionToolCommit(
              engine,
              CONNECTOR_META,
              selection,
              createBatchUpdateConnectorRoutingCommand(
                engine.documentStore,
                eligible.connectors.map((c) => ({
                  connectorId: c.id,
                  newRouting: next,
                  newWaypoints: next === c.routing ? c.waypoints : [],
                })),
              ),
            );
          }}
        />
      </DefaultsSwatch>
      <DefaultsSwatch caption="Crossing" span={3} title="Connector crossing style">
        <VisualSelect
          aria-label="Connector crossing"
          value={connectorCrossing}
          options={CROSSING_OPTIONS}
          onChange={(value: ConnectorCrossingMode) =>
            dispatchDefaults(engine, { connectorCrossing: value })
          }
        />
      </DefaultsSwatch>
      <DefaultsSwatch caption="Tail" span={1} title="Arrow tail (start)">
        <VisualSelect
          aria-label={applyToSelection ? "Arrow tail" : "Default arrow start"}
          value={arrowStart}
          options={ARROW_START_OPTIONS}
          onChange={(next: ArrowHeadKind) => {
            if (!applyToSelection) {
              connectorAuthoring.setConnectorAuthoringDefaults({ arrowStart: next });
              trackEvent("default_set", {
                tool_id: "diagram-defaults",
                tool_category: TOOL_CATEGORIES.diagramDefaults,
                fields: "connectorAuthoringArrowStart",
              });
              return;
            }
            executeSelectionToolCommit(
              engine,
              CONNECTOR_META,
              selection,
              createBatchUpdateConnectorArrowsCommand(
                engine.documentStore,
                eligible.connectorIds.map((connectorId) => ({
                  connectorId,
                  newArrowStart: next === "none" ? undefined : next,
                  newArrowEnd: arrowEnd === "none" ? undefined : arrowEnd,
                })),
              ),
            );
          }}
        />
      </DefaultsSwatch>
      <DefaultsSwatch caption="Head" span={3} title="Arrow head (end)">
        <VisualSelect
          aria-label={applyToSelection ? "Arrow head" : "Default arrow end"}
          value={arrowEnd}
          options={ARROW_END_OPTIONS}
          onChange={(next: ArrowHeadKind) => {
            if (!applyToSelection) {
              connectorAuthoring.setConnectorAuthoringDefaults({ arrowEnd: next });
              trackEvent("default_set", {
                tool_id: "diagram-defaults",
                tool_category: TOOL_CATEGORIES.diagramDefaults,
                fields: "connectorAuthoringArrowEnd",
              });
              return;
            }
            executeSelectionToolCommit(
              engine,
              CONNECTOR_META,
              selection,
              createBatchUpdateConnectorArrowsCommand(
                engine.documentStore,
                eligible.connectorIds.map((connectorId) => ({
                  connectorId,
                  newArrowStart: arrowStart === "none" ? undefined : arrowStart,
                  newArrowEnd: next === "none" ? undefined : next,
                })),
              ),
            );
          }}
        />
      </DefaultsSwatch>
    </div>
  );
}
