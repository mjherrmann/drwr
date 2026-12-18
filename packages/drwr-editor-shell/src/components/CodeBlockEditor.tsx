import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";

import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import { mapLocalToWorld, worldToScreen, type NodeId, type NodeRecord } from "@drwr/core";
import {
  CODE_BLOCK_TYPE_ID,
  codeBlockPadPx,
  codeLineHeight,
  createSetCodeBlockContentCommand,
  getCodeBlockPayload,
  resolveCodeFontSize,
  resolveShowLineNumbers,
} from "@drwr/plugin-shapes-content";
import { useCodeBlockEditRequest, useDiagramEngine, useViewport } from "@drwr/react";

import { codeBlockLanguageExtension } from "./codeBlockLanguageExtension";
import { useDiagramHostElement } from "./diagramHostDom";
import "./CodeBlockEditor.css";
const CORNER_RADIUS = 8;

function isFormatToolbarTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".code-block-format-toolbar") !== null;
}

function editorChromeTheme(fontSizePx: number, lineHeightPx: number, padPx: number) {
  return EditorView.theme({
    "&": {
      height: "100%",
      width: "100%",
      fontSize: `${fontSizePx}px`,
      borderRadius: `${CORNER_RADIUS}px`,
    },
    "&.cm-focused": {
      outline: "none",
    },
    ".cm-scroller": {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      lineHeight: `${lineHeightPx}px`,
      overflow: "auto",
    },
    ".cm-content": {
      padding: `${padPx}px 0`,
      caretColor: "#e5e7eb",
    },
    ".cm-line": {
      padding: `0 ${padPx}px`,
    },
    ".cm-gutters": {
      backgroundColor: "#1e1e1e",
      color: "#6b7280",
      border: "none",
      paddingLeft: `${Math.max(4, padPx * 0.4)}px`,
    },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
    },
    ".cm-activeLine": {
      backgroundColor: "color-mix(in srgb, #fff 4%, transparent)",
    },
  });
}

interface CodeBlockOverlayProps {
  readonly node: NodeRecord;
  readonly editing: boolean;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly layoutRevision: number;
  readonly payloadRevision: number;
  readonly host: HTMLElement;
  readonly onCommit: (nodeId: NodeId, raw: string) => void;
  readonly onCancel: () => void;
}

/**
 * One CodeMirror surface for a code-block node. Read-only when idle so syntax
 * highlighting / oneDark chrome stay visible; editable while `editing`.
 */
function CodeBlockOverlay({
  node,
  editing,
  zoom,
  panX,
  panY,
  layoutRevision,
  payloadRevision,
  host,
  onCommit,
  onCancel,
}: CodeBlockOverlayProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const suppressBlurCommitRef = useRef(false);
  /** Tracks whether the current edit session already committed (Mod+Enter/blur). */
  const committedRef = useRef(false);
  const languageCompartment = useRef(new Compartment());
  const lineNumbersCompartment = useRef(new Compartment());
  const themeCompartment = useRef(new Compartment());
  const nodeId = node.id;

  useEffect(() => {
    suppressBlurCommitRef.current = false;
    committedRef.current = false;
    const host = hostRef.current;
    if (host === null) return;

    const payload = getCodeBlockPayload(String(nodeId), node);
    const baseFont = resolveCodeFontSize(payload);
    const fontSize = baseFont * zoom;
    const lineHeight = codeLineHeight(baseFont) * zoom;
    const pad = codeBlockPadPx() * zoom;
    const showLines = resolveShowLineNumbers(payload);

    const commitFromView = (view: EditorView): boolean => {
      committedRef.current = true;
      onCommit(nodeId, view.state.doc.toString());
      return true;
    };

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: payload.content,
        extensions: [
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          oneDark,
          placeholder("Type code…"),
          EditorState.readOnly.of(!editing),
          EditorView.editable.of(editing),
          keymap.of([
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
            {
              key: "Escape",
              run: () => {
                if (!editing) return false;
                onCancel();
                return true;
              },
            },
            {
              key: "Mod-Enter",
              run: (v) => (editing ? commitFromView(v) : false),
            },
          ]),
          languageCompartment.current.of(codeBlockLanguageExtension(payload.language)),
          lineNumbersCompartment.current.of(showLines ? lineNumbers() : []),
          themeCompartment.current.of(editorChromeTheme(fontSize, lineHeight, pad)),
          EditorView.domEventHandlers({
            blur: (_event, editorView) => {
              if (!editing) return;
              queueMicrotask(() => {
                if (suppressBlurCommitRef.current) return;
                if (isFormatToolbarTarget(document.activeElement)) return;
                if (editorView.dom.contains(document.activeElement)) return;
                committedRef.current = true;
                onCommit(nodeId, editorView.state.doc.toString());
              });
            },
          }),
        ],
      }),
    });

    viewRef.current = view;
    let frame = 0;
    if (editing) {
      frame = requestAnimationFrame(() => {
        view.focus();
        view.dispatch({
          selection: { anchor: view.state.doc.length },
        });
      });
    }

    return () => {
      cancelAnimationFrame(frame);
      // Flush uncommitted edits before suppressing: if the editor was in edit
      // mode and the user's text differs from the stored payload, commit now so
      // the deferred blur microtask (which we are about to suppress) does not
      // silently discard the user's changes.
      if (editing && !committedRef.current) {
        const currentText = view.state.doc.toString();
        const storedText = getCodeBlockPayload(String(nodeId), node).content;
        if (currentText !== storedText) {
          onCommit(nodeId, currentText);
        }
      }
      suppressBlurCommitRef.current = true;
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
    // Remount when switching idle ↔ editing so readOnly stays coherent.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zoom/payload via compartments
  }, [nodeId, node, editing, onCancel, onCommit]);

  useEffect(() => {
    const view = viewRef.current;
    if (view === null) return;

    const payload = getCodeBlockPayload(String(nodeId), node);
    const baseFont = resolveCodeFontSize(payload);
    const fontSize = baseFont * zoom;
    const lineHeight = codeLineHeight(baseFont) * zoom;
    const pad = codeBlockPadPx() * zoom;
    const showLines = resolveShowLineNumbers(payload);
    const docText = view.state.doc.toString();
    const nextText = payload.content;

    view.dispatch({
      ...(docText !== nextText && !editing
        ? { changes: { from: 0, to: docText.length, insert: nextText } }
        : {}),
      effects: [
        languageCompartment.current.reconfigure(codeBlockLanguageExtension(payload.language)),
        lineNumbersCompartment.current.reconfigure(showLines ? lineNumbers() : []),
        themeCompartment.current.reconfigure(editorChromeTheme(fontSize, lineHeight, pad)),
      ],
    });
  }, [nodeId, node, zoom, payloadRevision, editing]);

  void layoutRevision;

  const topLeft = mapLocalToWorld({ x: 0, y: 0 }, node);
  const origin = worldToScreen(topLeft, { panX, panY, zoom });
  const widthPx = node.bounds.width * Math.abs(node.scaleX) * zoom;
  const heightPx = node.bounds.height * Math.abs(node.scaleY) * zoom;
  const style: CSSProperties = {
    // Absolute inside the clipped diagram host so overlays never cover side chrome.
    position: "absolute",
    left: origin.x,
    top: origin.y,
    width: widthPx,
    height: heightPx,
    ...(node.rotation !== 0
      ? { transform: `rotate(${node.rotation}deg)`, transformOrigin: "0 0" }
      : {}),
    zIndex: editing ? 20 + node.zIndex : 15 + node.zIndex,
    boxSizing: "border-box",
    border: "none",
    borderRadius: CORNER_RADIUS * zoom,
    overflow: "hidden",
    // Idle overlays must not steal pan/select; editing captures pointer.
    pointerEvents: editing ? "auto" : "none",
    background: "#1e1e1e",
  };

  return createPortal(
    <div
      ref={hostRef}
      className={editing ? "code-block-editor code-block-editor--editing" : "code-block-editor"}
      role={editing ? "textbox" : "presentation"}
      aria-label={editing ? "Code block content" : undefined}
      aria-multiline={editing ? true : undefined}
      aria-hidden={editing ? undefined : true}
      style={style}
      onMouseDown={
        editing
          ? (event: MouseEvent) => {
              event.stopPropagation();
            }
          : undefined
      }
    />,
    host,
  );
}

