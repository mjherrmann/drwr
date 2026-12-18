import { useEffect, useId, useRef, useState } from "react";

import {
  exportDiagramRaster,
  exportDiagramSvg,
  type ExportRasterFormat,
  type ExportScope,
  type IDiagramEngine,
} from "@drwr/core";

import { trackEvent } from "../analytics";
import { buildExportFilename, downloadFile, sanitizeExportFilenameSegment } from "../utils/downloadFile";
import { ColorPicker } from "./ColorPicker";
import { Select } from "./Select";
import "./ExportImageDialog.css";
export type ExportImageFormat = ExportRasterFormat | "svg";

export type ExportBackgroundMode = "transparent" | "color";

export interface ExportImageDialogProps {
  readonly engine: IDiagramEngine;
  readonly documentName: string;
  readonly onClose: () => void;
}

const FORMAT_EXTENSION: Record<ExportImageFormat, string> = {
  png: "png",
  jpeg: "jpg",
  webp: "webp",
  svg: "svg",
};

const RASTER_MIME: Record<ExportRasterFormat, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const DEFAULT_BACKGROUND_COLOR = "#ffffff";

const IMAGE_EXTENSION_PATTERN = /\.(png|jpe?g|webp|svg)$/i;

function supportsTransparentBackground(format: ExportImageFormat): boolean {
  return format !== "jpeg";
}

function extensionForFormat(format: ExportImageFormat): string {
  return FORMAT_EXTENSION[format];
}

/** Keep the basename when switching format; replace only the trailing extension. */
export function filenameWithFormat(filename: string, format: ExportImageFormat): string {
  const extension = extensionForFormat(format);
  const trimmed = filename.trim();
  const withoutExt = trimmed.replace(IMAGE_EXTENSION_PATTERN, "");
  const base = withoutExt.length > 0 ? withoutExt : "diagram";
  return `${sanitizeExportFilenameSegment(base)}.${extension}`;
}

/**
 * Modal for exporting the diagram as PNG, JPEG, WebP, or SVG: format, filename,
 * and transparent or solid background colour.
 */
export function ExportImageDialog({
  engine,
  documentName,
  onClose,
}: ExportImageDialogProps): React.ReactElement {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<ExportImageFormat>("png");
  const [filename, setFilename] = useState(() => buildExportFilename(documentName, "png"));
  const [backgroundMode, setBackgroundMode] = useState<ExportBackgroundMode>("transparent");
  const [backgroundColor, setBackgroundColor] = useState(DEFAULT_BACKGROUND_COLOR);
  const [scope, setScope] = useState<ExportScope>("full");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transparentAllowed = supportsTransparentBackground(format);
  const effectiveBackgroundMode: ExportBackgroundMode =
    transparentAllowed && backgroundMode === "transparent" ? "transparent" : "color";

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || focusables === undefined || focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  const handleFormatChange = (value: string): void => {
    const next = value as ExportImageFormat;
    setFormat(next);
    setFilename((current) => filenameWithFormat(current, next));
    if (!supportsTransparentBackground(next) && backgroundMode === "transparent") {
      setBackgroundMode("color");
    }
  };

  const resolveBackgroundColor = (): string | null =>
    effectiveBackgroundMode === "color" ? backgroundColor : null;

  const handleExport = async (): Promise<void> => {
    const downloadName = filenameWithFormat(filename, format);
    const background = resolveBackgroundColor();
    setExporting(true);
    setError(null);
    try {
      if (format === "svg") {
        const xml = exportDiagramSvg(engine, { scope, backgroundColor: background });
        downloadFile(xml, downloadName, "image/svg+xml");
      } else {
        const blob = await exportDiagramRaster(engine, {
          scope,
          backgroundColor: background,
          rasterFormat: format,
        });
        downloadFile(blob, downloadName, RASTER_MIME[format]);
      }
      trackEvent("image_exported", { format });
      onClose();
    } catch (err: unknown) {
      console.error("Image export failed:", err);
      const message = "Export failed. Please try again.";
      setError(message);
      trackEvent("app_error", {
        error_source: "export_ui",
        error_message: message,
        error_name: err instanceof Error ? err.name : undefined,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal-dialog export-image-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="modal-dialog__title">
          Export Image
        </h2>
        <div className="export-image-dialog__fields">
          <label className="export-image-dialog__field">
            <span className="export-image-dialog__label">Format</span>
            <Select aria-label="Image format" value={format} onChange={handleFormatChange}>
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
              <option value="svg">SVG</option>
            </Select>
          </label>
          <label className="export-image-dialog__field">
            <span className="export-image-dialog__label">File name</span>
            <input
              type="text"
              className="export-image-dialog__filename"
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              aria-label="File name"
              spellCheck={false}
            />
          </label>
          <label className="export-image-dialog__field">
            <span className="export-image-dialog__label">Scope</span>
            <Select
              aria-label="Export scope"
              value={scope}
              onChange={(value) => setScope(value as ExportScope)}
            >
              <option value="full">Full diagram</option>
              <option value="selection">Selection</option>
            </Select>
          </label>
          <fieldset className="export-image-dialog__fieldset">
            <legend className="export-image-dialog__label">Background</legend>
            <label className="export-image-dialog__radio">
              <input
                type="radio"
                name="export-background"
                checked={effectiveBackgroundMode === "transparent"}
                disabled={!transparentAllowed}
                onChange={() => setBackgroundMode("transparent")}
              />
              Transparent
              {!transparentAllowed ? (
                <span className="export-image-dialog__hint">(JPEG does not support transparency)</span>
              ) : null}
            </label>
            <label className="export-image-dialog__radio">
              <input
                type="radio"
                name="export-background"
                checked={effectiveBackgroundMode === "color"}
                onChange={() => setBackgroundMode("color")}
              />
              Colour
            </label>
            {effectiveBackgroundMode === "color" ? (
              <div className="export-image-dialog__color">
                <ColorPicker
                  aria-label="Background colour"
                  value={backgroundColor}
                  onChange={setBackgroundColor}
                />
                <span className="export-image-dialog__swatch-hex">{backgroundColor}</span>
              </div>
            ) : null}
          </fieldset>
        </div>
        {error !== null ? (
          <p className="export-image-dialog__error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="modal-dialog__actions">
          <button type="button" className="modal-dialog__button" onClick={onClose} disabled={exporting}>
            Cancel
          </button>
          <button
            type="button"
            className="modal-dialog__button modal-dialog__button--primary"
            onClick={() => void handleExport()}
            disabled={exporting || filename.trim().length === 0}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
