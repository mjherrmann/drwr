import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import {
  createCanvasLabelMetrics,
  createSetConnectorLabelTextCommand,
  createSetNodeLabelTextCommand,
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  nodeLabelEditorClientBox,
  type DiagramEngine,
  type LabelEditRequestedPayload,
  type NodeRecord,
  type SetLabelCommand,
} from "@drwr/core";
import { useDiagramEngine, useLabelEditRequest, useViewport } from "@drwr/react";

import { useDiagramHostElement } from "./diagramHostDom";
import { inlineLabelEditorStyle, wrappedNodeLabelEditorStyle } from "./labelEditorStyle";
import "./LabelEditor.css";
/**
 * Fixed-position ghost input for inline label editing on double-click.
 * Matches canvas label typography with a native caret; commits on Enter or blur.
 * Canvas label is suppressed while open so the DOM field is the sole visible text.
 * The document is not mutated until commit (avoids a second glyph under the editor).
 */
function readStoredLabelText(
  request: LabelEditRequestedPayload,
  store: DiagramEngine["documentStore"],
): string {
  const doc = store.getDocument();
  const { target } = request;
  if (target.kind === "node") {
    return doc.nodes.find((candidate) => candidate.id === target.nodeId)?.label?.text ?? "";
  }
  return doc.connectors.find((candidate) => candidate.id === target.connectorId)?.label?.text ?? "";
}

