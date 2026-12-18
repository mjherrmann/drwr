/**
 * PersistencePort backed by any {@link PersistenceRepository} implementation.
 * Shared by persistence plugins (IndexedDB, in-memory, etc.).
 */

import { DEFAULT_AUTOSAVE_DELAY_MS } from "../config";
import type { DiagramEventType } from "../events";
import type { IDiagramEngine } from "../engine/types";
import { createEmptyDocument, isDiagramDocumentEmpty } from "../store";
import type { DiagramDocument, DocumentId, SharedFromMeta } from "../types";
import { asDocumentId } from "../types";
import { CannotDeleteActiveDocumentError } from "./errors";
import type { AssetCacheRepository } from "./AssetCacheRepository";
import type {
  PersistenceAssetDownloadContext,
  PersistenceAssetUploadContext,
  PersistenceImageAssetUploadInput,
  PersistenceImageAssetUploadResult,
  RemoteImageAssetDelegate,
} from "./assetPersistenceTypes";
import type { DocumentMeta, PersistenceRepository } from "./IndexedDBRepository";
import { DocumentSerializer } from "./DocumentSerializer";
import type { SerializedDiagramDocument } from "./DocumentSerializer";
import type { PersistencePort } from "./PersistencePort";

export function mintDocumentId(): DocumentId {
  return asDocumentId(`doc-${Math.random().toString(36).slice(2, 8)}`);
}

export interface RepositoryPersistencePortOptions {
  readonly repository: PersistenceRepository;
  readonly autosaveDelayMs?: number;
  readonly assetCache?: AssetCacheRepository | null;
  /** Default true. Set false for the engine's default in-memory repository. */
  readonly enableAutosave?: boolean;
}

const AUTOSAVE_EVENTS: readonly DiagramEventType[] = [
  "node:added",
  "node:removed",
  "node:moved",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "node:styled",
  "connector:added",
  "connector:removed",
  "connector:styled",
  "connector:zChanged",
  "connector:routingChanged",
  "connector:waypoint:added",
  "connector:waypoint:moved",
  "connector:waypoint:removed",
  "viewport:changed",
  "grid:changed",
  "document:defaultsChanged",
  "document:customColorsChanged",
  "connector:endpoint:changed",
];

function disambiguateDocumentName(baseName: string, existingNames: readonly string[]): string {
  const names = new Set(existingNames);
  if (!names.has(baseName)) return baseName;
  let suffix = 2;
  while (names.has(`${baseName} ${suffix}`)) {
    suffix += 1;
  }
  return `${baseName} ${suffix}`;
}

function normalizeMetaDescription(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeMetaTags(raw: readonly string[] | undefined): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  const tags = raw.map((t) => t.trim()).filter((t) => t.length > 0);
  return tags.length > 0 ? tags : undefined;
}

function mergeDocumentMeta(
  current: DiagramDocument["meta"],
  patch: { description?: string | undefined; tags?: readonly string[] | undefined },
): DiagramDocument["meta"] {
  const result: Record<string, unknown> = {};
  if (current !== undefined) {
    if (current.sharedFrom !== undefined) result.sharedFrom = current.sharedFrom;
    if (current.sessionId !== undefined) result.sessionId = current.sessionId;
    if (current.localSequence !== undefined) result.localSequence = current.localSequence;
  }
  const desc = patch.description !== undefined ? patch.description : current?.description;
  const tags = patch.tags !== undefined ? patch.tags : current?.tags;
  if (desc !== undefined) result.description = desc;
  if (tags !== undefined) result.tags = tags;
  return Object.keys(result).length === 0 ? undefined : (result as DiagramDocument["meta"]);
}

export class RepositoryPersistencePort implements PersistencePort {
  private readonly repository: PersistenceRepository;
  private readonly engine: IDiagramEngine;
  private readonly autosaveDelayMs: number;
  private readonly assetCache: AssetCacheRepository | null;
  private remoteAssets: RemoteImageAssetDelegate | null = null;
  private onAssetResolved: (() => void) | undefined;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveInFlight: Promise<void> | null = null;
  private readonly autosaveUnsubs: (() => void)[] = [];

  constructor(engine: IDiagramEngine, options: RepositoryPersistencePortOptions) {
    this.engine = engine;
    this.repository = options.repository;
    this.assetCache = options.assetCache ?? null;
    this.autosaveDelayMs = options.autosaveDelayMs ?? DEFAULT_AUTOSAVE_DELAY_MS;
    if (options.enableAutosave !== false) {
      this.wireAutosave();
    }
  }

  getRepository(): PersistenceRepository {
    return this.repository;
  }

