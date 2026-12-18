/**
 * Dialog to choose which template groups (and/or ungrouped Templates) to export.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  asCustomPaletteGroupId,
  customGroupExportFilename,
  encodeCustomGroupExport,
  type CustomPaletteGroup,
  type CustomPaletteGroupId,
  type IDiagramEngine,
  type TemplateDefinition,
} from "@drwr/core";

import { downloadFile } from "../utils/downloadFile";
import "./ExportTemplateGroupDialog.css";

/** Sentinel id used only while encoding the default Templates collection. */
const DEFAULT_TEMPLATES_EXPORT_ID = asCustomPaletteGroupId("__default_templates__");

export const DEFAULT_TEMPLATES_EXPORT_KEY = "templates" as const;

export type ExportTemplateGroupSelectionKey =
  | typeof DEFAULT_TEMPLATES_EXPORT_KEY
  | CustomPaletteGroupId;

export interface ExportTemplateGroupDialogProps {
  readonly engine: IDiagramEngine;
  readonly onClose: () => void;
}

function isUngrouped(definition: TemplateDefinition): boolean {
  return definition.customGroupId === null || definition.customGroupId === undefined;
}

export function ExportTemplateGroupDialog({
  engine,
  onClose,
}: ExportTemplateGroupDialogProps): React.ReactElement {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [groups, setGroups] = useState<readonly CustomPaletteGroup[]>([]);
  const [templates, setTemplates] = useState<readonly TemplateDefinition[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const catalog = engine.templateCatalog;
      if (catalog === null) {
        if (!cancelled) {
          setGroups([]);
          setTemplates([]);
          setLoading(false);
        }
        return;
      }
      const [listedGroups, listedTemplates] = await Promise.all([
        catalog.listGroups(),
        catalog.list(),
      ]);
      if (cancelled) return;
      const sortedGroups = [...listedGroups].sort((a, b) => a.name.localeCompare(b.name));
      setGroups(sortedGroups);
      setTemplates(listedTemplates);
      const initial = new Set<string>();
      if (listedTemplates.some(isUngrouped)) {
        initial.add(DEFAULT_TEMPLATES_EXPORT_KEY);
      }
      for (const group of sortedGroups) {
        if (listedTemplates.some((entry) => entry.customGroupId === group.id)) {
          initial.add(String(group.id));
        }
      }
      setSelected(initial);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [engine]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    dialogRef.current?.querySelector<HTMLElement>("button, input")?.focus();
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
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

  const ungroupedCount = useMemo(
    () => templates.filter(isUngrouped).length,
    [templates],
  );

  const options = useMemo(() => {
    const rows: {
      readonly key: string;
      readonly label: string;
      readonly count: number;
    }[] = [];
    if (ungroupedCount > 0) {
      rows.push({
        key: DEFAULT_TEMPLATES_EXPORT_KEY,
        label: "Templates",
        count: ungroupedCount,
      });
    }
    for (const group of groups) {
      const count = templates.filter((entry) => entry.customGroupId === group.id).length;
      if (count === 0) continue;
      rows.push({ key: String(group.id), label: group.name, count });
    }
    return rows;
  }, [groups, templates, ungroupedCount]);

  function toggleKey(key: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setError(null);
  }

  async function handleExport(): Promise<void> {
    if (selected.size === 0) {
      setError("Select at least one group or Templates");
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const now = new Date();
      for (const key of selected) {
        if (key === DEFAULT_TEMPLATES_EXPORT_KEY) {
          const members = templates.filter(isUngrouped).map((entry) => ({
            ...entry,
            customGroupId: DEFAULT_TEMPLATES_EXPORT_ID,
          }));
          const envelope = encodeCustomGroupExport({
            group: {
              id: DEFAULT_TEMPLATES_EXPORT_ID,
              name: "Templates",
              createdAt: now.toISOString(),
              updatedAt: now.toISOString(),
            },
            templates: members,
            now,
          });
          downloadFile(
            JSON.stringify(envelope, null, 2),
            customGroupExportFilename("Templates"),
            "application/json",
          );
          continue;
        }
        const group = groups.find((entry) => String(entry.id) === key);
        if (group === undefined) continue;
        const members = templates.filter((entry) => entry.customGroupId === group.id);
        const envelope = encodeCustomGroupExport({
          group,
          templates: members,
          now,
        });
        downloadFile(
          JSON.stringify(envelope, null, 2),
          customGroupExportFilename(group.name),
          "application/json",
        );
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal-dialog export-template-group-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="export-template-group-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="modal-dialog__title">
          Export Template Group
        </h2>
        <p className="export-template-group-dialog__hint">
          Choose Templates and/or custom groups to download. Each selection becomes its own
          file.
        </p>
        {loading ? (
          <p className="export-template-group-dialog__hint">Loading…</p>
        ) : options.length === 0 ? (
          <p className="export-template-group-dialog__hint" role="status">
            No templates to export yet.
          </p>
        ) : (
          <ul className="export-template-group-dialog__list">
            {options.map((option) => (
              <li key={option.key}>
                <label className="export-template-group-dialog__option">
                  <input
                    type="checkbox"
                    checked={selected.has(option.key)}
                    onChange={() => toggleKey(option.key)}
                  />
                  <span>
                    {option.label}
                    <span className="export-template-group-dialog__count">
                      {" "}
                      ({option.count})
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {error !== null ? (
          <p className="export-template-group-dialog__error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="modal-dialog__actions">
          <button
            type="button"
            className="modal-dialog__button"
            onClick={onClose}
            disabled={exporting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="modal-dialog__button modal-dialog__button--primary"
            data-testid="export-template-group-confirm"
            onClick={() => void handleExport()}
            disabled={exporting || loading || options.length === 0 || selected.size === 0}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
