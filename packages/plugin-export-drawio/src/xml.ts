/** Escape text for use inside XML attribute values. */
export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Escape plain label text for draw.io HTML labels (`html=1`). */
export function escapeXmlLabel(value: string): string {
  return escapeXmlAttr(value).replace(/\r\n|\r|\n/g, "&#xa;");
}

/** Join style key=value pairs into a draw.io style string (trailing `;`). */
export function joinStyle(parts: readonly string[]): string {
  const filtered = parts.filter((part) => part.length > 0);
  if (filtered.length === 0) return "";
  const body = filtered.map((part) => (part.endsWith(";") ? part.slice(0, -1) : part)).join(";");
  return `${body};`;
}