  isRemoteSyncLive(): boolean {
    return this.remoteAssets !== null;
  }

  bindRemoteImageAssetDelegate(
    delegate: RemoteImageAssetDelegate | null,
    options?: { readonly onAssetResolved?: () => void },
  ): void {
    this.remoteAssets = delegate;
    this.onAssetResolved = options?.onAssetResolved;
  }

  getAssetCache(): AssetCacheRepository | null {
    return this.assetCache;
  }

  async uploadImageAsset(
    input: PersistenceImageAssetUploadInput,
    context: PersistenceAssetUploadContext,
  ): Promise<PersistenceImageAssetUploadResult> {
    if (this.remoteAssets === null) {
      throw new Error("Remote image upload is not available.");
    }
    return this.remoteAssets.uploadImageAsset(input, context);
  }

  async resolveImageAssetToObjectUrl(
    args: {
      readonly assetId: string;
      readonly contentHash: string;
      readonly mime?: string;
    },
    context: PersistenceAssetDownloadContext,
  ): Promise<string> {
    if (args.contentHash.length > 0) {
      const cached = await this.getCachedAssetBlob(args.contentHash);
      if (cached !== null) {
        return URL.createObjectURL(cached);
      }
    }
    if (this.remoteAssets === null) {
      throw new Error("Asset resolve is not available.");
    }
    const url = await this.remoteAssets.resolveToObjectUrl(args, context);
    this.onAssetResolved?.();
    return url;
  }

  async deleteRemoteImageAsset(
    context: Extract<PersistenceAssetUploadContext, { mode: "owner" }>,
    assetId: string,
    options?: { readonly retryOnce?: boolean },
  ): Promise<void> {
    if (this.remoteAssets === null) return;
    await this.remoteAssets.deleteRemoteAsset(context, assetId, options);
  }

  async deleteCachedAsset(contentHash: string): Promise<void> {
    if (this.assetCache === null || contentHash.length === 0) return;
    await this.assetCache.deleteAsset(contentHash);
  }

  async getCachedAssetBlob(contentHash: string): Promise<Blob | null> {
    if (this.assetCache === null || contentHash.length === 0) return null;
    const record = await this.assetCache.getAsset(contentHash);
    return record?.blob ?? null;
  }

  async save(): Promise<void> {
    const doc = this.engine.documentStore.getDocument();
    this.engine.eventBus.emit("document:saveStarted", { documentId: doc.id });
    await this.repository.save(doc);
    this.engine.eventBus.emit("document:saved", { documentId: doc.id });
  }

  async load(id: DocumentId): Promise<void> {
    const doc = await this.repository.load(id);
    this.activateDocument(doc);
  }

  async create(options?: { readonly name?: string }): Promise<void> {
    const list = await this.repository.list();
    const baseName = options?.name ?? "Untitled";
    const name = disambiguateDocumentName(
      baseName,
      list.map((entry) => entry.name),
    );
    const doc = createEmptyDocument({ id: mintDocumentId(), name });
    await this.repository.save(doc);
    this.activateDocument(doc);
    await this.emitDocumentListChanged();
  }

  async delete(id: DocumentId): Promise<void> {
    if (id === this.engine.documentStore.getDocument().id) {
      throw new CannotDeleteActiveDocumentError(id);
    }
    await this.repository.delete(id);
    await this.emitDocumentListChanged();
  }

  async list(): Promise<readonly DocumentMeta[]> {
    return this.repository.list();
  }

  async import(
    data: SerializedDiagramDocument | string,
    _options?: { readonly asNew?: true },
  ): Promise<void> {
    const serializer = new DocumentSerializer(
      this.engine.pluginHost.nodeRegistry,
      this.engine.pluginHost.connectorRegistry,
    );
    const parsed: SerializedDiagramDocument =
      typeof data === "string" ? (JSON.parse(data) as SerializedDiagramDocument) : data;
    const deserialized = serializer.deserialize(parsed);
    const list = await this.repository.list();
    const name = disambiguateDocumentName(
      deserialized.name,
      list.map((entry) => entry.name),
    );
    const doc: DiagramDocument = { ...deserialized, id: mintDocumentId(), name };
    await this.repository.save(doc);
    await this.load(doc.id);
    await this.emitDocumentListChanged();
  }

  async flush(): Promise<void> {
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    if (this.autosaveInFlight !== null) {
      await this.autosaveInFlight;
    }
    this.autosaveInFlight = this.save()
      .catch((error: unknown) => {
        this.handleSaveError(error);
      })
      .finally(() => {
        this.autosaveInFlight = null;
      });
    await this.autosaveInFlight;
  }

