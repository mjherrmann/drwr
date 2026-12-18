/**
 * Command_History — the undo/redo stack manager.
 *
 * Owns two stacks: `past[]` (executed commands available to undo) and `future[]`
 * (undone commands available to redo). It is a pure stack manager: it does NOT
 * call `apply` / `revert` and does NOT emit events. Diagram_Engine drives those
 * side effects and is the sole caller of `execute` / `undo` / `redo` / `clear`.
 *
 * Semantics (design "Stack semantics" table):
 *   execute(cmd): push cmd onto past, clear future, trim to maxDepth (drop oldest)
 *   undo():       pop past → push to future, return popped command (or null)
 *   redo():       pop future → push to past, return popped command (or null)
 *   clear():      empty both stacks (called on document:loaded)
 */

import { DEFAULT_MAX_HISTORY_DEPTH } from "../config";
import type { ExecutionCommand } from "./types";

export interface CommandHistoryOptions {
  readonly maxDepth?: number;
}

export interface ICommandHistory<TCommand extends ExecutionCommand = ExecutionCommand> {
  execute(command: TCommand): void;
  undo(): TCommand | null;
  redo(): TCommand | null;
  clear(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  readonly pastCount: number;
  readonly futureCount: number;
}

export class CommandHistory implements ICommandHistory {
  private readonly past: ExecutionCommand[] = [];
  private readonly future: ExecutionCommand[] = [];
  private readonly maxDepth: number;

  constructor(options: CommandHistoryOptions = {}) {
    const maxDepth = options.maxDepth ?? DEFAULT_MAX_HISTORY_DEPTH;
    if (!Number.isInteger(maxDepth) || maxDepth < 1) {
      throw new Error(
        `CommandHistory maxDepth must be a positive integer; received ${String(maxDepth)}`,
      );
    }
    this.maxDepth = maxDepth;
  }

  execute(command: ExecutionCommand): void {
    this.past.push(command);
    // New forward work invalidates the redo branch (Requirement 11.2).
    this.future.length = 0;
    // Drop oldest entries beyond the retention window (Requirement 11.7).
    while (this.past.length > this.maxDepth) {
      this.past.shift();
    }
  }

  undo(): ExecutionCommand | null {
    const command = this.past.pop();
    if (command === undefined) return null;
    this.future.push(command);
    return command;
  }

  redo(): ExecutionCommand | null {
    const command = this.future.pop();
    if (command === undefined) return null;
    this.past.push(command);
    return command;
  }

  clear(): void {
    this.past.length = 0;
    this.future.length = 0;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  get pastCount(): number {
    return this.past.length;
  }

  get futureCount(): number {
    return this.future.length;
  }
}
