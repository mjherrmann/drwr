// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DIAGRAM_CLIPBOARD_MIME,
  DIAGRAM_CLIPBOARD_TEXT_FALLBACK,
  DiagramEngine,
  DeleteSelectionCommand,
  asNodeId,
  createNodeRecord,
  type SelectionClipboardPayload,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { matchShortcutAction } from "./matchKeyboardEvent";
import { useDiagramClipboardShortcuts } from "./useDiagramClipboardShortcuts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
}

function Harness({
  engine,
  writeClipboard,
}: {
  readonly engine: DiagramEngine;
  readonly writeClipboard?: (payload: SelectionClipboardPayload) => Promise<boolean>;
}) {
  useDiagramClipboardShortcuts(
    engine,
    writeClipboard === undefined ? {} : { writeClipboard },
  );
  return <input data-testid="text-field" type="text" />;
}

function engineWithNode(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    }),
  );
  return engine;
}

describe("useDiagramClipboardShortcuts", () => {
  beforeEach(() => setPlatform("Win32"));

  it("copy writes MIME payload and leaves the document unchanged", async () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const writes: SelectionClipboardPayload[] = [];
    const writeClipboard = vi.fn(async (payload: SelectionClipboardPayload) => {
      writes.push(payload);
      return true;
    });
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} writeClipboard={writeClipboard} />);

    fireEvent.keyDown(window, { key: "c", ctrlKey: true });

    await vi.waitFor(() => {
      expect(writeClipboard).toHaveBeenCalledTimes(1);
    });
    expect(writes[0]!.nodes).toHaveLength(1);
    expect(writes[0]!.nodes[0]!.node.id).toBe(asNodeId("n1"));
    expect(execute).not.toHaveBeenCalled();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
  });

  it("empty selection does not write or preventDefault", () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    const writeClipboard = vi.fn(async () => true);
    render(<Harness engine={engine} writeClipboard={writeClipboard} />);

    const event = new KeyboardEvent("keydown", {
      key: "c",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    const prevented = !window.dispatchEvent(event);

    expect(writeClipboard).not.toHaveBeenCalled();
    expect(prevented).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("cut writes then deletes; undo restores nodes", async () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const writeClipboard = vi.fn(async () => true);
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} writeClipboard={writeClipboard} />);

    fireEvent.keyDown(window, { key: "x", ctrlKey: true });

    await vi.waitFor(() => {
      expect(writeClipboard).toHaveBeenCalledTimes(1);
      expect(execute).toHaveBeenCalledTimes(1);
    });
    expect(execute.mock.calls[0]![0]).toBeInstanceOf(DeleteSelectionCommand);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });

    engine.undo();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
  });

  it("does not delete when clipboard write fails on cut", async () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const writeClipboard = vi.fn(async () => false);
    const execute = vi.spyOn(engine, "execute");
    render(<Harness engine={engine} writeClipboard={writeClipboard} />);

    fireEvent.keyDown(window, { key: "x", ctrlKey: true });

    await vi.waitFor(() => {
      expect(writeClipboard).toHaveBeenCalledTimes(1);
    });
    expect(execute).not.toHaveBeenCalled();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
  });

  it("does not hijack copy when focus is in a text input", async () => {
    const engine = engineWithNode();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const writeClipboard = vi.fn(async () => true);
    const { getByTestId } = render(
      <Harness engine={engine} writeClipboard={writeClipboard} />,
    );

    const input = getByTestId("text-field");
    input.focus();
    fireEvent.keyDown(input, { key: "c", ctrlKey: true });

    await Promise.resolve();
    expect(writeClipboard).not.toHaveBeenCalled();
  });

  it("chord matching for copy/cut; undo/redo/delete remain independent", () => {
    setPlatform("Win32");
    expect(
      matchShortcutAction(
        new KeyboardEvent("keydown", { key: "c", ctrlKey: true }),
      ),
    ).toBe("copy");
    expect(
      matchShortcutAction(
        new KeyboardEvent("keydown", { key: "x", ctrlKey: true }),
      ),
    ).toBe("cut");
    expect(
      matchShortcutAction(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true }),
      ),
    ).toBe("undo");
    expect(
      matchShortcutAction(
        new KeyboardEvent("keydown", { key: "y", ctrlKey: true }),
      ),
    ).toBe("redo");
    expect(
      matchShortcutAction(new KeyboardEvent("keydown", { key: "Delete" })),
    ).toBe("delete");
  });

  it("MIME constants stay stable for writers and Paste_Router", () => {
    expect(DIAGRAM_CLIPBOARD_MIME).toBe("application/x-drwr-selection+json");
    expect(DIAGRAM_CLIPBOARD_TEXT_FALLBACK).toBe("drwr-selection");
  });
});
