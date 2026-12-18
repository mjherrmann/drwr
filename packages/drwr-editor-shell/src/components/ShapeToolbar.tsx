import { useEffect, useMemo, useRef, useState } from "react";

import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  PaletteItem,
  ResolvedContextMenuItem,
} from "@drwr/core";
import {
  createCustomPaletteGroup,
  customGroupExportFilename,
  customPaletteCategory,
  encodeCustomGroupExport,
  moveTemplateToCustomGroup,
  parseCustomPaletteCategory,
} from "@drwr/core";
import {
  REMOVE_TEMPLATE_HINT,
  TEMPLATE_PALETTE_CATEGORY,
  buildTemplatePaletteItems,
  deleteTemplateFromCatalog,
  type TemplatePaletteItem,
} from "@drwr/plugin-selection-groups";
import { useDiagramEngine } from "@drwr/react";

import { DRWR_NODE_TYPE_MIME } from "./DiagramDropHost";
import {
  clearPaletteDragTypeIdDeferred,
  setPaletteDragTypeId,
  suppressNativeDragImage,
} from "./dropUtils";
import { NewCustomGroupDialog } from "./NewCustomGroupDialog";
import {
  beginPalettePointerPlace,
  commitPalettePointerPlace,
  endPalettePointerPlace,
  PALETTE_PLACE_MOVE_PX,
  updatePalettePointerPreview,
  usesPalettePointerPlace,
} from "./palettePointerPlace";
import { groupPaletteItems, humanizeCategory, isGroupExpanded } from "./paletteUtils";
import {
  ShapePreviewMount,
  templatePreviewFingerprint,
} from "./ShapePreviewMount";
import {
  clampShapeToolbarWidth,
  loadShapeToolbarWidth,
  saveShapeToolbarWidth,
  SHAPE_TOOLBAR_MAX_WIDTH_PX,
  SHAPE_TOOLBAR_MIN_WIDTH_PX,
} from "./shapeToolbarWidth";
import { TemplateTileContextMenu } from "./TemplateTileContextMenu";
import { PaletteGroupContextMenu } from "./PaletteGroupContextMenu";
import {
  removeTemplatePreviewCacheEntry,
  setTemplatePreviewCache,
} from "./templatePreviewCache";
import { downloadFile } from "../utils/downloadFile";
import "./ShapeToolbar.css";

export interface ShapeToolbarProps {
  /** Called when a place gesture (touch/pen drag or HTML5 drag) completes. */
  readonly onPlaceGestureEnd?: () => void;
}

type PaletteTile = PaletteItem | TemplatePaletteItem;

interface TileMenuState {
  readonly x: number;
  readonly y: number;
  readonly templateId: TemplatePaletteItem["templateId"];
  readonly customGroupId: CustomPaletteGroupId | null;
  readonly pluginItems: readonly ResolvedContextMenuItem[];
}

interface HeaderMenuState {
  readonly x: number;
  readonly y: number;
  readonly groupId: CustomPaletteGroupId;
  readonly pluginItems: readonly ResolvedContextMenuItem[];
}

function isTemplatePaletteItem(item: PaletteTile): item is TemplatePaletteItem {
  return "templateId" in item && "previewMode" in item;
}

