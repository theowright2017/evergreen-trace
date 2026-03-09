### Step 1: Initialize the VS Code Extension & Webview Sidebar

The goal here is to scaffold the core extension and register a Webview that will eventually host ReactFlow.

**Scaffold the Extension:**
- Use the official Yeoman generator (`yo code`) to create a new TypeScript-based VS Code Extension.
- Set up the `package.json` to contribute a `viewsContainers` (the activity bar icon) and a `views` (the sidebar panel) for Evergreen Trace.

**Create the Webview Provider:**
- Create a class that implements `vscode.WebviewViewProvider`.
- In its `resolveWebviewView` method, configure the webview options (enable scripts, set `localResourceRoots`).
- Assign the initial HTML content to the webview. For now, this can just be a simple HTML shell with a "Waiting for traces..." message.
- Register the provider in `extension.ts` using `vscode.window.registerWebviewViewProvider`.

### Step 2: Setup the WebSocket Server in the Extension Host

The Extension Host needs to run a local server that the backend SDK can talk to.

**Add Dependencies:**
- Install the `ws` package (and `@types/ws`) in the extension project to handle WebSockets.

**Initialize the Server:**
- In `extension.ts` (or a dedicated `ServerManager` class), initialize a `WebSocket.Server` listening on a specific local port (e.g., `ws://localhost:3000`).
- Handle the `connection` event to track active clients.

**Handle Incoming Telemetry:**
- When a message is received on the WebSocket, parse it as JSON.
- Validate that it matches the `TraceStep` interface defined in the spec.
- Forward this verified telemetry data from the Extension Host to the Webview using `webviewView.webview.postMessage(traceData)`.

**Resource Cleanup:**
- Ensure the WebSocket server is properly closed in the extension's `deactivate()` function to free up the port when VS Code closes or the extension is disabled.

### Step 3: Implement the "Ping" (The Mock Backend SDK)

Before building the complex `AsyncLocalStorage` wrapper, we need a simple standalone Node.js script to prove the end-to-end communication works.

**Create a Test Script:**
- Create a separate Node.js file (e.g., `mock-backend.js`) outside of the extension source code.
- Install `ws` in this standalone project.

**Connect and Send Data:**
- Connect to the extension's WebSocket server (`ws://localhost:3000`).
- Write a function that constructs a mock `TraceStep` object:
  ```javascript
  const mockPing = { 
    jobId: 'job-123', 
    stepName: 'Test Task Start', 
    status: 'PENDING', 
    payload: { message: 'Hello from Node.js' }, 
    location: { file: '/path/to/mock-backend.js', line: 15 }, 
    timestamp: Date.now() 
  };
  ```
- Send this object over the WebSocket connection.

**Verify the End-to-End Flow:**
- Start the VS Code Extension (`F5`).
- Run the `mock-backend.js` script in your terminal.
- Update the Webview's HTML to display messages it receives via `window.addEventListener('message', ...)`. You should see the mock payload appear in the sidebar.

Once these three steps are complete, the foundational pipeline—from an external Node.js process to the VS Code UI—is solid, and Phase 2 (building out ReactFlow) can begin.
