import { useEffect, useState, type FormEvent, type ReactElement } from "react";

import {
  isPluginInstallEnabled,
  listPluginInstalls,
  type PluginInstallRecord,
} from "@drwr/core";

import {
  setPluginEnabled,
  tryInstallPlugin,
  uninstallPlugin,
  type InstallResult,
} from "../features/pluginLoader";
import {
  isPluginInitialized,
  subscribePluginRuntime,
} from "../features/pluginRuntime";
import { useToast } from "../toast/ToastProvider";
import "./PluginsSection.css";

export const INVALID_PLUGIN_INPUT_MESSAGE = "Invalid plugin URL or integrity.";
export const LOAD_FAILED_MESSAGE = "Failed to load plugin.";
export const TOGGLE_FAILED_MESSAGE = "Failed to update plugin.";

function truncateUrl(url: string, max = 48): string {
  if (url.length <= max) return url;
  return `${url.slice(0, max - 1)}…`;
}

interface PluginRowProps {
  readonly install: PluginInstallRecord;
  readonly applied: boolean;
  readonly onRemoved: (url: string) => void;
  readonly onUpdated: (install: PluginInstallRecord) => void;
}

function PluginRow({
  install,
  applied,
  onRemoved,
  onUpdated,
}: PluginRowProps): ReactElement {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const enabled = isPluginInstallEnabled(install);

  async function handleRemove(): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      await uninstallPlugin(install.url);
      onRemoved(install.url);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(nextEnabled: boolean): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setPluginEnabled(install.url, nextEnabled);
      if (!result.ok) {
        showToast(TOGGLE_FAILED_MESSAGE);
        return;
      }
      onUpdated(
        nextEnabled
          ? install.integrity !== undefined
            ? { url: install.url, integrity: install.integrity }
            : { url: install.url }
          : install.integrity !== undefined
            ? { url: install.url, integrity: install.integrity, enabled: false }
            : { url: install.url, enabled: false },
      );
      if (result.needsReload) {
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={
        applied ? "plugin-row plugin-row--applied" : "plugin-row plugin-row--pending"
      }
      data-plugin-url={install.url}
      data-plugin-applied={applied ? "true" : "false"}
      data-plugin-enabled={enabled ? "true" : "false"}
    >
      <div className="plugin-row__main">
        <label className="plugin-row__toggle">
          <input
            type="checkbox"
            role="switch"
            checked={enabled}
            disabled={busy}
            aria-label={`Enable ${install.url}`}
            onChange={(event) => void handleToggle(event.target.checked)}
          />
          <span className="plugin-row__switch" aria-hidden="true" />
        </label>
        <div className="plugin-row__url" title={install.url}>
          {truncateUrl(install.url)}
        </div>
        {applied ? (
          <span className="plugin-row__status" aria-label={`${install.url}: Applied`}>
            Applied
          </span>
        ) : (
          <span className="plugin-row__status" aria-label={`${install.url}: Not applied`}>
            Not applied
          </span>
        )}
        <button
          type="button"
          className="plugin-row__remove"
          disabled={busy}
          onClick={() => void handleRemove()}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

/**
 * Settings plugins: free-form HTTPS URL (+ optional SRI) install list.
 */
export function PluginsSection(): ReactElement {
  const { showToast } = useToast();
  const [installs, setInstalls] = useState<readonly PluginInstallRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [url, setUrl] = useState("");
  const [integrity, setIntegrity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setRuntimeTick] = useState(0);

  useEffect(() => {
    return subscribePluginRuntime(() => {
      setRuntimeTick((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const records = await listPluginInstalls();
        if (!cancelled) {
          setInstalls(records);
        }
      } catch {
        if (!cancelled) {
          setInstalls([]);
        }
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);
    let result: InstallResult;
    try {
      result = await tryInstallPlugin(url, integrity);
    } catch {
      setError(LOAD_FAILED_MESSAGE);
      setBusy(false);
      return;
    }
    setBusy(false);

    if (result.ok) {
      const appliedUrl = result.url;
      const integrityNorm = integrity.trim();
      const record: PluginInstallRecord =
        integrityNorm.length > 0
          ? { url: appliedUrl, integrity: integrityNorm }
          : { url: appliedUrl };
      setUrl("");
      setIntegrity("");
      setInstalls((current) => {
        const without = current.filter((row) => row.url !== appliedUrl);
        return [...without, record];
      });
      showToast("Plugin applied.");
      return;
    }

    if (result.reason === "load_failed") {
      setError(LOAD_FAILED_MESSAGE);
      void listPluginInstalls().then(setInstalls).catch(() => undefined);
      return;
    }
    setError(INVALID_PLUGIN_INPUT_MESSAGE);
  }

  function handleRemoved(removedUrl: string): void {
    setInstalls((current) => current.filter((row) => row.url !== removedUrl));
  }

  function handleUpdated(updated: PluginInstallRecord): void {
    setInstalls((current) =>
      current.map((row) => (row.url === updated.url ? updated : row)),
    );
  }

  return (
    <div className="plugins-section" aria-busy={!ready}>
      <p className="plugins-section__hint">
        Collaboration unlocks via your account entitlement. Use this form for
        third-party plugin URLs only.
      </p>
      <form className="plugins-section__form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="plugins-section__field">
          <span className="plugins-section__field-label">Plugin URL</span>
          <input
            type="url"
            name="plugin-url"
            autoComplete="off"
            value={url}
            disabled={busy}
            onChange={(event) => setUrl(event.target.value)}
            aria-label="Plugin URL"
            placeholder="https://"
          />
        </label>
        <label className="plugins-section__field">
          <span className="plugins-section__field-label">Integrity (optional)</span>
          <input
            type="text"
            name="plugin-integrity"
            autoComplete="off"
            value={integrity}
            disabled={busy}
            onChange={(event) => setIntegrity(event.target.value)}
            aria-label="Plugin integrity"
            placeholder="sha256-…"
          />
        </label>
        <button type="submit" className="plugins-section__add" disabled={busy}>
          Add
        </button>
        {error !== null ? (
          <p className="plugins-section__error" role="alert">
            {error}
          </p>
        ) : null}
      </form>

      <div className="plugins-section__list">
        {installs.map((install) => (
          <PluginRow
            key={install.url}
            install={install}
            applied={isPluginInitialized(install.url)}
            onRemoved={handleRemoved}
            onUpdated={handleUpdated}
          />
        ))}
      </div>
    </div>
  );
}
