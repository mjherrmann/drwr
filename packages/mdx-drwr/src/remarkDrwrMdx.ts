/**
 * remark plugin — rewrite ```drwr fences to <DrwrDiagram source="..." /> JSX.
 * Host pipeline must include `remark-mdx`.
 */

import { isDrwrFenceLang, type RenderDrwrOptions } from "@drwr/embed";
import type { Code, Root } from "mdast";
import { visit } from "unist-util-visit";

/** Minimal mdast MDX JSX attribute / element shapes (avoids hard dep on mdast-util-mdx-jsx). */
interface MdxJsxAttribute {
  readonly type: "mdxJsxAttribute";
  readonly name: string;
  readonly value: string | null;
}

interface MdxJsxFlowElement {
  readonly type: "mdxJsxFlowElement";
  readonly name: string;
  readonly attributes: MdxJsxAttribute[];
  readonly children: [];
  readonly data?: { readonly _mdxExplicitJsx?: boolean };
}

export interface RemarkDrwrMdxOptions extends RenderDrwrOptions {
  /** JSX component name (default `DrwrDiagram`). */
  readonly componentName?: string;
}

function toJsxElement(name: string, source: string, options: RemarkDrwrMdxOptions): MdxJsxFlowElement {
  const attributes: MdxJsxAttribute[] = [
    { type: "mdxJsxAttribute", name: "source", value: source },
  ];
  if (options.backgroundColor !== undefined && options.backgroundColor !== null) {
    attributes.push({
      type: "mdxJsxAttribute",
      name: "backgroundColor",
      value: options.backgroundColor,
    });
  }
  if (options.paddingPx !== undefined) {
    attributes.push({
      type: "mdxJsxAttribute",
      name: "paddingPx",
      value: String(options.paddingPx),
    });
  }

  return {
    type: "mdxJsxFlowElement",
    name,
    attributes,
    children: [],
    data: { _mdxExplicitJsx: true },
  };
}

/**
 * remark plugin that turns `drwr` / `drwr.json` code fences into
 * `<DrwrDiagram source={…} />` MDX JSX flow elements.
 */
export function remarkDrwrMdx(
  options: RemarkDrwrMdxOptions = {},
): (tree: Root) => void {
  const componentName = options.componentName ?? "DrwrDiagram";

  return (tree: Root): void => {
    visit(tree, "code", (node: Code, index, parent) => {
      if (parent === null || parent === undefined || index === null || index === undefined) {
        return;
      }
      if (!isDrwrFenceLang(node.lang)) {
        return;
      }

      parent.children[index] = toJsxElement(
        componentName,
        node.value,
        options,
      ) as unknown as Code;
    });
  };
}

export default remarkDrwrMdx;
