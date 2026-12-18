import * as vscode from "vscode";

import { tryRenderDrwrToSvg } from "@drwr/embed";

import { getPreviewHtml } from "./previewHtml";

class DrwrCustomDocument implements vscode.CustomDocument {
  constructor(readonly uri: vscode.Uri) {}

  dispose(): void {}
}

export class DrwrPreviewProvider implements vscode.CustomReadonlyEditorProvider {
  static readonly viewType = "drwr.diagramPreview";

  constructor(private readonly extensionUri: vscode.Uri) {}

  openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken,
  ): DrwrCustomDocument {
    return new DrwrCustomDocument(uri);
  }

  async resolveCustomEditor(
    document: DrwrCustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const mediaRoot = vscode.Uri.joinPath(this.extensionUri, "media");

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaRoot],
    };

    const nonce = createNonce();
    webviewPanel.webview.html = getPreviewHtml(webviewPanel.webview, mediaRoot, nonce);

    const pushRender = async (): Promise<void> => {
      const text = await readDocumentText(document.uri);
      const result = tryRenderDrwrToSvg(text, { paddingPx: 24 });
      await webviewPanel.webview.postMessage(result);
    };

    const disposables: vscode.Disposable[] = [];

    disposables.push(
      webviewPanel.webview.onDidReceiveMessage((message: unknown) => {
        if (
          message !== null &&
          typeof message === "object" &&
          "type" in message &&
          message.type === "ready"
        ) {
          void pushRender();
        }
      }),
    );

    const pattern = new vscode.RelativePattern(
      vscode.Uri.file(pathDirname(document.uri.fsPath)),
      pathBasename(document.uri.fsPath),
    );
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    disposables.push(
      watcher.onDidChange((uri) => {
        if (uri.toString() === document.uri.toString()) {
          void pushRender();
        }
      }),
      watcher.onDidCreate((uri) => {
        if (uri.toString() === document.uri.toString()) {
          void pushRender();
        }
      }),
    );

    disposables.push(
      vscode.workspace.onDidSaveTextDocument((saved) => {
        if (saved.uri.toString() === document.uri.toString()) {
          void pushRender();
        }
      }),
    );

    webviewPanel.onDidDispose(() => {
      for (const d of disposables) {
        d.dispose();
      }
    });
  }
}

async function readDocumentText(uri: vscode.Uri): Promise<string> {
  const bytes = await vscode.workspace.fs.readFile(uri);
  return new TextDecoder("utf-8").decode(bytes);
}

function createNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

function pathDirname(fsPath: string): string {
  const slash = Math.max(fsPath.lastIndexOf("/"), fsPath.lastIndexOf("\\"));
  return slash >= 0 ? fsPath.slice(0, slash) : "";
}

function pathBasename(fsPath: string): string {
  const slash = Math.max(fsPath.lastIndexOf("/"), fsPath.lastIndexOf("\\"));
  return slash >= 0 ? fsPath.slice(slash + 1) : fsPath;
}