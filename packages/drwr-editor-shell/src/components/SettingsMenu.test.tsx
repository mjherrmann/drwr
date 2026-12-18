// @vitest-environment jsdom
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import { resetPluginRuntimeForTests } from "../features/pluginRuntime";
import * as pluginLoader from "../features/pluginLoader";
import { ToastProvider } from "../toast/ToastProvider";
import { SettingsMenu } from "./SettingsMenu";
import {
  INVALID_PLUGIN_INPUT_MESSAGE,
} from "./PluginsSection";

vi.mock("../features/pluginLoader", async (importOriginal) => {
  const actual = await importOriginal<typeof pluginLoader>();
  return {
    ...actual,
    tryInstallPlugin: vi.fn(),
    uninstallPlugin: vi.fn(async () => undefined),
    setPluginEnabled: vi.fn(async () => ({ ok: true, needsReload: false })),
  };
});

const tryInstallPluginMock = vi.mocked(pluginLoader.tryInstallPlugin);
const setPluginEnabledMock = vi.mocked(pluginLoader.setPluginEnabled);

function renderSettingsMenu(): void {
  const engine = new DiagramEngine();
  render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <SettingsMenu />
      </EngineProvider>
    </ToastProvider>,
  );
}

function openSettings(): void {
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
}

async function waitForPluginsReady(): Promise<void> {
  await waitFor(() => {
    expect(document.querySelector(".plugins-section")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });
}

beforeEach(() => {
  tryInstallPluginMock.mockReset();
  setPluginEnabledMock.mockReset();
  setPluginEnabledMock.mockResolvedValue({ ok: true, needsReload: false });
  resetPluginRuntimeForTests();
});

afterEach(() => {
  cleanup();
  resetPluginRuntimeForTests();
});

describe("SettingsMenu", () => {
  it("opens with Plugins heading and URL form", async () => {
    renderSettingsMenu();
    openSettings();

    expect(screen.getByRole("heading", { name: "Plugins" })).toBeInTheDocument();
    await waitForPluginsReady();
    expect(screen.getByLabelText("Plugin URL")).toBeInTheDocument();
    expect(screen.getByLabelText("Plugin integrity")).toBeInTheDocument();
  });

  it("shows Applied after a successful install submit", async () => {
    tryInstallPluginMock.mockImplementation(async (url) => {
      const { markPluginInitialized } = await import("../features/pluginRuntime");
      const { putPluginInstall } = await import("@drwr/core");
      const appliedUrl = url.trim();
      await putPluginInstall({ url: appliedUrl });
      markPluginInitialized(appliedUrl);
      return { ok: true, url: appliedUrl };
    });
    renderSettingsMenu();
    openSettings();
    await waitForPluginsReady();

    fireEvent.change(screen.getByLabelText("Plugin URL"), {
      target: { value: "https://cdn.example/plugins/collab.js" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(
        screen.getByLabelText("https://cdn.example/plugins/collab.js: Applied"),
      ).toBeInTheDocument();
    });
    expect(
      document.querySelector('[data-plugin-applied="true"]'),
    ).not.toBeNull();
    expect(tryInstallPluginMock).toHaveBeenCalledWith(
      "https://cdn.example/plugins/collab.js",
      "",
    );
  });

  it("shows a generic error and stays empty on invalid input", async () => {
    tryInstallPluginMock.mockResolvedValue({
      ok: false,
      reason: "invalid_input",
    });
    renderSettingsMenu();
    openSettings();
    await waitForPluginsReady();

    fireEvent.change(screen.getByLabelText("Plugin URL"), {
      target: { value: "http://evil.example/p.js" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(INVALID_PLUGIN_INPUT_MESSAGE);
    });
    expect(screen.getByLabelText("Plugin URL")).toBeInTheDocument();
  });

  it("toggles a listed plugin off", async () => {
    const { putPluginInstall } = await import("@drwr/core");
    await putPluginInstall({ url: "https://cdn.example/plugins/collab.js" });
    setPluginEnabledMock.mockResolvedValue({ ok: true, needsReload: false });

    renderSettingsMenu();
    openSettings();
    await waitForPluginsReady();

    const toggle = await screen.findByLabelText(
      "Enable https://cdn.example/plugins/collab.js",
    );
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(setPluginEnabledMock).toHaveBeenCalledWith(
        "https://cdn.example/plugins/collab.js",
        false,
      );
    });
    await waitFor(() => {
      expect(
        document.querySelector('[data-plugin-enabled="false"]'),
      ).not.toBeNull();
    });
  });
});
