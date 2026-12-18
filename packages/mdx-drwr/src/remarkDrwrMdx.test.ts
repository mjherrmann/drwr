import { describe, expect, it } from "vitest";
import type { Code, Root } from "mdast";

import { remarkDrwrMdx } from "./remarkDrwrMdx";

describe("remarkDrwrMdx", () => {
  it("rewrites drwr fences to mdxJsxFlowElement named DrwrDiagram", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "drwr",
          value: '{"id":"x"}',
        },
      ],
    };

    remarkDrwrMdx()(tree);

    const child = tree.children[0] as unknown as {
      type: string;
      name: string;
      attributes: Array<{ name: string; value: string }>;
    };
    expect(child.type).toBe("mdxJsxFlowElement");
    expect(child.name).toBe("DrwrDiagram");
    expect(child.attributes[0]?.name).toBe("source");
    expect(child.attributes[0]?.value).toBe('{"id":"x"}');
  });

  it("leaves non-drwr fences untouched", () => {
    const code: Code = { type: "code", lang: "ts", value: "const x = 1" };
    const tree: Root = { type: "root", children: [code] };

    remarkDrwrMdx()(tree);

    expect(tree.children[0]).toBe(code);
  });
});
