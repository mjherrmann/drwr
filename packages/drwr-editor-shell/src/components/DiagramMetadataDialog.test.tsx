// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { asDocumentId } from "@drwr/core";

import { DiagramMetadataDialog } from "./DiagramMetadataDialog";

afterEach(() => {
  cleanup();
});

describe("DiagramMetadataDialog", () => {
  it("saves trimmed tags and description", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();

    render(
      <DiagramMetadataDialog
        documentId={asDocumentId("doc-1")}
        documentName="Demo"
        initialDescription="Old"
        initialTags={["a"]}
        onSave={onSave}
        onCancel={onCancel}
      />,
    );

    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "New notes" },
    });
    fireEvent.change(screen.getByLabelText("Tags (comma-separated)"), {
      target: { value: " core , search , " },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(onSave).toHaveBeenCalledWith({
      description: "New notes",
      tags: ["core", "search"],
    });
  });

  it("allows clearing description and tags", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <DiagramMetadataDialog
        documentId={asDocumentId("doc-1")}
        documentName="Demo"
        initialDescription="Old"
        initialTags={["a"]}
        onSave={onSave}
        onCancel={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Tags (comma-separated)"), {
      target: { value: "" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(onSave).toHaveBeenCalledWith({ description: "", tags: [] });
  });
});
