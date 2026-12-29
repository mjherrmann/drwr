import { DOC_ENGINE_WASM_BASE64 } from "./docEngineWasmBytes.generated";

let cached: Uint8Array | null = null;

/** WASM bytes embedded at `@drwr/core` build time (from `@drwr/doc-engine`). */
export function getEmbeddedDocEngineWasmBytes(): Uint8Array {
  if (cached !== null) return cached;
  cached = decodeBase64(DOC_ENGINE_WASM_BASE64);
  return cached;
}

function decodeBase64(base64: string): Uint8Array {
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const buf = Buffer.from(base64, "base64");
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}