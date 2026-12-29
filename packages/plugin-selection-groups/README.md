# @drwr/plugin-selection-groups

Selection grouping, templates, and group-tools plugin for drwr

## Using `@drwr/*` in your application

Install from npm (include every `@drwr/*` package your app imports, plus plugin peers):

```bash
npm install @drwr/editor-shell @drwr/core
```

### With a bundler (Vite, Webpack, Rolldown, …)

Point your bundler at package `exports` so it can process JavaScript and CSS from `node_modules`.

#### Browser bootstrap

Run once before rendering the editor:

```ts
import { initWasmDocEngine } from "@drwr/core";
import "@drwr/editor-shell/styles.css";
import "@drwr/editor-shell/fonts";

await initWasmDocEngine();
```

Then mount `EditorShell` (or your own tree using `@drwr/react`):

```tsx
import { EditorShell } from "@drwr/editor-shell";

export function App() {
  return <EditorShell /* bootstrap options */ />;
}
```

#### Styles

| Import | Purpose |
| ------ | ------- |
| `@drwr/editor-shell/styles.css` | Editor chrome (panels, toolbars, dialogs). Import explicitly in your app entry alongside the JS bundle. |
| `@drwr/editor-shell/fonts` | Registers Fontsource faces for the font picker. |

The bundler emits these as part of your production build (hashed filenames, code-split chunks, etc.).

#### WASM

`@drwr/core` embeds `doc_engine.wasm` in `dist/index.js` (decoded at runtime).
Call `await initWasmDocEngine()` with **no arguments** after loading `@drwr/core`.

**Optional:** load WASM as its own asset (smaller JS chunk, custom URL):

```ts
import docEngineWasmUrl from "@drwr/doc-engine/doc_engine.wasm?url";

await initWasmDocEngine(docEngineWasmUrl);
```

Vite supports `?url` on the package export. Other bundlers use an equivalent asset rule.

### Without a bundler (static host or classic script tags)

1. **JavaScript** — Serve `@drwr/core` and `@drwr/editor-shell` `dist/index.js` (and their dependencies) from paths your HTML can load, or use an ESM CDN that resolves npm packages.
2. **Styles** — Link `@drwr/editor-shell/styles.css` with `<link rel="stylesheet" href="…">` (copy the file from `node_modules` to your static host, or serve it directly).
3. **Fonts** — Run a one-off build that bundles `@drwr/editor-shell/fonts`, or host the Fontsource files your UI needs.
4. **WASM** — After `@drwr/core` loads, call `await initWasmDocEngine()` with no arguments; the engine bytes are already inside the core bundle.

Mount React and `EditorShell` the same way as in the bundler example once those assets are on the page.

### Dependency graph (typical full editor)

| Package | Role |
| ------- | ---- |
| `@drwr/editor-shell` | Editor chrome, bootstrap, built-in plugins |
| `@drwr/react` | React canvas host and hooks (pulled in by editor-shell) |
| `@drwr/core` | Diagram engine; **embeds Doc_Engine WASM in `dist/`** |
| `@drwr/types` | Shared types |
| `@drwr/plugin-*` | Extra plugins (peers on `@drwr/core`) |

`@drwr/doc-engine` is a **dependency of `@drwr/core`**. Browser apps call `initWasmDocEngine()`
with no arguments. The `./doc_engine.wasm` export is for custom hosting, Node, or Lambda.

### Headless / embed (no React editor)

| Package | Use |
| ------- | --- |
| `@drwr/embed` | JSON diagram → SVG (bundles default shape plugins) |
| `@drwr/mdx-drwr` | MDX `<DrwrDiagram />` |
| `@drwr/remark-drwr` / `@drwr/rehype-drwr` | Markdown pipelines |

Import `@drwr/editor-shell` styles and fonts only when you also mount the full editor chrome.

### Node / SSR / tests

In Node, `getWasmDocEngine()` can lazy-load WASM from disk when tests call Sync apply without
prior browser init. Browser code calls `initWasmDocEngine()` (or `setWasmDocEngine()`)
before Sync apply.

### Troubleshooting

| Symptom | Fix |
| ------- | --- |
| Unstyled editor | Add `import "@drwr/editor-shell/styles.css"` and `import "@drwr/editor-shell/fonts"` to your app entry (or link/copy CSS on a static host). |
| `initWasmDocEngine` / Sync apply error in browser | Call `await initWasmDocEngine()` before creating the engine / applying ops. |
| Duplicate `@drwr/core` | Dedupe in the bundler; WASM init uses `globalThis` and must be a single copy. |
