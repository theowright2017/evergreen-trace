import * as vscode from "vscode";
import * as WebSocket from "ws";
import * as path from "path";

class TraceWebviewProvider implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _decorationType: vscode.TextEditorDecorationType;
  private _pendingMessages: any[] = [];
  private _ready: boolean = false;

  constructor(private readonly _extensionUri: vscode.Uri) {
    this._decorationType = vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(
        this._extensionUri,
        "media",
        "icon.svg",
      ),
      gutterIconSize: "contain",
      isWholeLine: true,
      backgroundColor: "rgba(46, 204, 113, 0.1)",
    });
  }

  public resolveWebviewView(webviewView: vscode.WebviewView) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    const scriptUri = webviewView.webview.asWebviewUri(
      vscode.Uri.joinPath(
        this._extensionUri,
        "webview-ui",
        "build",
        "assets",
        "index.js",
      ),
    );
    const styleUri = webviewView.webview.asWebviewUri(
      vscode.Uri.joinPath(
        this._extensionUri,
        "webview-ui",
        "build",
        "assets",
        "index.css",
      ),
    );

    webviewView.webview.html = this._getHtmlForWebview(scriptUri, styleUri);

    webviewView.webview.onDidReceiveMessage(async (message) => {
      // Handshake from the webview JS that it's ready to receive buffered telemetry
      if (message.command === "webviewReady") {
        console.log("RECEIVED WEBVIEW READY FROM WEBVIEW!");
        this._ready = true;
        if (this._pendingMessages.length > 0) {
          for (const msg of this._pendingMessages) {
            this.postMessage(msg);
          }
          this._pendingMessages = [];
        }
        return;
      }

      if (message.command === "jumpToCode" && message.location) {
        const { file, line } = message.location;
        let filePath = file;

        if (!path.isAbsolute(file) && vscode.workspace.workspaceFolders) {
          filePath = path.join(
            vscode.workspace.workspaceFolders[0].uri.fsPath,
            file,
          );
        }

        try {
          const document = await vscode.workspace.openTextDocument(
            vscode.Uri.file(filePath),
          );
          const editor = await vscode.window.showTextDocument(document);

          const lineIndex = Math.max(0, line - 1);
          const range = new vscode.Range(lineIndex, 0, lineIndex, 0);

          editor.selection = new vscode.Selection(lineIndex, 0, lineIndex, 0);
          editor.revealRange(range, vscode.TextEditorRevealType.InCenter);

          // Clear existing decorations and set new one
          editor.setDecorations(this._decorationType, [range]);
        } catch (err) {
          vscode.window.showErrorMessage(`Could not open file: ${filePath}`);
        }
      }
    });
  }

  public postMessage(data: any) {
    if (this._view && this._ready) {
      this._view.webview.postMessage(data);
    } else {
      // Buffer messages until the webview is actually ready.
      // This ensures early telemetry (like the root NODE_STARTED) is not lost
      // even if the webview hasn't mounted and attached its message listener yet.
      this._pendingMessages.push(data);
    }
  }

  private _getHtmlForWebview(scriptUri: vscode.Uri, styleUri: vscode.Uri) {
    return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${this._view?.webview.cspSource} 'unsafe-inline'; script-src ${this._view?.webview.cspSource} 'unsafe-inline' 'unsafe-eval'; connect-src ws://localhost:4321;">
                <title>Evergreen Trace</title>
                <link rel="stylesheet" type="text/css" href="${styleUri}">
            </head>
            <body>
                <div id="root"></div>
                <script>
                    window.vscode = acquireVsCodeApi();
                </script>
                <script type="module" src="${scriptUri}"></script>
            </body>
            </html>`;
  }
}

export function activate(context: vscode.ExtensionContext) {
  console.log("Evergreen Trace is now active.");

  // 1. Initialize the Webview Provider
  const provider = new TraceWebviewProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      "evergreen-trace-sidebar",
      provider,
    ),
  );

  const scanWorkspace = async () => {
    // We are no longer doing static AST scans of the workspace on load.
    // Ghost Nodes will be dynamically instantiated when telemetry arrives containing `children` arrays.
  };

  // Scan initially
  scanWorkspace();

  // Watch for file saves
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      // No longer doing static AST scans on save
    }),
  );

  // 3. Initialize the WebSocket Server
  const wss = new WebSocket.Server({ port: 4321 });

  wss.on("connection", (ws) => {
    console.log("Client connected to Evergreen Trace.");

    ws.on("message", (message) => {
      try {
        const traceData = JSON.parse(message.toString());
        // Forward the telemetry to the Webview
        provider.postMessage(traceData);
      } catch (err) {
        console.error("Failed to parse telemetry payload:", err);
      }
    });
  });

  // 3. Ensure server shuts down when extension deactivates
  context.subscriptions.push({
    dispose: () => wss.close(),
  });
}

export function deactivate() {}
