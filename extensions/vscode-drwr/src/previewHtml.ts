import * as vscode from "vscode";

export function getPreviewHtml(
  webview: vscode.Webview,
  mediaRoot: vscode.Uri,
  nonce: string,
): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, "preview.js"));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, "preview.css"));
  const csp = [
    `default-src 'none'`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data: blob:`,
  ].join("; ");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="${styleUri}" />
    <title>drwr preview</title>
  </head>
  <body>
    <div id="banner" class="banner banner--error" hidden></div>
    <div id="stage" class="stage" tabindex="0" aria-label="Diagram preview, drag to pan, scroll to zoom">
      <div id="canvas" class="canvas"></div>
    </div>
    <script nonce="${nonce}" src="${scriptUri}"></script>
  </body>
</html>`;
}