export function LabelEditor() {
  const engine = useDiagramEngine();
  const viewport = useViewport();
  const { request, close } = useLabelEditRequest();
  const host = useDiagramHostElement();
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const suppressBlurCommitRef = useRef(false);
  /** Tracks whether the current edit session already committed (Enter/blur). */
  const committedRef = useRef(false);
  /** Escape closes without persisting edits. */
  const cancelledRef = useRef(false);
  /** Latest field value — survives textarea unmount before effect cleanup (React 19). */
  const editTextRef = useRef("");
  const [editText, setEditText] = useState("");

  useEffect(() => {
    suppressBlurCommitRef.current = false;
    committedRef.current = false;
    cancelledRef.current = false;
    if (request === null) {
      editTextRef.current = "";
      setEditText("");
      return;
    }

    const initialText = readStoredLabelText(request, engine.documentStore);
    editTextRef.current = initialText;
    setEditText(initialText);

    const frame = requestAnimationFrame(() => {
      const field = fieldRef.current;
      if (field === null) return;
      field.focus({ preventScroll: true });
      const end = field.value.length;
      field.setSelectionRange(end, end);
    });

    return () => {
      cancelAnimationFrame(frame);
      // Flush uncommitted edits before suppressing blur: compare against the
      // stored label so clears commit too, and use editTextRef because fieldRef
      // may already be cleared when the textarea unmounts (React 19).
      if (!committedRef.current && !cancelledRef.current) {
        const pending = editTextRef.current;
        const stored = readStoredLabelText(request, engine.documentStore);
        if (pending !== stored) {
          const store = engine.documentStore;
          const { target } = request;
          if (target.kind === "node") {
            const node = store.getDocument().nodes.find((n) => n.id === target.nodeId);
            if (node !== undefined) {
              const cmd = createSetNodeLabelTextCommand(store, target.nodeId, pending);
              if (!cmd.isNoOp()) engine.execute(cmd);
            }
          } else {
            const conn = store.getDocument().connectors.find((c) => c.id === target.connectorId);
            if (conn !== undefined) {
              const cmd = createSetConnectorLabelTextCommand(store, target.connectorId, pending);
              if (!cmd.isNoOp()) engine.execute(cmd);
            }
          }
        }
      }
      suppressBlurCommitRef.current = true;
    };
  }, [engine, request]);

  const buildCommitCommand = useCallback(
    (raw: string): SetLabelCommand | null => {
      if (request === null) return null;
      const store = engine.documentStore;
      const target = request.target;

      if (target.kind === "node") {
        const node = store.getDocument().nodes.find((candidate) => candidate.id === target.nodeId);
        if (node === undefined) return null;
        return createSetNodeLabelTextCommand(store, target.nodeId, raw);
      }

      const connector = store
        .getDocument()
        .connectors.find((candidate) => candidate.id === target.connectorId);
      if (connector === undefined) return null;
      return createSetConnectorLabelTextCommand(store, target.connectorId, raw);
    },
    [engine, request],
  );

  const commit = useCallback(
    (raw: string): void => {
      if (request === null) return;
      committedRef.current = true;
      const cmd = buildCommitCommand(raw);
      if (cmd === null) {
        close();
        return;
      }
      if (!cmd.isNoOp()) {
        engine.execute(cmd);
      }
      close();
    },
    [buildCommitCommand, close, engine, request],
  );

  const cancel = useCallback((): void => {
    cancelledRef.current = true;
    close();
  }, [close]);

  useEffect(() => {
    if (request === null) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (committedRef.current || cancelledRef.current) return;
      const target = event.target;
      if (target instanceof Element && target.closest(".label-editor") !== null) return;
      commit(editTextRef.current);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [commit, request]);

  if (request === null) return null;
  if (host === null) return null;
  const hostRect = host.getBoundingClientRect();

  const { target } = request;
  const doc = engine.documentStore.getDocument();
  const node =
    target.kind === "node"
      ? doc.nodes.find((candidate) => candidate.id === target.nodeId)
      : undefined;
  const connector =
    target.kind === "connector"
      ? doc.connectors.find((candidate) => candidate.id === target.connectorId)
      : undefined;

  const label = node?.label ?? connector?.label;
  const docDefaults = effectiveDiagramDefaults(doc);
  const labelFontSize = effectiveLabelFontSize(label, docDefaults.labelFontSize);
  const labelFontFamily = effectiveLabelFontFamily(label, docDefaults.labelFontFamily);
  const labelFontWeight = effectiveLabelFontWeight(label, docDefaults.labelFontWeight);
  const labelColor = effectiveLabelColor(label, docDefaults.labelColor);
  const labelOpacity = effectiveLabelOpacity(label);
  const fontScale = viewport.zoom;
  const rotationDeg = target.kind === "node" && node !== undefined ? node.rotation : 0;

  const requestKey =
    target.kind === "node" ? `node-${target.nodeId}` : `connector-${target.connectorId}`;

  // Host-local coords so the editor can sit under overflow:hidden on the diagram surface.
  const anchorEditorStyle = {
    ...inlineLabelEditorStyle(
      label !== undefined
        ? {
            clientX: request.clientX - hostRect.left,
            clientY: request.clientY - hostRect.top,
            label,
            labelFontSize,
            labelColor,
            labelOpacity,
            fontScale,
            rotationDeg,
          }
        : {
            clientX: request.clientX - hostRect.left,
            clientY: request.clientY - hostRect.top,
            labelFontSize,
            labelColor,
            labelOpacity,
            fontScale,
            rotationDeg,
          },
    ),
    position: "absolute" as const,
  };

  const sharedHandlers = {
    "aria-label": "Shape label",
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      editTextRef.current = event.target.value;
      setEditText(event.target.value);
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancel();
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        commit(event.currentTarget.value);
      }
    },
    onMouseDown: (event: MouseEvent) => {
      event.stopPropagation();
    },
    onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = event.target.value;
      editTextRef.current = value;
      queueMicrotask(() => {
        if (suppressBlurCommitRef.current) return;
        commit(value);
      });
    },
  };

  if (target.kind === "node" && node !== undefined) {
    const metrics = createCanvasLabelMetrics(labelFontSize, labelFontFamily, labelFontWeight);
    const layoutNode: NodeRecord = {
      ...node,
      label: { ...node.label, text: editText },
    };
    const editorBox = nodeLabelEditorClientBox(
      layoutNode,
      labelFontSize,
      viewport,
      { left: 0, top: 0 },
      metrics,
    );

    return createPortal(
      <textarea
        ref={fieldRef as RefObject<HTMLTextAreaElement>}
        key={requestKey}
        className="label-editor label-editor--wrapped"
        rows={1}
        value={editText}
        style={{
          ...wrappedNodeLabelEditorStyle(
            editorBox,
            labelColor,
            labelOpacity,
            labelFontFamily,
            labelFontWeight,
          ),
          position: "absolute",
        }}
        {...sharedHandlers}
      />,
      host,
    );
  }

  return createPortal(
    <input
      ref={fieldRef as RefObject<HTMLInputElement>}
      key={requestKey}
      className="label-editor"
      type="text"
      value={editText}
      style={anchorEditorStyle}
      {...sharedHandlers}
    />,
    host,
  );
}
