import { ToastProvider } from "@drwr/editor-shell";
import { bootPluginLab } from "./bootPluginLab";
import { PluginLabRenderApp } from "./PluginLabRenderApp";

void bootPluginLab(
  <ToastProvider>
    <PluginLabRenderApp />
  </ToastProvider>,
);