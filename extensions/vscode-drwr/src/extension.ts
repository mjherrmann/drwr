import * as vscode from "vscode";

import { DrwrPreviewProvider } from "./previewProvider";

export function activate(context: vscode.ExtensionContext): void {
  const provider = new DrwrPreviewProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      DrwrPreviewProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.commands.registerCommand("drwr.openDiagramPreview", async (uri?: vscode.Uri) => {
      const target = resolveTargetUri(uri);
      if (target === undefined) {
        void vscode.window.showWarningMessage(
          "Open a .drwr.json file first, or choose one in the explorer.",
        );
        return;
      }
      await vscode.commands.executeCommand(
        "vscode.openWith",
        target,
        DrwrPreviewProvider.viewType,
      );
    }),
  );
}

export function deactivate(): void {}

function resolveTargetUri(uri?: vscode.Uri): vscode.Uri | undefined {
  if (uri instanceof vscode.Uri) {
    return uri;
  }
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active !== undefined && active.fsPath.endsWith(".drwr.json")) {
    return active;
  }
  return undefined;
}