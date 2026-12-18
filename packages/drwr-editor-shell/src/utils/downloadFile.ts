/** Replace characters that are invalid in download filenames. */
export function sanitizeExportFilenameSegment(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "-");
}

/** Build a download filename from the document name and extension (e.g. `drwr.json`, `svg`). */
export function buildExportFilename(documentName: string, extension: string): string {
  return `${sanitizeExportFilenameSegment(documentName)}.${extension}`;
}

/** Trigger a browser download for a Blob or string payload. */
export function downloadFile(
  data: Blob | string,
  filename: string,
  mimeType = "application/octet-stream",
): void {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
