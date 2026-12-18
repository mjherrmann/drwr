/**
 * Deserialize a drwr document and export it as SVG XML.
 */

import {
  exportDiagramSvg,
  type DiagramEngine,
  type SerializedDiagramDocument,
} from "@drwr/core";

import { createEmbedEngine } from "./createEmbedEngine";
import { ensureDom } from "./ensureDom";

export interface RenderDrwrOptions {
  readonly backgroundColor?: string | null;
  readonly paddingPx?: number;
}

export type TryRenderDrwrResult =
  | { readonly ok: true; readonly svg: string }
  | { readonly ok: false; readonly error: string };

let sharedEngine: DiagramEngine | null = null;

function getSharedEngine(): DiagramEngine {
  if (sharedEngine === null) {
    sharedEngine = createEmbedEngine();
  }
  return sharedEngine;
}

function parseSource(
  source: string | SerializedDiagramDocument,
): SerializedDiagramDocument {
  if (typeof source !== "string") {
    return source;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source) as unknown;
  } catch (cause: unknown) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Invalid drwr JSON: ${message}`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid drwr JSON: expected a document object");
  }
  return parsed as SerializedDiagramDocument;
}

/**
 * Render a serialized drwr document to SVG XML.
 * Requires a DOM (`ensureDom` is called automatically).
 * @throws on invalid JSON, unknown types, or export failure
 */
export function renderDrwrToSvg(
  source: string | SerializedDiagramDocument,
  options?: RenderDrwrOptions,
): string {
  ensureDom();
  const engine = getSharedEngine();
  const serialized = parseSource(source);
  const doc = engine.getDocumentSerializer().deserialize(serialized);
  engine.documentStore.replaceDocument(doc);

  const exportOptions = {
    scope: "full" as const,
    ...(options?.paddingPx !== undefined ? { paddingPx: options.paddingPx } : {}),
    ...(options?.backgroundColor !== undefined
      ? { backgroundColor: options.backgroundColor }
      : {}),
  };
  return exportDiagramSvg(engine, exportOptions);
}

/**
 * Like {@link renderDrwrToSvg} but returns a result object instead of throwing.
 */
export function tryRenderDrwrToSvg(
  source: string | SerializedDiagramDocument,
  options?: RenderDrwrOptions,
): TryRenderDrwrResult {
  try {
    return { ok: true, svg: renderDrwrToSvg(source, options) };
  } catch (cause: unknown) {
    const error = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, error };
  }
}

/** Fence language ids recognized by remark / rehype / MDX adapters. */
export function isDrwrFenceLang(lang: string | null | undefined): boolean {
  if (lang === null || lang === undefined) {
    return false;
  }
  const normalized = lang.trim().toLowerCase();
  return normalized === "drwr" || normalized === "drwr.json";
}
