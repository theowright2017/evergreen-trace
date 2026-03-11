import * as vscode from "vscode";
import * as WebSocket from "ws";
import * as path from "path";
import { AstScanner } from "./astScanner";

class TraceWebviewProvider implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _decorationType: vscode.TextEditorDecorationType;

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
    if (this._view) {
      this._view.webview.postMessage(data);
    }
  }

  private _getHtmlForWebview(scriptUri: vscode.Uri, styleUri: vscode.Uri) {
    return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${this._view?.webview.cspSource} 'unsafe-inline'; script-src ${this._view?.webview.cspSource} 'unsafe-inline' 'unsafe-eval'; connect-src ws://localhost:3000;">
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

  // 2. Initialize AST Scanner
  const scanner = new AstScanner();

    const sendGhostNodes = () => {
        const nodes = scanner.getAllGhostNodes();
        console.log("SENDING GHOST NODES TO WEBVIEW:", nodes.length, nodes.map(n => n.stepName));
        provider.postMessage({
            type: 'GHOST_NODES',
            nodes
        });
    };

    const scanWorkspace = async () => {
        if (!vscode.workspace.workspaceFolders) {
            console.log("NO WORKSPACE FOLDERS OPEN. USING ALTERNATIVE STRATEGY.");
            
            // If we have an active text editor, let's at least scan that!
            const editor = vscode.window.activeTextEditor;
            if (editor) {
                console.log("SCANNING ACTIVE EDITOR INSTEAD:", editor.document.uri.fsPath);
                scanner.scanFile(editor.document.uri.fsPath, editor.document.getText());
                sendGhostNodes();
            }
        }

        // We'll proceed with findFiles anyway because in some contexts findFiles works even if workspaceFolders is undefined
        const files = await vscode.workspace.findFiles('**/*.{ts,js}');
        
        // Filter out build directories and generated files
        const validFiles = files.filter(f => {
            const path = f.fsPath;
            return !path.includes('/node_modules/') &&
                   !path.includes('/.git/') &&
                   !path.includes('/out/') &&
                   !path.includes('/dist/') &&
                   !path.includes('/build/') &&
                   !path.includes('.instrumented.js');
        });

        console.log(`FOUND ${validFiles.length} FILES TO SCAN FOR GHOST NODES.`);
        for (const file of validFiles) {
            try {
                const fileData = await vscode.workspace.fs.readFile(file);
                const fileContent = Buffer.from(fileData).toString('utf8');
                scanner.scanFile(file.fsPath, fileContent);
            } catch (err) {
                // Silently fail for individual files
            }
        }
        sendGhostNodes();
    };

  // Scan initially
  scanWorkspace();

  // Watch for file saves
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      console.log("SAVED DOCUMENT EVENT FIRED:", document.uri.fsPath);
      if (
        document.languageId === "typescript" ||
        document.languageId === "javascript"
      ) {
        console.log("SCANNING SAVED DOCUMENT...");
        scanner.scanFile(document.uri.fsPath, document.getText());
        sendGhostNodes();
      } else {
        console.log("IGNORED DOCUMENT (WRONG LANGUAGE):", document.languageId);
      }
    }),
  );

  // 3. Initialize the WebSocket Server
  const wss = new WebSocket.Server({ port: 3000 });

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
