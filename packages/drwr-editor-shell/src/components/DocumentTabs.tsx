import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import {
  BrowserAssetCacheRepository,
  type DocumentId,
  type DocumentMeta,
  type ResolvedContextMenuItem,
} from "@drwr/core";
import { useDiagramEngine, useDocumentList, useDocumentMeta } from "@drwr/react";

import { trackEvent } from "../analytics";
import { useOpenDocumentSet } from "../bootstrap/OpenDocumentSetProvider";
import {
  dedupeDocumentIds,
  readOpenDocumentIds,
} from "../bootstrap/openDocumentSet";
import { writeLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { collectImageContentHashes } from "../features/diagramAssets";
import { getDiagramImageAssetsPolicy } from "../features/diagramImageAssetsPolicy";
import { pluginHooks } from "../features/pluginHookRegistry";
import { useToast } from "../toast/ToastProvider";
import { DiagramMetadataDialog } from "./DiagramMetadataDialog";
import { TabContextMenu } from "./TabContextMenu";
import { UiSlotHost } from "./uiSlots/UiSlotHost";
import "./DocumentTabs.css";

type TabMenuState = {
  readonly documentId: DocumentId;
  readonly clientX: number;
  readonly clientY: number;
  readonly pluginItems: readonly ResolvedContextMenuItem[];
};

/** Sticky signaling rejoin must not abort tab create/switch/delete. */
async function notifyDocumentActivatedSafe(): Promise<void> {
  try {
    await pluginHooks.onDocumentActivated();
  } catch {
    // Local document lifecycle continues; collab surfaces its own toast.
  }
}

/** Prefer a distinct sibling id so duplicate openIds cannot pick `removeId` as next. */
function pickSiblingId(
  docs: readonly DocumentMeta[],
  removeId: DocumentId,
  index: number,
): DocumentId | null {
  for (let i = index + 1; i < docs.length; i += 1) {
    const id = docs[i]?.id;
    if (id !== undefined && id !== removeId) return id;
  }
  for (let i = index - 1; i >= 0; i -= 1) {
    const id = docs[i]?.id;
    if (id !== undefined && id !== removeId) return id;
  }
  return null;
}

function messageFromUnknown(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return fallback;
}

/**
 * Document tab strip below the top bar: switch, create, close, rename, delete.
 * Collaboration Share_UI mounts in the trailing slot (far RHS under the backend select).
 */
export function DocumentTabs() {
  const engine = useDiagramEngine();
  const { showToast } = useToast();
  const library = useDocumentList();
  const active = useDocumentMeta();
  const { openIds, openDocument, closeDocument, setOpenIds } = useOpenDocumentSet();
  const [editingId, setEditingId] = useState<DocumentId | null>(null);
  const [editValue, setEditValue] = useState("");
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const [metaTargetId, setMetaTargetId] = useState<DocumentId | null>(null);
  const [tabBusy, setTabBusy] = useState(false);

  /** Serialize close/delete/create so overlapping empty-tab deletes cannot race. */
  const tabOpChainRef = useRef(Promise.resolve());
  const tabOpDepthRef = useRef(0);

  const enqueueTabOp = useCallback((op: () => Promise<void>): Promise<void> => {
    tabOpDepthRef.current += 1;
    setTabBusy(true);
    const run = tabOpChainRef.current.then(op, op);
    tabOpChainRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run.finally(() => {
      tabOpDepthRef.current -= 1;
      if (tabOpDepthRef.current === 0) {
        setTabBusy(false);
      }
    });
  }, []);

  /** Focus when the input mounts — including after async list refresh on create. */
  const setRenameInputRef = useCallback((node: HTMLInputElement | null) => {
    if (node !== null) {
      node.focus();
      node.select();
    }
  }, []);

  const documents = useMemo((): readonly DocumentMeta[] => {
    const byId = new Map(library.map((doc) => [doc.id, doc] as const));
    const result: DocumentMeta[] = [];
    for (const id of dedupeDocumentIds(openIds)) {
      const doc = byId.get(id);
      if (doc !== undefined) result.push(doc);
    }
    return result;
  }, [library, openIds]);

  /** Prefer localStorage open-set (updated synchronously) over React state mid-queue. */
  const resolveOpenDocuments = useCallback(async (): Promise<readonly DocumentMeta[]> => {
    const libraryNow = await engine.listDocuments();
    const byId = new Map(libraryNow.map((doc) => [doc.id, doc] as const));
    const result: DocumentMeta[] = [];
    for (const id of readOpenDocumentIds()) {
      const doc = byId.get(id);
      if (doc !== undefined) result.push(doc);
    }
    return result;
  }, [engine]);

  const switchTo = useCallback(
    async (id: DocumentId) => {
      await enqueueTabOp(async () => {
        if (id === engine.documentStore.getDocument().id) return;
        await engine.flushAutosave();
        await engine.loadDocument(id);
        writeLastDocumentId(id);
        await notifyDocumentActivatedSafe();
      });
    },
    [engine, enqueueTabOp],
  );

  const commitRename = useCallback(
    async (id: DocumentId, name: string) => {
      const trimmed = name.trim();
      setEditingId(null);
      if (trimmed.length === 0) return;

      await enqueueTabOp(async () => {
        if (id !== engine.documentStore.getDocument().id) {
          await engine.flushAutosave();
          await engine.loadDocument(id);
          writeLastDocumentId(id);
          await notifyDocumentActivatedSafe();
        }
        if (trimmed !== engine.documentStore.getDocument().name) {
          engine.renameDocument(trimmed);
        }
      });
    },
    [engine, enqueueTabOp],
  );

  const cancelRename = useCallback(() => {
    setEditingId(null);
  }, []);

  const startRename = useCallback((id: DocumentId, currentName: string) => {
    setEditingId(id);
    setEditValue(currentName);
  }, []);

  const handleCreate = useCallback(async () => {
    await enqueueTabOp(async () => {
      await engine.flushAutosave();
      await engine.createDocument();
      const doc = engine.documentStore.getDocument();
      openDocument(doc.id);
      writeLastDocumentId(doc.id);
      trackEvent("diagram_created", { source: "tab" });
      await notifyDocumentActivatedSafe();
      startRename(doc.id, doc.name);
    });
  }, [engine, enqueueTabOp, openDocument, startRename]);

  const deleteDocumentNow = useCallback(
    async (id: DocumentId): Promise<void> => {
      const docs = await resolveOpenDocuments();
      const index = docs.findIndex((doc) => doc.id === id);
      if (index < 0) return;

      const wasActiveAtStart = id === engine.documentStore.getDocument().id;
      const hashesToGc = wasActiveAtStart
        ? collectImageContentHashes(engine.documentStore.getDocument())
        : [];

      const imagePolicy = getDiagramImageAssetsPolicy();
      const remote = await imagePolicy.beforeLocalDiagramDelete(id);
      if (!imagePolicy.allowsLocalDiagramDelete(remote)) {
        showToast(remote.message ?? "Could not delete the diagram from the cloud");
        return;
      }

      // Re-resolve after remote await — prior queued ops may have changed the open set.
      const docsAfterRemote = await resolveOpenDocuments();
      const indexAfter = docsAfterRemote.findIndex((doc) => doc.id === id);
      if (indexAfter < 0) {
        closeDocument(id);
        return;
      }

      const sibling = pickSiblingId(docsAfterRemote, id, indexAfter);
      const isActive = id === engine.documentStore.getDocument().id;

      if (sibling === null) {
        await engine.flushAutosave();
        await engine.createDocument();
        const newId = engine.documentStore.getDocument().id;
        await engine.deleteDocument(id);
        setOpenIds([newId]);
        writeLastDocumentId(newId);
        trackEvent("diagram_created", { source: "tab" });
        if (hashesToGc.length > 0) {
          void new BrowserAssetCacheRepository().deleteAssets(hashesToGc);
        }
        await notifyDocumentActivatedSafe();
        return;
      }

      if (isActive) {
        await engine.flushAutosave();
        await engine.loadDocument(sibling);
        writeLastDocumentId(sibling);
        if (engine.documentStore.getDocument().id === id) {
          showToast("Could not switch away from the diagram before deleting it");
          return;
        }
      }

      await engine.deleteDocument(id);
      if (hashesToGc.length > 0) {
        void new BrowserAssetCacheRepository().deleteAssets(hashesToGc);
      }
      closeDocument(id);
      if (isActive) {
        await notifyDocumentActivatedSafe();
      }
    },
    [closeDocument, engine, resolveOpenDocuments, setOpenIds, showToast],
  );

  const handleDelete = useCallback(
    async (id: DocumentId) => {
      await enqueueTabOp(async () => {
        try {
          await deleteDocumentNow(id);
        } catch (error: unknown) {
          showToast(messageFromUnknown(error, "Could not delete the diagram"));
        }
      });
    },
    [deleteDocumentNow, enqueueTabOp, showToast],
  );

  const handleClose = useCallback(
    async (id: DocumentId) => {
      await enqueueTabOp(async () => {
        try {
          if (await engine.isDocumentEmpty(id)) {
            await deleteDocumentNow(id);
            return;
          }

          const docs = await resolveOpenDocuments();
          const index = docs.findIndex((doc) => doc.id === id);
          if (index < 0) return;

          const sibling = pickSiblingId(docs, id, index);
          const isActive = id === engine.documentStore.getDocument().id;

          if (sibling === null) {
            await engine.flushAutosave();
            await engine.createDocument();
            const newId = engine.documentStore.getDocument().id;
            setOpenIds([newId]);
            writeLastDocumentId(newId);
            trackEvent("diagram_created", { source: "tab" });
            await notifyDocumentActivatedSafe();
            return;
          }

          if (isActive) {
            await engine.flushAutosave();
            await engine.loadDocument(sibling);
            writeLastDocumentId(sibling);
            await notifyDocumentActivatedSafe();
          }

          closeDocument(id);
        } catch (error: unknown) {
          showToast(messageFromUnknown(error, "Could not close the diagram"));
        }
      });
    },
    [
      closeDocument,
      deleteDocumentNow,
      engine,
      enqueueTabOp,
      resolveOpenDocuments,
      setOpenIds,
      showToast,
    ],
  );

  const onRenameKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>, id: DocumentId) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void commitRename(id, editValue);
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelRename();
      }
    },
    [cancelRename, commitRename, editValue],
  );

  const onTabContextMenu = useCallback(
    (event: ReactMouseEvent, id: DocumentId) => {
      event.preventDefault();
      event.stopPropagation();
      const listed = library.find((doc) => doc.id === id);
      const activeSessionId =
        id === active.id ? engine.documentStore.getDocument().meta?.sessionId : undefined;
      const sessionId = activeSessionId ?? listed?.sessionId;
      const pluginItems = engine.pluginHost.contextMenuRegistry.resolve("documentTab", {
        engine,
        showToast,
        target: {
          documentId: id,
          ...(sessionId !== undefined ? { sessionId } : {}),
        },
      });
      setMenu({
        documentId: id,
        clientX: event.clientX,
        clientY: event.clientY,
        pluginItems,
      });
    },
    [active.id, engine, library, showToast],
  );

  const runPluginMenuItem = useCallback(
    async (id: DocumentId, item: ResolvedContextMenuItem) => {
      await switchTo(id);
      await item.run();
    },
    [switchTo],
  );

  const metaTarget = metaTargetId !== null
    ? library.find((doc) => doc.id === metaTargetId) ??
      documents.find((doc) => doc.id === metaTargetId) ??
      null
    : null;

  return (
    <>
      <div className="document-tabs-row">
        <div
          className="document-tabs"
          role="tablist"
          aria-label="Documents"
          aria-busy={tabBusy || undefined}
        >
          {documents.map((doc) => {
            const isActive = doc.id === active.id;
            const isEditing = editingId === doc.id;

            return (
              <div
                key={doc.id}
                role="tab"
                aria-selected={isActive}
                className={`document-tab${isActive ? " document-tab--active" : ""}`}
                onClick={() => {
                  if (!isEditing) {
                    void switchTo(doc.id);
                  }
                }}
                onDoubleClick={(event) => {
                  event.preventDefault();
                  startRename(doc.id, doc.name);
                }}
                onContextMenu={(event) => onTabContextMenu(event, doc.id)}
              >
                {isEditing ? (
                  <input
                    ref={setRenameInputRef}
                    className="document-tab__rename"
                    value={editValue}
                    aria-label="Rename document"
                    onChange={(event) => setEditValue(event.target.value)}
                    onBlur={() => void commitRename(doc.id, editValue)}
                    onKeyDown={(event) => onRenameKeyDown(event, doc.id)}
                    onClick={(event) => event.stopPropagation()}
                  />
                ) : (
                  <span className="document-tab__label">{doc.name}</span>
                )}
                <button
                  type="button"
                  className="document-tab__close"
                  aria-label={`Close ${doc.name}`}
                  data-tooltip="Close"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void handleClose(doc.id);
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="document-tabs__add"
            aria-label="New document"
            onClick={() => void handleCreate()}
          >
            +
          </button>
        </div>
        <div className="document-tabs__trailing">
          <UiSlotHost
            slot="documentTabs.trailing"
            showToast={showToast}
            openDocument={(id) => {
              openDocument(id);
              writeLastDocumentId(id);
            }}
          />
        </div>
      </div>
      {menu !== null ? (
        <TabContextMenu
          x={menu.clientX}
          y={menu.clientY}
          pluginItems={menu.pluginItems.map((item) => ({
            ...item,
            run: () => runPluginMenuItem(menu.documentId, item),
          }))}
          onEditMeta={() => setMetaTargetId(menu.documentId)}
          onDelete={() => void handleDelete(menu.documentId)}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {metaTarget !== null ? (
        <DiagramMetadataDialog
          documentId={metaTarget.id}
          documentName={metaTarget.name}
          initialDescription={metaTarget.description ?? ""}
          initialTags={metaTarget.tags ?? []}
          onCancel={() => setMetaTargetId(null)}
          onSave={async ({ description, tags }) => {
            await engine.updateDocumentMeta(metaTarget.id, { description, tags });
            setMetaTargetId(null);
          }}
        />
      ) : null}
    </>
  );
}
