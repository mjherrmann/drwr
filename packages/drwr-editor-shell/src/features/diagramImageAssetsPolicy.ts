/**
 * Product-injected policy for diagram image assets (upload context, thin vs data URL, remote delete).
 * Editor-shell does not implement remote/collab rules — only calls this policy.
 */

import type {
  IDiagramEngine,
  PersistenceAssetDownloadContext,
  PersistenceAssetUploadContext,
  DocumentId,
} from "@drwr/core";

import type { RemoteDiagramDeleteResult } from "./pluginHookRegistry";

export interface DiagramImageAssetsPolicy {
  resolveUploadContext(
    engine: IDiagramEngine,
  ): PersistenceAssetUploadContext | null;
  resolveDownloadContext(
    engine: IDiagramEngine,
  ): PersistenceAssetDownloadContext | null;
  requiresThinAssets(engine: IDiagramEngine): boolean;
  thinAssetRequiredError(engine: IDiagramEngine): Error;
  /** Called before removing a diagram from the local library (product may hit remote CRUD). */
  beforeLocalDiagramDelete(
    diagramId: DocumentId,
  ): Promise<RemoteDiagramDeleteResult>;
  allowsLocalDiagramDelete(result: RemoteDiagramDeleteResult): boolean;
}

const LOCAL_ONLY_POLICY: DiagramImageAssetsPolicy = Object.freeze({
  resolveUploadContext: () => null,
  resolveDownloadContext: () => null,
  requiresThinAssets: () => false,
  thinAssetRequiredError: () =>
    new Error("Thin image assets are not available in this host."),
  beforeLocalDiagramDelete: async () => ({ proceed: true }),
  allowsLocalDiagramDelete: (result: RemoteDiagramDeleteResult) => result.proceed,
});

let activePolicy: DiagramImageAssetsPolicy = LOCAL_ONLY_POLICY;

export function setDiagramImageAssetsPolicy(policy: DiagramImageAssetsPolicy): void {
  activePolicy = policy;
}

export function getDiagramImageAssetsPolicy(): DiagramImageAssetsPolicy {
  return activePolicy;
}

export function resetDiagramImageAssetsPolicyForTests(): void {
  activePolicy = LOCAL_ONLY_POLICY;
}