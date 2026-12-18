/**
 * Map code-block language tags to CodeMirror 6 language extensions.
 */

import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import type { Extension } from "@codemirror/state";

/** CodeMirror language support for a code-block `language` tag (empty = plain text). */
export function codeBlockLanguageExtension(language: string | undefined): Extension {
  switch (language) {
    case "javascript":
      return javascript();
    case "typescript":
      return javascript({ typescript: true });
    case "python":
      return python();
    case "json":
      return json();
    case "html":
      return html();
    case "css":
      return css();
    case "sql":
      return sql();
    case "bash":
      return StreamLanguage.define(shell);
    case "text":
    case undefined:
    default:
      return [];
  }
}
