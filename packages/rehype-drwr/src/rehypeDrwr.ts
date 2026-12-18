/**
 * rehype plugin — replace pre > code.language-drwr with inlined SVG figure.
 */

import {
  ensureDom,
  isDrwrFenceLang,
  tryRenderDrwrToSvg,
  wrapDrwrErrorHtml,
  wrapDrwrSvgHtml,
  type RenderDrwrOptions,
} from "@drwr/embed";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { fromHtml } from "hast-util-from-html";
import { visit } from "unist-util-visit";

export interface RehypeDrwrOptions extends RenderDrwrOptions {
  readonly className?: string;
  readonly errorClassName?: string;
}

function languageFromCode(code: Element): string | undefined {
  const raw: unknown = code.properties?.className;
  const entries: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === "string") {
        entries.push(entry);
      }
    }
  } else if (typeof raw === "string") {
    entries.push(...raw.split(/\s+/));
  }
  for (const entry of entries) {
    if (entry.startsWith("language-")) {
      return entry.slice("language-".length);
    }
  }
  return undefined;
}

function textContent(node: Element): string {
  const parts: string[] = [];
  for (const child of node.children) {
    if (child.type === "text") {
      parts.push((child as Text).value);
    } else if (child.type === "element") {
      parts.push(textContent(child));
    }
  }
  return parts.join("");
}

function htmlToElement(html: string): ElementContent {
  const tree = fromHtml(html, { fragment: true });
  const first = tree.children[0];
  if (first === undefined) {
    return {
      type: "element",
      tagName: "div",
      properties: {},
      children: [],
    };
  }
  return first as ElementContent;
}

/**
 * rehype plugin factory. Sync — installs DOM via embed when needed.
 */
export function rehypeDrwr(options: RehypeDrwrOptions = {}): (tree: Root) => void {
  const className = options.className ?? "drwr-diagram";
  const errorClassName = options.errorClassName ?? "drwr-error";
  const renderOptions: RenderDrwrOptions = {
    ...(options.backgroundColor !== undefined
      ? { backgroundColor: options.backgroundColor }
      : {}),
    ...(options.paddingPx !== undefined ? { paddingPx: options.paddingPx } : {}),
  };

  return (tree: Root): void => {
    ensureDom();
    visit(tree, "element", (node: Element, index, parent) => {
      if (parent === null || parent === undefined || index === null || index === undefined) {
        return;
      }
      if (node.tagName !== "pre") {
        return;
      }
      const code = node.children.find(
        (child): child is Element => child.type === "element" && child.tagName === "code",
      );
      if (code === undefined) {
        return;
      }
      const lang = languageFromCode(code);
      if (!isDrwrFenceLang(lang)) {
        return;
      }

      const source = textContent(code);
      const result = tryRenderDrwrToSvg(source, renderOptions);
      const html = result.ok
        ? wrapDrwrSvgHtml(result.svg, className)
        : wrapDrwrErrorHtml(result.error, errorClassName);

      const replacement = htmlToElement(html);
      (parent.children as RootContent[])[index] = replacement as RootContent;
    });
  };
}

export default rehypeDrwr;
