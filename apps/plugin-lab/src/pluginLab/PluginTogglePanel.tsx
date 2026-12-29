import type { ReactElement } from "react";

import type { DiagramEngine } from "@drwr/core";

import { PLUGIN_CATALOG } from "./pluginCatalog";
import type { PluginLabMode } from "./pluginLabMode";
import { pluginLabHref } from "./pluginLabMode";

export interface PluginTogglePanelProps {
  readonly mode: PluginLabMode;
  readonly ready: boolean;
  readonly engine: DiagramEngine | null;
  readonly enabledPluginIds: ReadonlySet<string>;
  readonly builtinToolsEnabled: boolean;
  readonly onTogglePlugin: (id: string) => void;
  readonly onBuiltinToolsChange: (enabled: boolean) => void;
}

export function PluginTogglePanel({
  mode,
  ready,
  engine,
  enabledPluginIds,
  builtinToolsEnabled,
  onTogglePlugin,
  onBuiltinToolsChange,
}: PluginTogglePanelProps): ReactElement {
  const paletteCount =
    ready && engine !== null ? engine.pluginHost.getPaletteItems().length : null;
  const activeTool =
    ready && engine !== null
      ? engine.pluginHost.toolRegistry.tryGetActiveToolId()
      : null;
  const persistenceLive =
    engine !== null && engine.isPersistencePluginRegistered();

  return (
    <aside className="plugin-lab-panel" aria-label="Plugin lab controls">
      <header className="plugin-lab-panel__header">
        <h1 className="plugin-lab-panel__title">Plugin lab — {mode}</h1>
        <nav className="plugin-lab-panel__nav" aria-label="Lab mode">
          <a
            className={mode === "render" ? "plugin-lab-panel__nav-link--active" : "plugin-lab-panel__nav-link"}
            href={pluginLabHref("render")}
          >
            Render engine
          </a>
          <a
            className={mode === "editor" ? "plugin-lab-panel__nav-link--active" : "plugin-lab-panel__nav-link"}
            href={pluginLabHref("editor")}
          >
            Full editor
          </a>
        </nav>
        <p className="plugin-lab-panel__hint">
          Toggle plugins to rebuild the engine immediately. {!ready ? "Rebuilding…" : null}
        </p>
      </header>

      <label className="plugin-lab-panel__builtin">
        <input
          type="checkbox"
          checked={builtinToolsEnabled}
          onChange={(event) => onBuiltinToolsChange(event.target.checked)}
        />
        <span>Core platform tools (select, pan, move, resize, marquee)</span>
      </label>

      <ul className="plugin-lab-panel__list">
        {PLUGIN_CATALOG.map((entry) => {
          const installed = ready && engine?.pluginHost.hasPlugin(entry.id) === true;
          const checked = enabledPluginIds.has(entry.id);
          return (
            <li key={entry.id} className="plugin-lab-panel__item">
              <label className="plugin-lab-panel__plugin-label">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!ready}
                  onChange={() => onTogglePlugin(entry.id)}
                />
                <span className="plugin-lab-panel__plugin-name">{entry.label}</span>
                {installed ? (
                  <span className="plugin-lab-panel__badge" title="Installed on live engine">
                    live
                  </span>
                ) : checked && !ready ? (
                  <span className="plugin-lab-panel__badge plugin-lab-panel__badge--pending">
                    …
                  </span>
                ) : null}
              </label>
              <p className="plugin-lab-panel__summary">{entry.summary}</p>
              <p className="plugin-lab-panel__attaches">
                <span className="plugin-lab-panel__attaches-label">Attaches:</span> {entry.attaches}
              </p>
              {entry.dependsOn !== undefined && entry.dependsOn.length > 0 ? (
                <p className="plugin-lab-panel__deps">
                  Works best with: {entry.dependsOn.join(", ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {engine !== null && ready ? (
        <footer className="plugin-lab-panel__stats">
          <div>PersistencePort: {persistenceLive ? "live" : "off (in-memory doc)"}</div>
          <div>Palette tiles: {paletteCount}</div>
          <div>Active canvas tool: {activeTool ?? "—"}</div>
        </footer>
      ) : null}
    </aside>
  );
}