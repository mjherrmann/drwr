// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { codeBlockLanguageExtension } from "./codeBlockLanguageExtension";

describe("codeBlockLanguageExtension", () => {
  it("returns an empty extension for plain text and unknown languages", () => {
    expect(codeBlockLanguageExtension(undefined)).toEqual([]);
    expect(codeBlockLanguageExtension("text")).toEqual([]);
    expect(codeBlockLanguageExtension("cobol")).toEqual([]);
  });

  it("returns a language extension for each supported language tag", () => {
    const languages = [
      "javascript",
      "typescript",
      "python",
      "json",
      "html",
      "css",
      "sql",
      "bash",
    ] as const;

    for (const language of languages) {
      const extension = codeBlockLanguageExtension(language);
      expect(extension).not.toEqual([]);
    }
  });
});
