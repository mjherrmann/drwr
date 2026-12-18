/**
 * Ensure a DOM is available for offscreen SVG export.
 * No-ops when `globalThis.document` and `XMLSerializer` already exist (browser / jsdom).
 * In bare Node, installs a linkedom document and a minimal XMLSerializer polyfill.
 */

import { parseHTML } from "linkedom";

type GlobalWithDom = typeof globalThis & {
  document?: Document;
  XMLSerializer?: new () => { serializeToString(node: Node): string };
};

/**
 * Minimal XMLSerializer for environments (linkedom) that do not ship one.
 * Uses `outerHTML` which linkedom implements for Element nodes.
 */
class LinkedomXMLSerializer {
  serializeToString(node: Node): string {
    if (node.nodeType === 9 /* DOCUMENT_NODE */) {
      const doc = node as Document;
      return doc.documentElement?.outerHTML ?? "";
    }
    const el = node as Element;
    if (typeof el.outerHTML === "string") {
      return el.outerHTML;
    }
    throw new Error("XMLSerializer.serializeToString: unsupported node type");
  }
}

/**
 * Ensure `document` and `XMLSerializer` exist on `globalThis`.
 * Safe to call repeatedly.
 */
export function ensureDom(): void {
  const g = globalThis as GlobalWithDom;

  if (typeof g.document === "undefined") {
    const { document: linkedDocument } = parseHTML(
      "<!DOCTYPE html><html><body></body></html>",
    );
    g.document = linkedDocument as unknown as Document;
  }

  if (typeof g.XMLSerializer === "undefined") {
    g.XMLSerializer = LinkedomXMLSerializer;
  }
}