function sortDefinitionsByCreatedAt<T extends { readonly createdAt: string }>(
  definitions: readonly T[],
): readonly T[] {
  return [...definitions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function ShapeToolbar({ onPlaceGestureEnd }: ShapeToolbarProps = {}) {
  const engine = useDiagramEngine();
  const [templateItems, setTemplateItems] = useState<readonly TemplatePaletteItem[]>([]);
  const [customGroups, setCustomGroups] = useState<readonly CustomPaletteGroup[]>([]);
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const [tileMenu, setTileMenu] = useState<TileMenuState | null>(null);
  const [headerMenu, setHeaderMenu] = useState<HeaderMenuState | null>(null);
  const [newGroupForTemplateId, setNewGroupForTemplateId] = useState<
    TemplatePaletteItem["templateId"] | null
  >(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [widthPx, setWidthPx] = useState(loadShapeToolbarWidth);
  const placeSessionRef = useRef<{
    pointerId: number;
    typeId: string;
    startX: number;
    startY: number;
    active: boolean;
    /** When set, a tap (no drag) activates this canvas tool instead of placing. */
    canvasToolId: string | undefined;
  } | null>(null);
  /** Mouse click activates canvasToolId; touch/pen use the place-session tap path. */
  const lastPointerTypeRef = useRef<string>("mouse");
  const resizeSessionRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);

  // Keep TopBar's diagram-column start aligned with the shapes/diagram edge.
  useEffect(() => {
    const shell = document.querySelector(".app-shell");
    if (!(shell instanceof HTMLElement)) return;
    shell.style.setProperty("--shape-toolbar-width", `${widthPx}px`);
    return () => {
      shell.style.removeProperty("--shape-toolbar-width");
    };
  }, [widthPx]);

  function beginResize(event: React.PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    resizeSessionRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: widthPx,
    };
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture unsupported / already released.
    }
    document.documentElement.classList.add("shape-toolbar-resizing");

    const onMove = (moveEvent: PointerEvent): void => {
      const session = resizeSessionRef.current;
      if (session === null || moveEvent.pointerId !== session.pointerId) return;
      const next = clampShapeToolbarWidth(
        session.startWidth + (moveEvent.clientX - session.startX),
      );
      setWidthPx(next);
    };

    const onUp = (upEvent: PointerEvent): void => {
      const session = resizeSessionRef.current;
      if (session === null || upEvent.pointerId !== session.pointerId) return;
      resizeSessionRef.current = null;
      document.documentElement.classList.remove("shape-toolbar-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        handle.releasePointerCapture(upEvent.pointerId);
      } catch {
        // Already released.
      }
      setWidthPx((current) => {
        const clamped = clampShapeToolbarWidth(current);
        saveShapeToolbarWidth(clamped);
        return clamped;
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  useEffect(() => {
    let cancelled = false;
    let refreshSeq = 0;

    async function refreshTemplates(): Promise<void> {
      const seq = ++refreshSeq;
      const catalog = engine.templateCatalog;
      if (catalog === null) {
        if (!cancelled && seq === refreshSeq) {
          setTemplateItems([]);
          setCustomGroups([]);
          setTemplatePreviewCache([]);
        }
        return;
      }
      const [definitions, groups] = await Promise.all([
        catalog.list(),
        catalog.listGroups(),
      ]);
      if (cancelled || seq !== refreshSeq) return;
      const items = buildTemplatePaletteItems(sortDefinitionsByCreatedAt(definitions), {
        groups,
      });
      setTemplateItems(items);
      setCustomGroups(groups);
      setTemplatePreviewCache(
        items.map((item) => ({ id: item.templateId, snapshot: item.snapshot })),
      );
    }

    void refreshTemplates();
    const unsub = engine.eventBus.on("templateCatalog:changed", () => {
      void refreshTemplates();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [engine]);

  function notifyCatalogChanged(): void {
    engine.eventBus.emit("templateCatalog:changed", {});
  }

  function openPaletteCategory(category: string): void {
    setOpenState((prev) => ({ ...prev, [category]: true }));
  }

  function removeTemplateTile(templateId: TemplatePaletteItem["templateId"]): void {
    setTemplateItems((prev) => prev.filter((item) => item.templateId !== templateId));
    removeTemplatePreviewCacheEntry(templateId);
    void deleteTemplateFromCatalog(engine, templateId);
  }

  async function moveTemplate(
    templateId: TemplatePaletteItem["templateId"],
    customGroupId: CustomPaletteGroupId | null,
  ): Promise<void> {
    const catalog = engine.templateCatalog;
    if (catalog === null) return;
    try {
      await moveTemplateToCustomGroup(catalog, templateId, customGroupId);
      openPaletteCategory(
        customGroupId === null
          ? TEMPLATE_PALETTE_CATEGORY
          : customPaletteCategory(customGroupId),
      );
      notifyCatalogChanged();
      setLibraryError(null);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Could not move template";
      setLibraryError(message);
    }
  }

  async function exportCustomGroup(groupId: CustomPaletteGroupId): Promise<void> {
    const catalog = engine.templateCatalog;
    if (catalog === null) return;
    const group = await catalog.getGroup(groupId);
    if (group === undefined) return;
    const templates = await catalog.list();
    const members = templates.filter((t) => t.customGroupId === groupId);
    if (members.length === 0) return;
    const envelope = encodeCustomGroupExport({ group, templates: members });
    downloadFile(
      JSON.stringify(envelope, null, 2),
      customGroupExportFilename(group.name),
      "application/json",
    );
  }

  const groupNameByCategory = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of customGroups) {
      map.set(customPaletteCategory(group.id), group.name);
    }
    return map;
  }, [customGroups]);

  function sectionLabel(category: string): string {
    return groupNameByCategory.get(category) ?? humanizeCategory(category);
  }

  const groups = useMemo(() => {
    const registryItems = engine.pluginHost.getPaletteItems();
    return groupPaletteItems([...registryItems, ...templateItems], {
      labelForCategory: (category) =>
        groupNameByCategory.get(category) ?? humanizeCategory(category),
    });
  }, [engine, templateItems, groupNameByCategory]);

  function clearPlaceListeners(
    onMove: (event: PointerEvent) => void,
    onUp: (event: PointerEvent) => void,
  ): void {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  }

  function activatePaletteItem(
    event: React.PointerEvent<HTMLButtonElement>,
    item: PaletteItem,
  ): void {
    lastPointerTypeRef.current = event.pointerType;
    if (item.canvasToolId !== undefined) {
      // Touch/pen: drag places a default line; tap activates the two-click tool.
      // Mouse: HTML5 drag places; click activates the tool (see onClick).
      if (usesPalettePointerPlace(event.pointerType)) {
        startPointerPlace(event, item.typeId, item.canvasToolId);
      }
      return;
    }
    startPointerPlace(event, item.typeId);
  }

  function startPointerPlace(
    event: React.PointerEvent<HTMLButtonElement>,
    typeId: string,
    canvasToolId?: string,
  ): void {
    if (event.button !== 0 || !usesPalettePointerPlace(event.pointerType)) return;

    const button = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    placeSessionRef.current = {
      pointerId,
      typeId,
      startX,
      startY,
      active: false,
      canvasToolId,
    };

    const onMove = (moveEvent: PointerEvent): void => {
      const session = placeSessionRef.current;
      if (session === null || moveEvent.pointerId !== session.pointerId) return;

      if (!session.active) {
        const dist = Math.hypot(
          moveEvent.clientX - session.startX,
          moveEvent.clientY - session.startY,
        );
        if (dist < PALETTE_PLACE_MOVE_PX) return;
        session.active = true;
        beginPalettePointerPlace(session.typeId);
        try {
          button.setPointerCapture(session.pointerId);
        } catch {
          // jsdom / expired capture — preview + drop still work via window listeners.
        }
      }

      moveEvent.preventDefault();
      updatePalettePointerPreview(
        engine,
        session.typeId,
        moveEvent.clientX,
        moveEvent.clientY,
      );
    };

    const onUp = (upEvent: PointerEvent): void => {
      const session = placeSessionRef.current;
      if (session === null || upEvent.pointerId !== session.pointerId) return;
      clearPlaceListeners(onMove, onUp);
      placeSessionRef.current = null;

      if (session.active) {
        void commitPalettePointerPlace(
          engine,
          session.typeId,
          upEvent.clientX,
          upEvent.clientY,
        );
        endPalettePointerPlace();
        onPlaceGestureEnd?.();
        return;
      }

      if (session.canvasToolId !== undefined) {
        engine.pluginHost.toolRegistry.setActiveToolId(session.canvasToolId);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  const existingGroupNames = customGroups.map((group) => group.name);

  return (
    <aside
      id="shape-toolbar"
      className="shape-toolbar"
      aria-label="Shape palette"
      data-testid="shape-toolbar"
      style={{ ["--shape-toolbar-width" as string]: `${widthPx}px` }}
    >
      <h2 className="shape-toolbar__title">Shapes</h2>
      <div
        className="shape-toolbar__resize-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize shapes panel"
        aria-valuemin={SHAPE_TOOLBAR_MIN_WIDTH_PX}
        aria-valuemax={SHAPE_TOOLBAR_MAX_WIDTH_PX}
        aria-valuenow={widthPx}
        data-testid="shape-toolbar-resize-handle"
        onPointerDown={beginResize}
      >
        <span className="shape-toolbar__resize-grip" aria-hidden="true" />
      </div>
      {libraryError !== null ? (
        <p className="shape-toolbar__import-error" role="alert">
          {libraryError}
        </p>
      ) : null}
      {groups.map((group) => {
        const customGroupId = parseCustomPaletteCategory(group.category);
        return (
          <details
            key={group.category}
            className="shape-toolbar__group"
            open={isGroupExpanded(group.category, openState)}
            onToggle={(event) => {
              const isOpen = event.currentTarget.open;
              setOpenState((prev) => ({ ...prev, [group.category]: isOpen }));
            }}
          >
            <summary
              className="shape-toolbar__group-header"
              onContextMenu={(event) => {
                if (customGroupId === null) return;
                event.preventDefault();
                event.stopPropagation();
                setTileMenu(null);
                setHeaderMenu({
                  x: event.clientX,
                  y: event.clientY,
                  groupId: customGroupId,
                  pluginItems: engine.pluginHost.contextMenuRegistry.resolve("paletteGroup", {
                    engine,
                    target: { groupId: customGroupId },
                  }),
                });
              }}
            >
              <span>{sectionLabel(group.category)}</span>
            </summary>
            <ul className="shape-toolbar__list shape-toolbar__list--grid">
              {group.items.map((item) => {
                const tile = item as PaletteTile;
                const templateItem = isTemplatePaletteItem(tile) ? tile : undefined;
                const title =
                  templateItem !== undefined
                    ? `${item.label} — ${REMOVE_TEMPLATE_HINT}`
                    : item.label;
                return (
                  <li key={item.typeId}>
                    <button
                      type="button"
                      className="shape-toolbar__item"
                      draggable
                      data-type-id={item.typeId}
                      aria-label={item.label}
                      title={title}
                      onPointerDown={(event) => activatePaletteItem(event, item)}
                      onClick={() => {
                        if (
                          item.canvasToolId === undefined ||
                          usesPalettePointerPlace(lastPointerTypeRef.current)
                        ) {
                          return;
                        }
                        engine.pluginHost.toolRegistry.setActiveToolId(item.canvasToolId);
                      }}
                      onContextMenu={(event) => {
                        if (templateItem === undefined) return;
                        event.preventDefault();
                        event.stopPropagation();
                        setHeaderMenu(null);
                        setTileMenu({
                          x: event.clientX,
                          y: event.clientY,
                          templateId: templateItem.templateId,
                          customGroupId: templateItem.customGroupId ?? null,
                          pluginItems: engine.pluginHost.contextMenuRegistry.resolve(
                            "templateTile",
                            {
                              engine,
                              target: {
                                templateId: templateItem.templateId,
                                customGroupId: templateItem.customGroupId ?? null,
                              },
                            },
                          ),
                        });
                      }}
                      onDragStart={(event) => {
                        setPaletteDragTypeId(item.typeId);
                        event.dataTransfer.setData(DRWR_NODE_TYPE_MIME, item.typeId);
                        event.dataTransfer.setData("text/plain", item.typeId);
                        event.dataTransfer.effectAllowed = "copy";
                        suppressNativeDragImage(event.dataTransfer);
                      }}
                      onDragEnd={() => {
                        clearPaletteDragTypeIdDeferred();
                        onPlaceGestureEnd?.();
                      }}
                    >
                      <ShapePreviewMount
                        key={
                          templateItem !== undefined
                            ? templatePreviewFingerprint(templateItem)
                            : item.typeId
                        }
                        engine={engine}
                        typeId={item.typeId}
                        className="shape-toolbar__preview"
                        {...(templateItem !== undefined ? { templateItem } : {})}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}

      {tileMenu !== null ? (
        <TemplateTileContextMenu
          x={tileMenu.x}
          y={tileMenu.y}
          currentGroupId={tileMenu.customGroupId}
          groups={customGroups}
          pluginItems={tileMenu.pluginItems}
          onClose={() => setTileMenu(null)}
          onDelete={() => removeTemplateTile(tileMenu.templateId)}
          onMoveToTemplates={() => {
            void moveTemplate(tileMenu.templateId, null);
          }}
          onMoveToGroup={(groupId) => {
            void moveTemplate(tileMenu.templateId, groupId);
          }}
          onMoveToNewGroup={() => {
            setNewGroupForTemplateId(tileMenu.templateId);
          }}
        />
      ) : null}

      {headerMenu !== null ? (
        <PaletteGroupContextMenu
          x={headerMenu.x}
          y={headerMenu.y}
          exportDisabled={
            templateItems.filter((item) => item.customGroupId === headerMenu.groupId).length === 0
          }
          pluginItems={headerMenu.pluginItems}
          onExport={() => {
            void exportCustomGroup(headerMenu.groupId);
          }}
          onClose={() => setHeaderMenu(null)}
        />
      ) : null}

      {newGroupForTemplateId !== null ? (
        <NewCustomGroupDialog
          existingNames={existingGroupNames}
          onCancel={() => setNewGroupForTemplateId(null)}
          onConfirm={(name) => {
            const templateId = newGroupForTemplateId;
            setNewGroupForTemplateId(null);
            void (async () => {
              const catalog = engine.templateCatalog;
              if (catalog === null) return;
              try {
                const group = await createCustomPaletteGroup(catalog, name);
                await moveTemplateToCustomGroup(catalog, templateId, group.id);
                openPaletteCategory(customPaletteCategory(group.id));
                notifyCatalogChanged();
                setLibraryError(null);
              } catch (error: unknown) {
                const message =
                  error instanceof Error
                    ? error.message
                    : "Could not create custom group";
                setLibraryError(message);
              }
            })();
          }}
        />
      ) : null}
    </aside>
  );
}
