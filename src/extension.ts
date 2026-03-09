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

        const scriptUri = webviewView.webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, 'webview-ui', 'build', 'assets', 'index.js')
        );
        const styleUri = webviewView.webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, 'webview-ui', 'build', 'assets', 'index.css')
        );

        webviewView.webview.html = this._getHtmlForWebview(scriptUri, styleUri);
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
                <title>Evergreen Trace</title>
                <link rel="stylesheet" type="text/css" href="${styleUri}">
            </head>
            <body>
                <div id="root"></div>
                <script type="module" src="${scriptUri}"></script>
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