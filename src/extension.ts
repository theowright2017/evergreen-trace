import * as vscode from 'vscode';
import * as WebSocket from 'ws';

class TraceWebviewProvider implements vscode.WebviewViewProvider {
    private _view?: vscode.WebviewView;

    constructor(private readonly _extensionUri: vscode.Uri) {}

    public resolveWebviewView(webviewView: vscode.WebviewView) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        // Basic HTML waiting screen
        webviewView.webview.html = this._getHtmlForWebview();
    }

    public postMessage(data: any) {
        if (this._view) {
            this._view.webview.postMessage(data);
        }
    }

    private _getHtmlForWebview() {
        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Evergreen Trace</title>
                <style>
                    body { font-family: var(--vscode-font-family); padding: 10px; }
                    #output { white-space: pre-wrap; background: var(--vscode-editor-background); padding: 10px; }
                </style>
            </head>
            <body>
                <h2>Trace Observer</h2>
                <div id="output">Waiting for traces...</div>

                <script>
                    const vscode = acquireVsCodeApi();
                    const output = document.getElementById('output');

                    // Listen for messages from the extension host
                    window.addEventListener('message', event => {
                        const message = event.data;
                        output.innerText = 'Received:\\n' + JSON.stringify(message, null, 2);
                    });
                </script>
            </body>
            </html>`;
    }
}

export function activate(context: vscode.ExtensionContext) {
    console.log('Evergreen Trace is now active.');

    // 1. Initialize the Webview Provider
    const provider = new TraceWebviewProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('evergreen-trace-sidebar', provider)
    );

    // 2. Initialize the WebSocket Server
    const wss = new WebSocket.Server({ port: 3000 });
    
    wss.on('connection', (ws) => {
        console.log('Client connected to Evergreen Trace.');

        ws.on('message', (message) => {
            try {
                const traceData = JSON.parse(message.toString());
                // Forward the telemetry to the Webview
                provider.postMessage(traceData);
            } catch (err) {
                console.error('Failed to parse telemetry payload:', err);
            }
        });
    });

    // 3. Ensure server shuts down when extension deactivates
    context.subscriptions.push({
        dispose: () => wss.close()
    });
}

export function deactivate() {}