/**
 * CodeMirror overlays for every code-block on the canvas.
 * Idle nodes stay read-only (syntax highlighting + oneDark); double-click makes one editable.
 */
export function CodeBlockEditor() {
  const engine = useDiagramEngine();
  const viewport = useViewport();
  const { request, close } = useCodeBlockEditRequest();
  const host = useDiagramHostElement();
  const [payloadRevision, setPayloadRevision] = useState(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const editNodeId = request?.nodeId ?? null;

  const onCommit = useCallback(
    (nodeId: NodeId, raw: string): void => {
      if (editNodeId !== nodeId) return;
      const command = createSetCodeBlockContentCommand(engine.documentStore, nodeId, raw);
      if (!command.isNoOp()) {
        engine.execute(command);
      }
      close();
    },
    [close, editNodeId, engine],
  );

  const onCancel = useCallback((): void => {
    close();
  }, [close]);

  useEffect(() => {
    const bumpPayload = (): void => setPayloadRevision((v) => v + 1);
    const bumpLayout = (): void => setLayoutRevision((v) => v + 1);
    const payloadEvents = [
      "history:changed",
      "node:styled",
      "node:added",
      "node:removed",
      "document:loaded",
    ] as const;
    const layoutEvents = [
      "node:moved",
      "node:scaled",
      "node:rotated",
      "node:zChanged",
      "history:changed",
      "node:added",
      "node:removed",
      "viewport:changed",
      "document:loaded",
    ] as const;
    for (const event of payloadEvents) {
      engine.eventBus.on(event, bumpPayload);
    }
    for (const event of layoutEvents) {
      engine.eventBus.on(event, bumpLayout);
    }
    return () => {
      for (const event of payloadEvents) {
        engine.eventBus.off(event, bumpPayload);
      }
      for (const event of layoutEvents) {
        engine.eventBus.off(event, bumpLayout);
      }
    };
  }, [engine]);

  const nodes = [...engine.documentStore.getDocument().nodes]
    .filter((candidate) => candidate.type === CODE_BLOCK_TYPE_ID)
    .sort((a, b) => a.zIndex - b.zIndex);

  if (host === null) return null;

  return (
    <>
      {nodes.map((node) => (
        <CodeBlockOverlay
          key={String(node.id)}
          node={node}
          editing={editNodeId === node.id}
          zoom={viewport.zoom}
          panX={viewport.panX}
          panY={viewport.panY}
          layoutRevision={layoutRevision}
          payloadRevision={payloadRevision}
          host={host}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      ))}
    </>
  );
}
