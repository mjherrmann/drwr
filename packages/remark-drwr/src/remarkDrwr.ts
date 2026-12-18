/**
 * remark plugin — replace ```drwr / ```drwr.json code fences with SVG HTML.
 */

import {
  ensureDom,
  isDrwrFenceLang,
  tryRenderDrwrToSvg,
  wrapDrwrErrorHtml,
  wrapDrwrSvgHtml,
  type RenderDrwrOptions,
} from "@drwr/embed";
import type { Code, Html, Root } from "mdast";
import { visit } from "unist-util-visit";

export interface RemarkDrwrOptions extends RenderDrwrOptions {
  /** CSS class for successful diagram figures (default `drwr-diagram`). */
  readonly className?: string;
  /** CSS class for error placeholders (default `drwr-error`). */
  readonly errorClassName?: string;
}

function toHtmlNode(value: string): Html {
  return { type: "html", value };
}

/**
 * remark plugin factory. Sync — call after `ensureDom` (invoked automatically).
 */
export function remarkDrwr(options: RemarkDrwrOptions = {}): (tree: Root) => void {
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
    visit(tree, "code", (node: Code, index, parent) => {
      if (parent === null || parent === undefined || index === null || index === undefined) {
        return;
      }
      if (!isDrwrFenceLang(node.lang)) {
        return;
      }

      const result = tryRenderDrwrToSvg(node.value, renderOptions);
      const html = result.ok
        ? wrapDrwrSvgHtml(result.svg, className)
        : wrapDrwrErrorHtml(result.error, errorClassName);

      parent.children[index] = toHtmlNode(html);
    });
  };
}

export default remarkDrwr;
