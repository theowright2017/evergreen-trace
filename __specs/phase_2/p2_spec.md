# Master Specification: Evergreen Trace Phase 2 (Dynamic & Static)

## 1. Project Vision

Transition the current hardcoded ReactFlow mock into a live, production-grade observability system. The system must support Dynamic Runtime Tracing via **Auto-Instrumentation** (no manual wrapping of business logic), Static Architecture Mapping (via AST scanning) to provide "Ghost Paths" for potential execution flows, and In-Depth Context Inspection to visualize data mutations and failures.

## 2. Component Architecture

### A. The Auto-Instrumentation Compiler Plugin

To achieve a true "set and forget" experience, developers should not have to manually wrap their functions.

- **AST Transformer**: A build tool plugin (e.g., Babel, Vite, or a custom `tsc` transformer) that automatically parses the AST of the developer's codebase during build/dev.
- **Auto-Wrapping**: It finds all `async` functions (or exported functions) and wraps their bodies with an internal `evergreen.__autoStep` call.
- **Injected Metadata**: The plugin automatically injects the function's name and original file/line number into the `__autoStep` call so the SDK doesn't have to guess it via `Error().stack` at runtime.

### B. The Backend SDK (`evergreen-sdk.ts`)

Must implement `AsyncLocalStorage` to ensure `jobId` context persists across asynchronous boundaries.

- `evergreen.run(jobId, fn)`: Initializes the storage context at the entry point of a job/request.
- `evergreen.__autoStep(name, location, fn)`:
  - An internal method injected by the Compiler Plugin.
  - **Context Capture**: Captures inputs (arguments) and outputs (return values) to snapshot.
  - **Error Serialization**: On failure, captures the full stack trace and any custom error properties.
  - **Telemetry**: Emits `NODE_STARTED`, `NODE_COMPLETED` (with result), or `NODE_FAILED` (with error details).

### C. The VS Code Extension (The Bridge)

- **WebSocket Hub**: Listens for incoming telemetry.
- **AST Scanner**: Uses `@typescript-eslint/typescript-estree` to scan the workspace for `async` functions and declarations to generate "Ghost Paths." (Instead of looking for manual `evergreen.step` calls, it maps the actual function graph).
- **Deep Linking**: Opens the exact file/line when triggered by the UI.

### D. The ReactFlow Webview (The UI)

The Evergreen Trace webview is a React + ReactFlow application that renders both static “ghost” paths and live runtime traces, and exposes a rich context inspector for each node.

- **Graph Layout**
  - Uses a directed graph layout (e.g. `dagre`) to arrange nodes in a tree-like, top-to-bottom structure.
  - Nodes represent instrumented functions, edges represent possible or actual call relationships.
- **Ghost Nodes (Potential Paths)**
  - Ghost nodes are derived from **static metadata injected by the auto-instrumentation compiler plugin** (e.g. the `children` array passed into `evergreen.__autoStep`), and optionally from other static analysis sources.
  - These nodes:
    - Represent functions that _could_ be called from a given parent function.
    - Are rendered with muted styling (e.g. opacity ~0.3, dashed borders) to distinguish them from live nodes.
  - Ghost edges are dashed, semi-transparent connections between a parent function and its potential children.
- **Active Dyes (Live Execution)**
  - Runtime telemetry from the SDK (`NODE_STARTED`, `NODE_COMPLETED`, `NODE_FAILED`) is streamed into the webview over a WebSocket.
  - On `NODE_STARTED`:
    - The corresponding node becomes “active” (e.g. bright border, high opacity).
    - The edge from the previous step to the current node is animated to indicate in-flight execution.
  - On `NODE_COMPLETED`:
    - The node style is updated to a solid, stable state (e.g. blue/neutral, non-animated edge).
  - On `NODE_FAILED`:
    - The node is rendered with error styling (e.g. red background or border), and remains visually flagged.
- **Node Selection & Deep Linking**
  - Clicking a node in ReactFlow:
    - Sets a **selected node** in the UI state.
    - Sends a `jumpToCode` message back to the VS Code extension with `{ file, line }` so the editor opens the exact location and decorates that line.
- **The Context Inspector**
  - When a node is selected, a context panel (e.g. a right-hand side drawer) is shown with:
    - **Name & Location**
      - Function name and source location (`file:line`).
      - A visual badge indicating whether the function is async or sync (e.g. using a `__not_async` flag).
    - **Execution Status & Timing**
      - Current status (`PENDING`, `SUCCESS`, `FAILED`).
      - Duration and timestamps from the telemetry `context`.
    - **Input/Output JSON**
      - A pretty-printed view of the `context.input` and `context.output` fields emitted by the SDK, showing how data flowed through this step.
    - **API Call Metadata (Optional)**
      - A list of inferred outbound calls (e.g. `fetch("/users/:id")`, `get("/orders")`), derived from static analysis metadata (such as the `apiCalls` array injected by the compiler plugin).
    - **Error Console**
      - For failed nodes, a color-coded error section showing the serialized error (name, message) and stack trace from the telemetry payload.
- **Clear / Reset**
  - The UI listens for a `CLEAR` command from the extension (or SDK) to:
    - Reset dynamic trace state (nodes/edges for the current run).
    - Optionally retain ghost nodes so the static architecture remains visible between runs.

## 3. Communication Protocols (JSON)

### Updated Telemetry Payload

```json
{
  "event": "NODE_COMPLETED",
  "jobId": "uuid-123",
  "stepName": "ProcessData",
  "context": {
    "input": [{ "width": 1024, "format": "png" }],
    "output": { "newWidth": 800, "size": "142kb" },
    "duration": 450
  },
  "location": { "file": "/src/worker.ts", "line": 42 },
  "timestamp": 1700000000
}
```

## 4. Implementation Requirements

### 1. The Compiler Plugin

Develop a simple Babel or Vite plugin that targets `async` functions and rewrites them. For example, `async function processData(data) { ... }` becomes `async function processData(data) { return evergreen.__autoStep("processData", { file: "...", line: 42 }, async () => { ... }); }`.

### 2. Data Sanitization (SDK)

The SDK must implement a depth limit for JSON snapshots to avoid crashing the WebSocket with massive circular objects.

### 3. Node Selection State (UI)

- Use ReactFlow's `onNodeClick` to set a `selectedNode` in the local state.
- If `selectedNode` is present, render a sliding panel from the right of the canvas containing the context data.

### 4. Static Analysis Logic (AST)

- Trigger scan on extension activation and `onDidSaveTextDocument`.

## 5. Definition of Done

- [ ] Developer configures the Evergreen Compiler Plugin in their build setup.
- [ ] Developer writes normal, unwrapped `async` functions.
- [ ] Ghost nodes representing these functions appear in VS Code.
- [ ] Nodes turn solid blue on execution as telemetry is automatically fired.
- [ ] Clicking the node reveals the exact data payload and/or error stack that occurred at that step.
- [ ] Clicking "Open Code" navigates the editor to the corresponding file.
