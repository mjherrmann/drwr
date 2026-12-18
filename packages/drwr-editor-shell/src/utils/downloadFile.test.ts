// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";

import {
  buildExportFilename,
  downloadFile,
  sanitizeExportFilenameSegment,
} from "./downloadFile";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sanitizeExportFilenameSegment", () => {
  it("replaces invalid filename characters with hyphens", () => {
    expect(sanitizeExportFilenameSegment('My/Diagram: "v1"')).toBe("My-Diagram- -v1-");
    expect(sanitizeExportFilenameSegment("a*b?c<d>e|f")).toBe("a-b-c-d-e-f");
  });
});

describe("buildExportFilename", () => {
  it("builds JSON export filenames with drwr suffix", () => {
    expect(buildExportFilename("Flow chart", "drwr.json")).toBe("Flow chart.drwr.json");
    expect(buildExportFilename("bad/name", "svg")).toBe("bad-name.svg");
    expect(buildExportFilename("snapshot", "png")).toBe("snapshot.png");
  });
});

describe("downloadFile", () => {
  it("creates an object URL and clicks a temporary anchor", () => {
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });
    const click = vi.fn();
    const anchor = { href: "", download: "", style: { display: "" }, click } as unknown as HTMLAnchorElement;
    const createElement = vi.spyOn(document, "createElement").mockReturnValue(anchor);
    const appendChild = vi.spyOn(document.body, "appendChild").mockImplementation(() => anchor);
    const removeChild = vi.spyOn(document.body, "removeChild").mockImplementation(() => anchor);

    downloadFile('{"version":1}', "test.drwr.json", "application/json");

    expect(createObjectURL).toHaveBeenCalled();
    expect(anchor.download).toBe("test.drwr.json");
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    expect(createElement).toHaveBeenCalledWith("a");
    expect(appendChild).toHaveBeenCalledWith(anchor);
    expect(removeChild).toHaveBeenCalledWith(anchor);
  });
});
