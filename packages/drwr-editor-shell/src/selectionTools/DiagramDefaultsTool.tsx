/**
 * Diagram_Defaults library UI — document defaults only (never Batch_Apply).
 * Each Style / Label / Connector category is its own floating card for the RHS dock.
 */

import { useEffect, useState } from "react";

import {
  TOOL_CATEGORIES,
  createUpdateDocumentDefaultsCommand,
  effectiveConnectorCrossing,
  effectiveDiagramDefaults,
  type ArrowHeadKind,
  type ConnectorCrossingMode,
  type ConnectorRouting,
  type DiagramDefaults,
  type DiagramEngine,
} from "@drwr/core";
import {
  useConnectorAuthoringDefaults,
  type SelectionToolUiProps,
} from "@drwr/react";

import { trackEvent } from "../analytics";
import { ARROW_HEAD_KINDS, CROSSING_MODES, ROUTING_MODES } from "../constants";
import { ColorPicker } from "../components/ColorPicker";
import { FontPicker } from "../components/FontPicker";
import { MovableFloatingPanel } from "../components/MovableFloatingPanel";
import { RangeSlider } from "../components/RangeSlider";
import { VisualSelect } from "../components/VisualSelect";
import { useDiagramHostElement } from "../components/diagramHostDom";
import {
  arrowHeadOptions,
  crossingOptions,
  routingOptions,
} from "../components/visualSelectIcons";
import {
  LABEL_SIZE_MAX,
  LABEL_SIZE_MIN,
  LABEL_SIZE_STEP,
  LABEL_WEIGHT_MAX,
  LABEL_WEIGHT_MIN,
  LABEL_WEIGHT_STEP,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  STROKE_WIDTH_STEP,
} from "./helpers";
import "./DiagramDefaultsTool.css";

const CROSSING_OPTIONS = crossingOptions(CROSSING_MODES);
const ROUTING_OPTIONS = routingOptions(ROUTING_MODES);
const ARROW_END_OPTIONS = arrowHeadOptions("end", ARROW_HEAD_KINDS);

export type ConnectorAuthoringControls = {
  readonly routing: ConnectorRouting;
  readonly arrowEnd: ArrowHeadKind;
  readonly setConnectorAuthoringDefaults: (patch: {
    readonly routing?: ConnectorRouting;
    readonly arrowEnd?: ArrowHeadKind;
  }) => void;
};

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

function DefaultsCategory({
  panelId,
  stackIndex,
  heading,
  host,
  children,
}: {
  readonly panelId: string;
  readonly stackIndex: number;
  readonly heading: string;
  readonly host: HTMLElement;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <MovableFloatingPanel
      panelId={panelId}
      stackIndex={stackIndex}
      title={heading}
      host={host}
      className="defaults-floating-card"
      data-category={heading.toLowerCase()}
    >
      <div className="defaults-floating-card__fields">{children}</div>
    </MovableFloatingPanel>
  );
}

function DefaultsSwatch({
  caption,
  children,
  span = 1,
}: {
  readonly caption?: string;
  readonly children: React.ReactNode;
  readonly span?: number;
}): React.ReactElement {
  return (
    <div
      className="defaults-floating-card__swatch"
      style={span > 1 ? { gridColumn: `span ${span}` } : undefined}
    >
      {caption !== undefined ? (
        <span className="defaults-floating-card__swatch-label">{caption}</span>
      ) : null}
      {children}
    </div>
  );
}

