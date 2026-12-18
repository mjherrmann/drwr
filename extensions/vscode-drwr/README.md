# drwr VS Code preview

Renders [drwr](https://github.com) diagram JSON (`.drwr.json`) using the same embed pipeline as docs (`@drwr/embed`).

## Features

- Opens `*.drwr.json` with the **drwr Diagram** custom editor (diagram view by default).
- **Open drwr Diagram Preview** command from the explorer or editor tab context menu.
- Pan (drag) and zoom (scroll) in the preview.
- Refreshes when the file is saved or changed on disk.

## Development

From the repo root:

```bash
npm install
npm run build -w @drwr/embed -w @drwr/core
npm run build -w drwr-vscode
```

### Run in Extension Development Host

1. Open `extensions/vscode-drwr` in VS Code / Cursor.
2. Press **F5** (or **Run → Start Debugging**) with the **Extension** launch config.
3. In the new window, open any `*.drwr.json` file (for example `specs/core-engine-interfaces.drwr.json`).

### Install locally

```bash
cd extensions/vscode-drwr
npm run package
code --install-extension drwr-vscode-0.1.0.vsix
```

## Text editor

To edit raw JSON, use **Reopen Editor With… → Text Editor** from the editor tab context menu.