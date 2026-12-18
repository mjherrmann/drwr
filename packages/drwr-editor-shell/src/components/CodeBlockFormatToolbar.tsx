import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import {
  ROTATION_HANDLE_RADIUS,
  rotationHandlePosition,
  worldToScreen,
} from "@drwr/core";
import {
  CODE_BLOCK_LANGUAGES,
  CODE_BLOCK_TYPE_ID,
  createSetCodeBlockPayloadCommand,
  getCodeBlockPayload,
  resolveCodeFontSize,
  resolveShowLineNumbers,
} from "@drwr/plugin-shapes-content";
import { useDiagramEngine, useSelection, useViewport } from "@drwr/react";

import { useDiagramHostElement } from "./diagramHostDom";
import { Select } from "./Select";
import { useIsolateFromDiagramHost } from "./useIsolateFromDiagramHost";
import "./CodeBlockFormatToolbar.css";
/** Gap between the toolbar bottom and the rotation handle top. */
const TOOLBAR_GAP_PX = 8;

const FONT_SIZES = [10, 12, 14, 16, 18, 20] as const;

const LANGUAGE_LABELS: Record<(typeof CODE_BLOCK_LANGUAGES)[number], string> = {
  text: "Plain text",
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  json: "JSON",
  html: "HTML",
  css: "CSS",
  sql: "SQL",
  bash: "Bash",
};

/**
 * Floating formatting controls anchored above a single selected code-block.
 * Language, font size, and line-number toggle — no shape title/heading.
 */
export function CodeBlockFormatToolbar() {
  const engine = useDiagramEngine();
  const selection = useSelection();
  const viewport = useViewport();
  const host = useDiagramHostElement();
  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null);
  const [, setRevision] = useState(0);

  useIsolateFromDiagramHost(toolbarEl);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    const events = [
      "node:moved",
      "node:scaled",
      "node:rotated",
      "node:styled",
      "history:changed",
      "selection:changed",
      "viewport:changed",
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

  const document = engine.documentStore.getDocument();
  const node =
    selection.nodeIds.length === 1 && selection.connectorIds.length === 0
      ? (document.nodes.find((candidate) => candidate.id === selection.nodeIds[0]) ?? null)
      : null;
  const codeNode = node?.type === CODE_BLOCK_TYPE_ID ? node : null;
  const payload = codeNode !== null ? getCodeBlockPayload(String(codeNode.id)) : null;

  const patchPayload = useCallback(
    (patch: Partial<NonNullable<typeof payload>>, label: string) => {
      if (codeNode === null || payload === null) return;
      const command = createSetCodeBlockPayloadCommand(
        engine.documentStore,
        codeNode.id,
        { ...payload, ...patch },
        label,
      );
      if (!command.isNoOp()) {
        engine.execute(command);
      }
    },
    [engine, codeNode, payload],
  );

  if (codeNode === null || payload === null) return null;
  if (host === null) return null;

  // Sit just above selection chrome (rotation handle), not over the shape body.
  const handleScreen = worldToScreen(rotationHandlePosition(codeNode, viewport.zoom), viewport);
  const style: CSSProperties = {
    position: "absolute",
    left: handleScreen.x,
    top: handleScreen.y - ROTATION_HANDLE_RADIUS - TOOLBAR_GAP_PX,
    transform: "translate(-50%, -100%)",
    zIndex: 25,
  };

  const fontSize = resolveCodeFontSize(payload);
  const showLineNumbers = resolveShowLineNumbers(payload);
  const language = payload.language ?? "text";
  const languageValue = CODE_BLOCK_LANGUAGES.includes(
    language as (typeof CODE_BLOCK_LANGUAGES)[number],
  )
    ? language
    : "text";

  return createPortal(
    <div
      ref={setToolbarEl}
      className="code-block-format-toolbar"
      style={style}
      role="toolbar"
      aria-label="Code block formatting"
      data-testid="code-block-format-toolbar"
    >
      <label className="code-block-format-toolbar__field">
        <span className="code-block-format-toolbar__sr-only">Language</span>
        <Select
          aria-label="Language"
          value={languageValue}
          onChange={(language) => {
            patchPayload({ language }, "Set code language");
          }}
        >
          {CODE_BLOCK_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              {LANGUAGE_LABELS[lang]}
            </option>
          ))}
        </Select>
      </label>

      <label className="code-block-format-toolbar__field" title="Font size">
        <span className="code-block-format-toolbar__sr-only">Font size</span>
        <Select
          aria-label="Font size"
          value={String(fontSize)}
          onChange={(value) => {
            patchPayload({ fontSize: Number(value) }, "Set code font size");
          }}
        >
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
          {!FONT_SIZES.includes(fontSize as (typeof FONT_SIZES)[number]) ? (
            <option value={fontSize}>{fontSize}</option>
          ) : null}
        </Select>
      </label>

      <button
        type="button"
        className={
          showLineNumbers
            ? "code-block-format-toolbar__toggle code-block-format-toolbar__toggle--on"
            : "code-block-format-toolbar__toggle"
        }
        aria-pressed={showLineNumbers}
        aria-label="Line numbers"
        title="Line numbers"
        onClick={() => {
          patchPayload({ showLineNumbers: !showLineNumbers }, "Toggle line numbers");
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M3 3h2v1.5H3V3zm0 4h2v1.5H3V7zm0 4h2V12.5H3V11zm4-8h6v1.5H7V3zm0 4h6v1.5H7V7zm0 4h6V12.5H7V11z"
          />
        </svg>
      </button>
    </div>,
    host,
  );
}