/** Compact defaults editor: three movable floating category cards. */
export function DiagramDefaultsEditor({
  engine,
  connectorAuthoring,
}: {
  readonly engine: DiagramEngine;
  readonly connectorAuthoring: ConnectorAuthoringControls;
}): React.ReactElement | null {
  const host = useDiagramHostElement();
  const doc = engine.documentStore.getDocument();
  const defaults = effectiveDiagramDefaults(doc);
  const connectorCrossing = effectiveConnectorCrossing(doc);

  if (host === null) return null;

  return (
    <div
      className="defaults-floating-panels"
      role="group"
      aria-label="Document defaults"
    >
      <DefaultsCategory
        panelId="defaults-style"
        stackIndex={0}
        heading="Style"
        host={host}
      >
        <DefaultsSwatch caption="Fill">
          <ColorPicker
            aria-label="Default fill colour"
            value={defaults.fill}
            onChange={(color) => dispatchDefaults(engine, { fill: color })}
          />
        </DefaultsSwatch>
        <DefaultsSwatch caption="Stroke">
          <ColorPicker
            aria-label="Default stroke colour"
            value={defaults.stroke}
            onChange={(color) => dispatchDefaults(engine, { stroke: color })}
          />
        </DefaultsSwatch>
        <label className="defaults-floating-card__slider">
          <span className="defaults-floating-card__slider-meta">
            Width
            <span className="defaults-floating-card__slider-value" aria-hidden="true">
              {defaults.strokeWidth}
            </span>
          </span>
          <RangeSlider
            className="defaults-floating-card__slider-input"
            aria-label="Default stroke width"
            min={STROKE_WIDTH_MIN}
            max={STROKE_WIDTH_MAX}
            step={STROKE_WIDTH_STEP}
            value={defaults.strokeWidth}
            onChange={(strokeWidth) => dispatchDefaults(engine, { strokeWidth })}
          />
        </label>
      </DefaultsCategory>

      <DefaultsCategory
        panelId="defaults-label"
        stackIndex={1}
        heading="Label"
        host={host}
      >
        <DefaultsSwatch>
          <ColorPicker
            aria-label="Default label colour"
            value={defaults.labelColor}
            onChange={(color) => dispatchDefaults(engine, { labelColor: color })}
          />
        </DefaultsSwatch>
        <DefaultsSwatch caption="Font">
          <FontPicker
            aria-label="Default label font"
            value={defaults.labelFontFamily}
            onChange={(labelFontFamily) => dispatchDefaults(engine, { labelFontFamily })}
          />
        </DefaultsSwatch>
        <label className="defaults-floating-card__slider">
          <span className="defaults-floating-card__slider-meta">
            Weight
            <span className="defaults-floating-card__slider-value" aria-hidden="true">
              {defaults.labelFontWeight}
            </span>
          </span>
          <RangeSlider
            className="defaults-floating-card__slider-input"
            aria-label="Default label text weight"
            min={LABEL_WEIGHT_MIN}
            max={LABEL_WEIGHT_MAX}
            step={LABEL_WEIGHT_STEP}
            value={defaults.labelFontWeight}
            onChange={(labelFontWeight) => dispatchDefaults(engine, { labelFontWeight })}
          />
        </label>
        <label className="defaults-floating-card__slider defaults-floating-card__slider--row">
          <span className="defaults-floating-card__slider-meta">
            Size
            <span className="defaults-floating-card__slider-value" aria-hidden="true">
              {defaults.labelFontSize}
            </span>
          </span>
          <RangeSlider
            className="defaults-floating-card__slider-input"
            aria-label="Default label text size"
            min={LABEL_SIZE_MIN}
            max={LABEL_SIZE_MAX}
            step={LABEL_SIZE_STEP}
            value={defaults.labelFontSize}
            onChange={(labelFontSize) => dispatchDefaults(engine, { labelFontSize })}
          />
        </label>
      </DefaultsCategory>

      <DefaultsCategory
        panelId="defaults-connector"
        stackIndex={2}
        heading="Connector"
        host={host}
      >
        <VisualSelect
          aria-label="Connector crossing"
          value={connectorCrossing}
          options={CROSSING_OPTIONS}
          onChange={(value: ConnectorCrossingMode) =>
            dispatchDefaults(engine, { connectorCrossing: value })
          }
        />
        <VisualSelect
          aria-label="Default connector routing"
          value={connectorAuthoring.routing}
          options={ROUTING_OPTIONS}
          onChange={(routing: ConnectorRouting) => {
            connectorAuthoring.setConnectorAuthoringDefaults({ routing });
            trackEvent("default_set", {
              tool_id: "diagram-defaults",
              tool_category: TOOL_CATEGORIES.diagramDefaults,
              fields: "connectorAuthoringRouting",
            });
          }}
        />
        <VisualSelect
          aria-label="Default arrow end"
          value={connectorAuthoring.arrowEnd}
          options={ARROW_END_OPTIONS}
          onChange={(arrowEnd: ArrowHeadKind) => {
            connectorAuthoring.setConnectorAuthoringDefaults({ arrowEnd });
            trackEvent("default_set", {
              tool_id: "diagram-defaults",
              tool_category: TOOL_CATEGORIES.diagramDefaults,
              fields: "connectorAuthoringArrowEnd",
            });
          }}
        />
      </DefaultsCategory>
    </div>
  );
}

/**
 * PropertiesPanel binding for `diagram-defaults` — wires connector authoring
 * and re-renders on document/history changes.
 */
export function DiagramDefaultsToolPanel({
  engine,
}: SelectionToolUiProps): React.ReactElement {
  const connectorAuthoring = useConnectorAuthoringDefaults();
  const [, setRevision] = useState(0);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    engine.eventBus.on("document:defaultsChanged", bump);
    engine.eventBus.on("history:changed", bump);
    return () => {
      engine.eventBus.off("document:defaultsChanged", bump);
      engine.eventBus.off("history:changed", bump);
    };
  }, [engine]);

  return (
    <DiagramDefaultsEditor engine={engine} connectorAuthoring={connectorAuthoring} />
  );
}
