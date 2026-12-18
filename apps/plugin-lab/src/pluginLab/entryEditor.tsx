import { ToastProvider } from "@drwr/editor-shell";
import { bootPluginLab } from "./bootPluginLab";
import { PluginLabEditorApp } from "./PluginLabEditorApp";

void bootPluginLab(
  <ToastProvider>
    <PluginLabEditorApp />
  </ToastProvider>,
);