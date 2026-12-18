import { describe, expect, it } from "vitest";

import { CommandHistory } from "./CommandHistory";
import type { ExecutionCommand } from "./types";

function fakeCommand(id: string): ExecutionCommand<"addNode"> {
  return {
    kind: "addNode",
    label: id,
    apply: () => {},
    revert: () => {},
  };
}

describe("CommandHistory", () => {
  it("starts empty", () => {
    const h = new CommandHistory();
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);
    expect(h.pastCount).toBe(0);
  });

  it("execute pushes to past and enables undo", () => {
    const h = new CommandHistory();
    h.execute(fakeCommand("a"));
    expect(h.canUndo()).toBe(true);
    expect(h.pastCount).toBe(1);
  });

  it("undo moves to future; redo moves back", () => {
    const h = new CommandHistory();
    const cmd = fakeCommand("a");
    h.execute(cmd);
    expect(h.undo()).toBe(cmd);
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(true);
    expect(h.redo()).toBe(cmd);
    expect(h.canRedo()).toBe(false);
  });

  it("execute clears the future (redo) branch", () => {
    const h = new CommandHistory();
    h.execute(fakeCommand("a"));
    h.undo();
    expect(h.canRedo()).toBe(true);
    h.execute(fakeCommand("b"));
    expect(h.canRedo()).toBe(false);
  });

  it("undo/redo on empty stacks return null", () => {
    const h = new CommandHistory();
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBeNull();
  });

  it("trims to maxDepth by dropping the oldest entry", () => {
    const h = new CommandHistory({ maxDepth: 2 });
    h.execute(fakeCommand("a"));
    h.execute(fakeCommand("b"));
    h.execute(fakeCommand("c"));
    expect(h.pastCount).toBe(2);
    expect(h.undo()?.label).toBe("c");
    expect(h.undo()?.label).toBe("b");
    expect(h.undo()).toBeNull();
  });

  it("rejects an invalid maxDepth", () => {
    expect(() => new CommandHistory({ maxDepth: 0 })).toThrow(/positive integer/);
  });
});
