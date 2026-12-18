import { afterEach, describe, expect, it, vi } from "vitest";

import {
  deriveWorkerSiblingUrl,
  fetchAndImportPlugin,
  isEphemeralPresignedPluginUrl,
  isWellFormedPluginUrl,
  isWellFormedSriHash,
  normalizePluginUrl,
  verifySha256Integrity,
} from "./pluginArtifactLoader";

describe("pluginArtifactLoader", () => {
  it("accepts https and localhost http only", () => {
    expect(isWellFormedPluginUrl("https://cdn.example/p.js")).toBe(true);
    expect(isWellFormedPluginUrl("http://localhost:5173/p.js")).toBe(true);
    expect(isWellFormedPluginUrl("http://127.0.0.1/p.js")).toBe(true);
    expect(isWellFormedPluginUrl("http://evil.example/p.js")).toBe(false);
    expect(isWellFormedPluginUrl("ftp://cdn.example/p.js")).toBe(false);
    expect(isWellFormedPluginUrl("not-a-url")).toBe(false);
  });

  it("validates SRI sha256 format", () => {
    expect(isWellFormedSriHash("sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")).toBe(
      true,
    );
    expect(isWellFormedSriHash("sha384-abc")).toBe(false);
    expect(isWellFormedSriHash("")).toBe(false);
  });

  it("normalizes and derives worker sibling URLs", () => {
    expect(normalizePluginUrl("https://cdn.example/p.js")).toBe(
      "https://cdn.example/p.js",
    );
    expect(deriveWorkerSiblingUrl("https://cdn.example/p.js")).toBe(
      "https://cdn.example/p.worker.js",
    );
    expect(deriveWorkerSiblingUrl("https://cdn.example/p.js?x=1")).toBe(
      "https://cdn.example/p.worker.js?x=1",
    );
  });

  it("detects ephemeral AWS SigV4 capability URLs", () => {
    expect(
      isEphemeralPresignedPluginUrl(
        "https://bucket.s3.amazonaws.com/features/collaboration.js?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc",
      ),
    ).toBe(true);
    expect(isEphemeralPresignedPluginUrl("https://cdn.example/p.js")).toBe(false);
  });

  it("verifySha256Integrity matches digest", async () => {
    const bytes = new TextEncoder().encode("hello").buffer;
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(await verifySha256Integrity(bytes, `sha256-${b64}`)).toBe(true);
    expect(await verifySha256Integrity(bytes, "sha256-AAAA")).toBe(false);
  });

  it("fetchAndImportPlugin verifies SRI before import", async () => {
    const body = "export function initialize() {}";
    const bytes = new TextEncoder().encode(body);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
    const sri = `sha256-${b64}`;

    const fetchFn = vi.fn(async () => new Response(body, { status: 200 }));
    const importModule = vi.fn(async () => ({
      initialize: vi.fn(),
    }));

    await fetchAndImportPlugin("https://cdn.example/p.js", sri, {
      fetch: fetchFn as unknown as typeof fetch,
      importModule,
    });
    expect(importModule).toHaveBeenCalledTimes(1);

    await expect(
      fetchAndImportPlugin("https://cdn.example/p.js", "sha256-AAAA", {
        fetch: fetchFn as unknown as typeof fetch,
        importModule,
      }),
    ).rejects.toThrow(/integrity/i);
    expect(importModule).toHaveBeenCalledTimes(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
});
