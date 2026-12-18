/**
 * PropertiesPanel Tool_Library_Components for connector-specific tools.
 */

import {
  createBatchUpdateConnectorArrowsCommand,
  createBatchUpdateConnectorRoutingCommand,
  createUpdateDocumentDefaultsCommand,
  effectiveConnectorCrossing,
  type ArrowHeadKind,
  type ConnectorCrossingMode,
  type ConnectorId,
  type ConnectorRouting,
} from "@drwr/core";
import type { SelectionToolUiProps } from "@drwr/react";

import { executeSelectionToolCommit } from "../analytics";
import { ARROW_HEAD_KINDS, CROSSING_MODES, ROUTING_MODES } from "../constants";
import { VisualSelect } from "../components/VisualSelect";
import {
  arrowHeadOptions,
  crossingOptions,
  routingOptions,
} from "../components/visualSelectIcons";
import { agreedOf, commonOrFallback, resolveEligibleRecords } from "./helpers";

const ARROW_START_OPTIONS = arrowHeadOptions("start", ARROW_HEAD_KINDS);
const ARROW_END_OPTIONS = arrowHeadOptions("end", ARROW_HEAD_KINDS);
const ROUTING_OPTIONS = routingOptions(ROUTING_MODES);
const CROSSING_OPTIONS = crossingOptions(CROSSING_MODES);

function dispatchArrows(
  engine: SelectionToolUiProps["engine"],
  tool: SelectionToolUiProps["tool"],
  selection: SelectionToolUiProps["selection"],
  connectorIds: readonly ConnectorId[],
  arrowStart: ArrowHeadKind,
  arrowEnd: ArrowHeadKind,
): void {
  const cmd = createBatchUpdateConnectorArrowsCommand(
    engine.documentStore,
    connectorIds.map((connectorId) => ({
      connectorId,
      newArrowStart: arrowStart === "none" ? undefined : arrowStart,
      newArrowEnd: arrowEnd === "none" ? undefined : arrowEnd,
    })),
  );
  executeSelectionToolCommit(engine, tool, selection, cmd);
}

export function ConnectorArrowStartTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.connectors.length === 0) return null;

  const start = commonOrFallback(
    agreedOf(eligible.connectors.map((c) => c.arrowStart ?? "none")),
    "none" as ArrowHeadKind,
  );
  const end = commonOrFallback(
    agreedOf(eligible.connectors.map((c) => c.arrowEnd ?? "none")),
    "none" as ArrowHeadKind,
  );

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <VisualSelect
        aria-label="Arrow tail"
        value={start}
        options={ARROW_START_OPTIONS}
        onChange={(arrowStart: ArrowHeadKind) =>
          dispatchArrows(engine, tool, selection, eligible.connectorIds, arrowStart, end)
        }
      />
    </div>
  );
}

export function ConnectorArrowEndTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.connectors.length === 0) return null;

  const start = commonOrFallback(
    agreedOf(eligible.connectors.map((c) => c.arrowStart ?? "none")),
    "none" as ArrowHeadKind,
  );
  const end = commonOrFallback(
    agreedOf(eligible.connectors.map((c) => c.arrowEnd ?? "none")),
    "none" as ArrowHeadKind,
  );

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <VisualSelect
        aria-label="Arrow head"
        value={end}
        options={ARROW_END_OPTIONS}
        onChange={(arrowEnd: ArrowHeadKind) =>
          dispatchArrows(engine, tool, selection, eligible.connectorIds, start, arrowEnd)
        }
      />
    </div>
  );
}

export function ConnectorRoutingTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.connectors.length === 0) return null;

  const routing = commonOrFallback(
    agreedOf(eligible.connectors.map((c) => c.routing)),
    "straight" as ConnectorRouting,
  );

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <VisualSelect
        aria-label="Route type"
        value={routing}
        options={ROUTING_OPTIONS}
        onChange={(next: ConnectorRouting) => {
          const cmd = createBatchUpdateConnectorRoutingCommand(
            engine.documentStore,
            eligible.connectors.map((c) => ({
              connectorId: c.id,
              newRouting: next,
              newWaypoints: next === c.routing ? c.waypoints : [],
            })),
          );
          executeSelectionToolCommit(engine, tool, selection, cmd);
        }}
      />
    </div>
  );
}

/**
 * Document-wide connector crossing style (jump/gap/none).
 * Shown with connector selection; patches defaults only.
 */
export function ConnectorCrossingTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const eligible = resolveEligibleRecords(engine, selection, tool.category);
  if (eligible.connectors.length === 0) return null;

  const connectorCrossing = effectiveConnectorCrossing(engine.documentStore.getDocument());

  return (
    <div className="properties-field">
      <span className="properties-field__label">{tool.label}</span>
      <VisualSelect
        aria-label="Connector crossing"
        value={connectorCrossing}
        options={CROSSING_OPTIONS}
        onChange={(value: ConnectorCrossingMode) => {
          const cmd = createUpdateDocumentDefaultsCommand(engine.documentStore, {
            connectorCrossing: value,
          });
          executeSelectionToolCommit(engine, tool, selection, cmd);
        }}
      />
    </div>
  );
}
