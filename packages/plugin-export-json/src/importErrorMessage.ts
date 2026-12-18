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