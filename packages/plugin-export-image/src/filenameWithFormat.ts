import type { ExportRasterFormat } from "@drwr/core";

export type ExportImageFormat = ExportRasterFormat | "svg";

const FORMAT_EXTENSION: Record<ExportImageFormat, string> = {
  png: "png",
  jpeg: "jpg",
  webp: "webp",
  svg: "svg",
};

const IMAGE_EXTENSION_PATTERN = /\.(png|jpe?g|webp|svg)$/i;

function sanitizeExportFilenameSegment(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "-");
}

function extensionForFormat(format: ExportImageFormat): string {
  return FORMAT_EXTENSION[format];
}

/** Keep the basename when switching format; replace only the trailing extension. */
export function filenameWithFormat(filename: string, format: ExportImageFormat): string {
  const extension = extensionForFormat(format);
  const trimmed = filename.trim();
  const withoutExt = trimmed.replace(IMAGE_EXTENSION_PATTERN, "");
  const base = withoutExt.length > 0 ? withoutExt : "diagram";
  return `${sanitizeExportFilenameSegment(base)}.${extension}`;
}