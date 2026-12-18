/**
 * FloatingPanel Tool_Library_Component for align-distribute (Selection_As_Unit).
 * Mounted in the top-locked Floating_Panel_Host dock.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  clampSideDistributeLevel,
  computeAlignDistributeMoves,
  computeConnectorSideDistributePatches,
  createBatchUpdateConnectorEndpointsCommand,
  createFlipSelectionCommand,
  createMoveNodesCommand,
  DEFAULT_SIDE_DISTRIBUTE_LEVEL,
  hasConnectorSideGroup,
  resolveSelectedNodes,
  selectionTouchesLockedContent,
  SIDE_DISTRIBUTE_EVEN_LEVEL,
  SIDE_DISTRIBUTE_MAX_LEVEL,
  SIDE_DISTRIBUTE_MIN_LEVEL,
  SIDE_DISTRIBUTE_STEP,
  type AlignDistributeOp,
  type FlipAxis,
} from "@drwr/core";
import type { SelectionToolUiProps } from "@drwr/react";

import { executeSelectionToolCommit } from "../analytics";
import { nextRangeValueFromWheel } from "../components/rangeSliderUtils";
import { useIsolateFromDiagramHost } from "../components/useIsolateFromDiagramHost";
import "./AlignDistributeTool.css";

type ControlSpec = {
  readonly op: AlignDistributeOp;
  readonly label: string;
  readonly testId: string;
  readonly distribute?: boolean;
};

const VERTICAL_EDGE: readonly ControlSpec[] = [
  { op: "alignLeft", label: "Align left", testId: "align-left" },
  { op: "alignCenterX", label: "Align horizontal centers", testId: "align-center-x" },
  { op: "alignRight", label: "Align right", testId: "align-right" },
];

const HORIZONTAL_EDGE: readonly ControlSpec[] = [
  { op: "alignTop", label: "Align top", testId: "align-top" },
  { op: "alignCenterY", label: "Align vertical centers", testId: "align-center-y" },
  { op: "alignBottom", label: "Align bottom", testId: "align-bottom" },
];

const DISTRIBUTE: readonly ControlSpec[] = [
  {
    op: "distributeHorizontal",
    label: "Distribute horizontally",
    testId: "distribute-horizontal",
    distribute: true,
  },
  {
    op: "distributeVertical",
    label: "Distribute vertically",
    testId: "distribute-vertical",
    distribute: true,
  },
];

function selectionKey(selection: SelectionToolUiProps["selection"]): string {
  return `${selection.nodeIds.join(",")}|${selection.connectorIds.join(",")}`;
}

function distributeLevelTitle(level: number): string {
  if (level === SIDE_DISTRIBUTE_MIN_LEVEL) {
    return "Distribute connectors (widest — click or scroll to tighten)";
  }
  if (level === SIDE_DISTRIBUTE_EVEN_LEVEL) {
    return "Distribute connectors (even spacing — click or scroll to adjust)";
  }
  if (level === SIDE_DISTRIBUTE_MAX_LEVEL) {
    return "Distribute connectors (tightest — click or scroll to widen)";
  }
  if (level < SIDE_DISTRIBUTE_EVEN_LEVEL) {
    return `Distribute connectors (wide ${level} — click or scroll to adjust)`;
  }
  return `Distribute connectors (tight +${level} — click or scroll to adjust)`;
}

/**
 * Align/distribute floating toolbar. Visibility is gated by the host via
 * applicability (`minNodeCount >= 2` OR connector side groups) + category union;
 * this component still no-ops when neither shape align nor side groups apply.
 *
 * Connector distribute: starts widest (endpoints at corners), then steps through
 * even spacing to tightest (4 levels on each side of even). Click advances;
 * wheel over the button adjusts both ways.
 */
