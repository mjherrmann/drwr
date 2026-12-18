/**
 * HTML wrappers for successful SVG embeds and render errors.
 */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Wrap SVG XML in a figure for markdown/HTML injection. */
export function wrapDrwrSvgHtml(svg: string, className = "drwr-diagram"): string {
  return `<figure class="${escapeHtml(className)}">${svg}</figure>`;
}

/** Visible error placeholder when render fails. */
export function wrapDrwrErrorHtml(message: string, className = "drwr-error"): string {
  return `<pre class="${escapeHtml(className)}">${escapeHtml(message)}</pre>`;
}
