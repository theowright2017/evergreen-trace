# Master Specification: Evergreen Trace (Visual Runtime Lineage)

## 1. System Vision

Evergreen Trace is a developer tool designed to transform linear, text-based task logs into a spatial, live-updating Directed Acyclic Graph (DAG) using ReactFlow. It "dyes" a specific `jobId` and tracks its mutation and movement across distributed workers, providing deep-linking back to the VS Code source code.

## 2. Core Architecture

The system consists of three decoupled layers:

- **The Instrumentor (Backend SDK):** A Node.js wrapper that captures execution metadata and "Data Snapshots."
- **The Relay (Extension Host):** A WebSocket server that receives telemetry and pushes it to the UI.
- **The Observer (VS Code Webview):** A ReactFlow-based dashboard that renders the lineage.

## 3. Data Schema (The "Trace Step")

Every "pulse" from the backend must follow this interface:

```typescript
interface TraceStep {
  jobId: string; // The unique ID of the "Dye"
  stepName: string; // Human-readable node label
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  payload: any; // The "Snapshot" of data at this moment
  location: { // Automatically captured via Error().stack
    file: string;
    line: number;
  };
  duration?: number; // Execution time in ms
  previousStep?: string; // ID of the node to draw an edge from
  timestamp: number;
}
```

## 4. Technical Requirements & Implementation Patterns

### A. Non-Blocking Telemetry (The "Invisible" SDK)

The AI should implement the `traceTask` wrapper as a non-awaited background task to ensure zero latency impact on the main worker loop.

**Pattern:** Use `AsyncLocalStorage` to propagate `jobId` through the call stack without manual drilling.

### B. ReactFlow State Management

- **Dynamic Layout:** Use a "Linear-Growth" layout logic where nodes are added horizontally based on the `previousStep` relationship.
- **HCI Elements:**
  - **Active State:** Apply a CSS `box-shadow` (glow) and `animated: true` to edges of pending nodes.
  - **Error State:** Color nodes `#fee2e2` (Red) on failure and attach the error message to the node's `data` object.

### C. VS Code Integration (The Bridge)

- **Webview View Provider:** The ReactFlow UI must live in a `vscode.WebviewViewProvider` (Sidebar).
- **Command Interop:** 
  - *Webview -> Extension:* Send `jumpToCode` command with `file` and `line`.
  - *Extension -> Editor:* Use `vscode.window.showTextDocument` with a `Selection` range to highlight the source line.
- **Gutter Decorations:** Use `createTextEditorDecorationType` to place an Evergreen icon next to any line that matches a `TraceStep.location`.

## 5. Development Roadmap for AI Coder

### Phase 1: Communication Infrastructure

- Initialize a VS Code Extension project with a Webview Sidebar.
- Setup a WebSocket server inside the Extension Host to listen for external telemetry.
- Implement a basic "Ping" from a standalone Node.js script to the Sidebar.

### Phase 2: ReactFlow Implementation

- Install `reactflow` inside the Webview.
- Create a reducer-style state handler that adds nodes and edges upon receiving `TraceStep` messages.
- Implement "Auto-fit" behavior so the graph stays visible as it grows.

### Phase 3: The "Deep Link"

- Add an `onNodeClick` listener to ReactFlow.
- Pass the node's location metadata back to the Extension Host.
- Trigger the VS Code editor to open the corresponding file.

## 6. Constraints & Safety

- **No `alert()`:** All errors must be shown via `vscode.window.showErrorMessage`.
- **Resource Cleanup:** Ensure WebSockets are closed on `deactivate()`.
- **Path Resolution:** The extension must handle relative vs absolute paths when jumping to code.