export function AlignDistributeTool({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  const distributeBtnRef = useRef<HTMLButtonElement | null>(null);
  const levelRef = useRef(DEFAULT_SIDE_DISTRIBUTE_LEVEL);
  const [level, setLevel] = useState(DEFAULT_SIDE_DISTRIBUTE_LEVEL);
  const [, setRevision] = useState(0);

  const selKey = selectionKey(selection);

  useIsolateFromDiagramHost(panelEl);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    const events = [
      "selection:changed",
      "history:changed",
      "connector:endpoint:changed",
    ] as const;
    for (const event of events) {
      engine.eventBus.on(event, bump);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, bump);
      }
    };
  }, [engine]);

  // New selection → restart at widest spacing.
  useEffect(() => {
    levelRef.current = DEFAULT_SIDE_DISTRIBUTE_LEVEL;
    setLevel(DEFAULT_SIDE_DISTRIBUTE_LEVEL);
  }, [selKey]);

  const document = engine.documentStore.getDocument();
  const targets = resolveSelectedNodes(selection, document.nodes);
  const touchesLocked = selectionTouchesLockedContent(selection, document);
  const canAlign = selection.nodeIds.length >= 2 && !touchesLocked;
  const canDistribute = selection.nodeIds.length >= 3 && !touchesLocked;
  const sideDistributeContext = {
    nodes: document.nodes,
    getOutlineRing: (node: (typeof document.nodes)[number]) =>
      engine.pluginHost.nodeRegistry.get(node.type)?.getOutlineRing?.(node),
  };
  const hasSideGroups =
    hasConnectorSideGroup(selection, document.connectors, sideDistributeContext) &&
    !touchesLocked;
  const canFlip = selection.nodeIds.length >= 1 && !touchesLocked;
  const useNodeAlign = canAlign && targets.length >= 2;

  const runFlip = useCallback(
    (axis: FlipAxis) => {
      const liveSelection = engine.getSelection();
      const liveDoc = engine.documentStore.getDocument();
      if (selectionTouchesLockedContent(liveSelection, liveDoc)) return;
      const cmd = createFlipSelectionCommand(engine.documentStore, liveSelection, axis);
      if (cmd.isNoOp()) return;
      executeSelectionToolCommit(engine, tool, liveSelection, cmd);
    },
    [engine, tool],
  );

  const runOp = useCallback(
    (op: AlignDistributeOp) => {
      const liveSelection = engine.getSelection();
      const liveDoc = engine.documentStore.getDocument();
      if (selectionTouchesLockedContent(liveSelection, liveDoc)) return;
      if (liveSelection.nodeIds.length < 2) return;
      const liveTargets = resolveSelectedNodes(
        liveSelection,
        liveDoc.nodes,
      );
      const moves = computeAlignDistributeMoves(op, liveTargets);
      if (moves.length === 0) return;
      const command = createMoveNodesCommand(moves);
      executeSelectionToolCommit(engine, tool, liveSelection, command);
    },
    [engine, tool],
  );

  const runConnectorDistribute = useCallback(
    (nextLevel: number) => {
      const liveSelection = engine.getSelection();
      const liveDoc = engine.documentStore.getDocument();
      if (selectionTouchesLockedContent(liveSelection, liveDoc)) return;
      const ctx = {
        nodes: liveDoc.nodes,
        getOutlineRing: (node: (typeof liveDoc.nodes)[number]) =>
          engine.pluginHost.nodeRegistry.get(node.type)?.getOutlineRing?.(node),
      };
      if (!hasConnectorSideGroup(liveSelection, liveDoc.connectors, ctx)) return;
      const patches = computeConnectorSideDistributePatches(
        liveSelection,
        liveDoc.connectors,
        nextLevel,
        ctx,
      );
      if (patches.length === 0) return;
      const command = createBatchUpdateConnectorEndpointsCommand(
        engine.documentStore,
        patches,
      );
      if (command.isNoOp()) return;
      executeSelectionToolCommit(engine, tool, liveSelection, command);
    },
    [engine, tool],
  );

  const applyLevel = useCallback(
    (next: number) => {
      const clamped = clampSideDistributeLevel(next);
      levelRef.current = clamped;
      setLevel(clamped);
      runConnectorDistribute(clamped);
    },
    [runConnectorDistribute],
  );

  const handleDistributeClick = useCallback(() => {
    const applied = levelRef.current;
    runConnectorDistribute(applied);
    // Cycle wide → even → tight, then wrap back to widest.
    const next =
      applied >= SIDE_DISTRIBUTE_MAX_LEVEL
        ? SIDE_DISTRIBUTE_MIN_LEVEL
        : clampSideDistributeLevel(applied + SIDE_DISTRIBUTE_STEP);
    levelRef.current = next;
    setLevel(next);
  }, [runConnectorDistribute]);

  useEffect(() => {
    const button = distributeBtnRef.current;
    if (button === null || !hasSideGroups) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const next = nextRangeValueFromWheel(
        levelRef.current,
        event.deltaY,
        SIDE_DISTRIBUTE_MIN_LEVEL,
        SIDE_DISTRIBUTE_MAX_LEVEL,
        SIDE_DISTRIBUTE_STEP,
      );
      if (next === levelRef.current) return;
      applyLevel(next);
    };

    // Capture so we run after DiagramSurfaceController opts out of
    // `[data-consume-wheel]` targets, and still beat any bubble zoom.
    button.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    return () => button.removeEventListener("wheel", handleWheel, { capture: true });
  }, [hasSideGroups, applyLevel]);

  if (!canFlip && !canAlign && !hasSideGroups) return null;
  if (!canFlip && !useNodeAlign && !hasSideGroups) return null;

  const renderButton = (spec: ControlSpec) => {
    const disabled =
      !canAlign || (spec.distribute === true && !canDistribute);
    return (
      <button
        key={spec.op}
        type="button"
        className="alignment-panel__btn"
        aria-label={spec.label}
        data-testid={spec.testId}
        disabled={disabled}
        title={spec.label}
        onClick={() => {
          runOp(spec.op);
        }}
      >
        <AlignIcon op={spec.op} />
      </button>
    );
  };

  const distributeTitle = distributeLevelTitle(level);

  return (
    <div
      ref={setPanelEl}
      className="alignment-panel"
      role="toolbar"
      aria-label="Align and distribute"
      data-testid="alignment-panel"
    >
      {canFlip && (
        <>
          <div className="alignment-panel__group" role="group" aria-label="Flip">
            <button
              type="button"
              className="alignment-panel__btn"
              aria-label="Flip horizontal"
              data-testid="flip-horizontal"
              title="Flip horizontal"
              disabled={!canFlip}
              onClick={() => runFlip("horizontal")}
            >
              <FlipHorizontalIcon />
            </button>
            <button
              type="button"
              className="alignment-panel__btn"
              aria-label="Flip vertical"
              data-testid="flip-vertical"
              title="Flip vertical"
              disabled={!canFlip}
              onClick={() => runFlip("vertical")}
            >
              <FlipVerticalIcon />
            </button>
          </div>
          <div className="alignment-panel__divider" aria-hidden="true" />
        </>
      )}
      <div className="alignment-panel__group" role="group" aria-label="Align horizontal">
        {VERTICAL_EDGE.map(renderButton)}
      </div>
      <div className="alignment-panel__divider" aria-hidden="true" />
      <div className="alignment-panel__group" role="group" aria-label="Align vertical">
        {HORIZONTAL_EDGE.map(renderButton)}
      </div>
      <div className="alignment-panel__divider" aria-hidden="true" />
      <div className="alignment-panel__group" role="group" aria-label="Distribute">
        {DISTRIBUTE.map(renderButton)}
      </div>
      <div className="alignment-panel__divider" aria-hidden="true" />
      <div
        className="alignment-panel__group"
        role="group"
        aria-label="Distribute connectors"
      >
        <button
          ref={distributeBtnRef}
          type="button"
          className="alignment-panel__btn"
          aria-label="Distribute connectors"
          data-testid="distribute-connectors"
          data-consume-wheel=""
          data-level={level}
          disabled={!hasSideGroups}
          title={distributeTitle}
          onClick={handleDistributeClick}
        >
          <DistributeConnectorsIcon />
        </button>
      </div>
    </div>
  );
}

function FlipHorizontalIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 1" />
      <path d="M6 8 L3 5.5 L3 10.5 Z" fill="currentColor" opacity="0.9" />
      <path d="M10 8 L13 5.5 L13 10.5 Z" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

function FlipVerticalIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      <line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 1" />
      <path d="M8 6 L5.5 3 L10.5 3 Z" fill="currentColor" opacity="0.9" />
      <path d="M8 10 L5.5 13 L10.5 13 Z" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

function DistributeConnectorsIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2 2h12v1.5H2V2zm0 10.5h12V14H2v-1.5zM3.5 5.5h1.5v5H3.5v-5zm3.75 0h1.5v5h-1.5v-5zm3.75 0H12.5v5h-1.5v-5z"
      />
    </svg>
  );
}

function AlignIcon({ op }: { readonly op: AlignDistributeOp }) {
  switch (op) {
    case "alignLeft":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d="M2 2h1.5v12H2V2zm3 3h9v2.5H5V5zm0 5h6v2.5H5V10z" />
        </svg>
      );
    case "alignCenterX":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M7.25 2h1.5v12h-1.5V2zM3.5 5H6v2.5H3.5V5zM10 5h2.5v2.5H10V5zM4.5 10H6v2.5H4.5V10zM10 10h1.5v2.5H10V10z"
          />
        </svg>
      );
    case "alignRight":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d="M12.5 2H14v12h-1.5V2zM2 5h9v2.5H2V5zm3 5h6v2.5H5V10z" />
        </svg>
      );
    case "alignTop":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d="M2 2h12v1.5H2V2zm3 3h2.5v9H5V5zm5 0h2.5v6H10V5z" />
        </svg>
      );
    case "alignCenterY":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M2 7.25h12v1.5H2v-1.5zM5 3.5h2.5V6H5V3.5zM5 10h2.5v2.5H5V10zM10 4.5h2.5V6H10V4.5zM10 10h2.5v1.5H10V10z"
          />
        </svg>
      );
    case "alignBottom":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d="M2 12.5h12V14H2v-1.5zM5 2h2.5v9H5V2zm5 3h2.5v6H10V5z" />
        </svg>
      );
    case "distributeHorizontal":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M2 3h1.5v10H2V3zm12 0H12.5v10H14V3zM5.5 5.5h2v5h-2v-5zm3 0h2v5h-2v-5z"
          />
        </svg>
      );
    case "distributeVertical":
      return (
        <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M3 2h10v1.5H3V2zm0 12h10v-1.5H3V14zM5.5 5.5h5v2h-5v-2zm0 3h5v2h-5v-2z"
          />
        </svg>
      );
  }
}