  async upsertStoredDocument(doc: DiagramDocument): Promise<void> {
    await this.repository.save(doc);
    await this.emitDocumentListChanged();
  }

  async adoptSharedCopy(
    remote: DiagramDocument,
    options: {
      readonly sessionId: string;
      readonly sharedFrom: SharedFromMeta;
    },
  ): Promise<void> {
    await this.flush();
    const list = await this.repository.list();

    const existing = list.find((entry) => entry.sessionId === options.sessionId);
    if (existing !== undefined) {
      const prior = await this.repository.load(existing.id);
      const doc: DiagramDocument = {
        ...remote,
        id: existing.id,
        name: remote.name || existing.name,
        viewport: prior.viewport,
        meta: {
          ...remote.meta,
          sessionId: options.sessionId,
          sharedFrom: options.sharedFrom,
        },
      };
      await this.repository.save(doc);
      this.activateDocument(doc);
      await this.emitDocumentListChanged();
      return;
    }

    const localId = mintDocumentId();
    const name = disambiguateDocumentName(
      remote.name,
      list.map((entry) => entry.name),
    );
    const doc: DiagramDocument = {
      ...remote,
      id: localId,
      name,
      meta: {
        ...remote.meta,
        sessionId: options.sessionId,
        sharedFrom: options.sharedFrom,
      },
    };
    await this.repository.save(doc);
    this.activateDocument(doc);
    await this.emitDocumentListChanged();
  }

  async isDocumentEmpty(id: DocumentId): Promise<boolean> {
    if (id === this.engine.documentStore.getDocument().id) {
      return isDiagramDocumentEmpty(this.engine.documentStore.getDocument());
    }
    const doc = await this.repository.load(id);
    return isDiagramDocumentEmpty(doc);
  }

  rename(name: string): void {
    this.engine.documentStore.updateDocumentName(name);
    this.scheduleAutosave();
  }

  async updateMeta(
    id: DocumentId,
    patch: { readonly description?: string; readonly tags?: readonly string[] },
  ): Promise<void> {
    const hasDescription = Object.prototype.hasOwnProperty.call(patch, "description");
    const hasTags = Object.prototype.hasOwnProperty.call(patch, "tags");

    if (id === this.engine.documentStore.getDocument().id) {
      const current = this.engine.documentStore.getDocument().meta;
      const next = mergeDocumentMeta(current, {
        description: hasDescription
          ? normalizeMetaDescription(patch.description)
          : current?.description,
        tags: hasTags ? normalizeMetaTags(patch.tags) : current?.tags,
      });
      this.engine.documentStore.updateDocumentMeta(next);
      await this.save();
      await this.emitDocumentListChanged();
      return;
    }

    const doc = await this.repository.load(id);
    const nextMeta = mergeDocumentMeta(doc.meta, {
      description: hasDescription
        ? normalizeMetaDescription(patch.description)
        : doc.meta?.description,
      tags: hasTags ? normalizeMetaTags(patch.tags) : doc.meta?.tags,
    });
    let nextDoc: DiagramDocument;
    if (nextMeta === undefined) {
      const { meta: _m, ...rest } = doc;
      nextDoc = rest as DiagramDocument;
    } else {
      nextDoc = { ...doc, meta: nextMeta };
    }
    await this.repository.save(nextDoc);
    await this.emitDocumentListChanged();
  }

  private wireAutosave(): void {
    for (const event of AUTOSAVE_EVENTS) {
      const unsub = this.engine.eventBus.on(event, () => this.scheduleAutosave());
      this.autosaveUnsubs.push(unsub);
    }
  }

  private scheduleAutosave(): void {
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
    }
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      this.autosaveInFlight = this.save()
        .catch((error: unknown) => {
          this.handleSaveError(error);
        })
        .finally(() => {
          this.autosaveInFlight = null;
        });
    }, this.autosaveDelayMs);
  }

  private handleSaveError(error: unknown): void {
    console.error("autosave failed:", error);
    const doc = this.engine.documentStore.getDocument();
    this.engine.eventBus.emit("document:saveFailed", { documentId: doc.id, error });
  }

  private activateDocument(doc: DiagramDocument): void {
    this.engine.documentStore.replaceDocument(doc);
    this.engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    this.engine.clearHistory();
    this.engine.eventBus.emit("document:loaded", { documentId: doc.id });
    this.engine.eventBus.emit("viewport:changed", {
      panX: doc.viewport.panX,
      panY: doc.viewport.panY,
      zoom: doc.viewport.zoom,
    });
  }

  private async emitDocumentListChanged(): Promise<void> {
    const documents = await this.repository.list();
    this.engine.eventBus.emit("document:listChanged", { documents });
  }
}