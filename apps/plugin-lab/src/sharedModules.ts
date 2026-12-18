/**
 * Expose the shell's shared modules for Feature_Artifact ESM (blob) imports.
 * Artifact Vite config rewrites bare imports to these globals so plugins share
 * one React instance and one `@drwr/core` (Doc_Engine) with the shell.
 */

import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactJsxRuntime from "react/jsx-runtime";
import * as ReactJsxDevRuntime from "react/jsx-dev-runtime";
import * as DrwrCore from "@drwr/core";

export const DRWR_SHARED_MODULES_KEY = "__drwrSharedModules";

export type DrwrSharedModules = {
  readonly react: typeof React;
  readonly "react-dom": typeof ReactDOM;
  readonly "react/jsx-runtime": typeof ReactJsxRuntime;
  readonly "react/jsx-dev-runtime": typeof ReactJsxDevRuntime;
  readonly "@drwr/core": typeof DrwrCore;
};

export function installSharedModules(): void {
  const shared: DrwrSharedModules = {
    react: React,
    "react-dom": ReactDOM,
    "react/jsx-runtime": ReactJsxRuntime,
    "react/jsx-dev-runtime": ReactJsxDevRuntime,
    "@drwr/core": DrwrCore,
  };
  (globalThis as Record<string, unknown>)[DRWR_SHARED_MODULES_KEY] = shared;
}
