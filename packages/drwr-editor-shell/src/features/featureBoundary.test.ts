/**
 * Public editor-shell boundary: no feature bodies, `@drwr/collab`, or unlock secrets.
 */

import { describe, expect, it } from "vitest";

import pluginLoaderSource from "./pluginLoader.ts?raw";
import pluginRuntimeSource from "./pluginRuntime.ts?raw";
import pluginArtifactLoaderSource from "./pluginArtifactLoader.ts?raw";
import pluginHookRegistrySource from "./pluginHookRegistry.ts?raw";
import collabAuthBridgeSource from "./collabAuthBridge.ts?raw";
import collabRuntimeBridgeSource from "./collabRuntimeBridge.ts?raw";
import uiSlotHostSource from "../components/uiSlots/UiSlotHost.tsx?raw";
import editorLayoutSource from "../EditorLayout.tsx?raw";
import bootstrapSource from "../bootstrap/useDiagramEngineBootstrap.ts?raw";
import diagramAssetsSource from "./diagramAssets.ts?raw";
import diagramImageAssetsPolicySource from "./diagramImageAssetsPolicy.ts?raw";

const ARTIFACT_BASES = ["collaboration"] as const;

const SHELL_SOURCES: ReadonlyArray<{ label: string; source: string }> = [
  { label: "pluginLoader.ts", source: pluginLoaderSource },
  { label: "pluginRuntime.ts", source: pluginRuntimeSource },
  { label: "pluginArtifactLoader.ts", source: pluginArtifactLoaderSource },
  { label: "pluginHookRegistry.ts", source: pluginHookRegistrySource },
  { label: "collabAuthBridge.ts", source: collabAuthBridgeSource },
  { label: "collabRuntimeBridge.ts", source: collabRuntimeBridgeSource },
  { label: "UiSlotHost.tsx", source: uiSlotHostSource },
  { label: "EditorLayout.tsx", source: editorLayoutSource },
  { label: "useDiagramEngineBootstrap.ts", source: bootstrapSource },
  { label: "diagramAssets.ts", source: diagramAssetsSource },
  { label: "diagramImageAssetsPolicy.ts", source: diagramImageAssetsPolicySource },
];

function hasStaticStubImport(source: string, stubBase: string): boolean {
  const fromPattern = new RegExp(
    String.raw`from\s+["']\.\/${stubBase}(?:\.ts)?["']`,
  );
  const sideEffectPattern = new RegExp(
    String.raw`(^|[^\w])import\s+["']\.\/${stubBase}(?:\.ts)?["']`,
    "m",
  );
  return fromPattern.test(source) || sideEffectPattern.test(source);
}

const PRIVATE_PRODUCT_IMPORT_RE =
  /@drwr\/(auth|collab|app|diagram-skills)(?:\/|["'])/;

function hasAnyPrivateProductPackageImport(source: string): boolean {
  if (PRIVATE_PRODUCT_IMPORT_RE.test(source)) return true;
  return ["@drwr/auth", "@drwr/collab", "@drwr/app", "@drwr/diagram-skills"].some(
    (pkg) =>
      new RegExp(String.raw`from\s+["']${pkg}["']`).test(source) ||
      new RegExp(String.raw`import\s*\(\s*["']${pkg}["']\s*\)`).test(source) ||
      new RegExp(String.raw`import\s+["']${pkg}["']`).test(source),
  );
}

function hasStaticCollaborationImplImport(source: string): boolean {
  const patterns = [
    /from\s+["'][^"']*features\/collaboration(?:\/[^"']*)?["']/,
    /from\s+["']\.\/collaboration\/(?:SharePanel|NamePrompt|PresenceOverlay|mount|messages|signalingUrl)(?:\.[^"']+)?["']/,
    /from\s+["']\.\.\/features\/collaboration(?:\/[^"']*)?["']/,
    /(^|[^\w.$])import\s+["'][^"']*features\/collaboration(?:\/[^"']*)?["']/m,
    /import\(\s*["']\.\/collaboration/,
  ];
  return patterns.some((pattern) => pattern.test(source));
}

function hasHardcodedUnlockSecret(source: string): boolean {
  return (
    /drwr-collab-unlock-v1/.test(source) ||
    /drwr-remote-unlock-v1/.test(source) ||
    /validateToken\s*:/.test(source) ||
    /loadModule\s*:/.test(source) ||
    /https:\/\/cdn\.example\/plugins\//.test(source)
  );
}

describe("editor-shell feature boundary", () => {
  it.each(SHELL_SOURCES)(
    "$label does not import feature bodies or private product packages",
    ({ source }) => {
      for (const stub of ARTIFACT_BASES) {
        expect(hasStaticStubImport(source, stub)).toBe(false);
      }
      expect(hasAnyPrivateProductPackageImport(source)).toBe(false);
      expect(hasStaticCollaborationImplImport(source)).toBe(false);
      expect(hasHardcodedUnlockSecret(source)).toBe(false);
    },
  );

  it("plugin artifact loader is URL/SRI based without hardcoded unlock secrets", () => {
    expect(pluginArtifactLoaderSource).toMatch(/sha256-/);
    expect(pluginArtifactLoaderSource).not.toMatch(/@drwr\/collab/);
    expect(pluginArtifactLoaderSource).not.toMatch(/drwr-collab-unlock/);
    expect(pluginArtifactLoaderSource).not.toMatch(/\/features\/\$\{name\}-\$\{hash\}\.js/);
  });
});