/**
 * Compile-time tests for `ExecutionCommand.merge` typing.
 *
 * `merge` must only accept a command of the *same* `CommandKind`. Passing a
 * different kind is a compile error. This file is type-checked by `tsc --noEmit`
 * (it is intentionally excluded from the Vitest run, which targets `*.test.ts`).
 */

import type { ExecutionCommand } from "./types";

declare const moveA: ExecutionCommand<"moveNode">;
declare const moveB: ExecutionCommand<"moveNode">;
declare const rotate: ExecutionCommand<"rotateNode">;

// Same-kind merge is allowed.
moveA.merge?.(moveB);

// @ts-expect-error - cross-kind merge must not type-check.
moveA.merge?.(rotate);

// Reference `rotate` in an allowed position so it is not an unused binding.
rotate.merge?.(rotate);
