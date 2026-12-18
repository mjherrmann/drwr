import { UnknownTypeError } from "@drwr/core";

/** User-facing message for a failed JSON import. */
export function importErrorMessage(error: unknown): string {
  if (error instanceof SyntaxError) {
    return "Invalid diagram file";
  }
  if (error instanceof UnknownTypeError) {
    return "Unsupported diagram content";
  }
  if (error instanceof Error && error.message.includes("schema version")) {
    return "Unsupported diagram file version";
  }
  return "Import failed";
}

/** User-facing message for a failed autosave / persistence write. */
export function saveErrorMessage(error: unknown): string {
  if (isQuotaExceededError(error)) {
    return "Storage full — free browser space and try again";
  }
  return "Failed to save diagram";
}

function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return true;
  }
  if (error instanceof Error && error.name === "QuotaExceededError") {
    return true;
  }
  return false;
}
