#### **1. Data Model**

- **Telemetry → UI model (**`TraceStep`**)**
  Each telemetry event from the SDK (`NODE_STARTED`, `NODE_COMPLETED`, `NODE_FAILED`) is normalized into a `TraceStep`:
  interface ApiCallMeta {
  callee: string;
  arg0?: string; *// e.g. URL or path*
  }
  interface TraceStep {
  jobId: string;
  stepName: string;
  status: "PENDING" | "SUCCESS" | "FAILED" | "GHOST";
  payload?: any; *// raw JSON payload from SDK*
  location: { file: string; line: number };
  duration?: number;
  previousStep?: string;
  children?: string[];
  context?: {
  input?: any;
  output?: any;
  error?: any;
  duration?: number;
  };
  apiCalls?: ApiCallMeta[];
  __not_async?: boolean;
  timestamp?: number;
  }
- **Ghost node payload (static/dynamic)**
  interface GhostNodePayload {
  stepName: string;
  location: { file: string; line: number };
  expectedParent?: string; *// optional, if a static graph provides parent info*
  }

#### **2. State Management (Zustand Store)**

- **State**
  interface TraceStore {
  nodes: Node[];
  edges: Edge[];
  clearTrace: () => void;
  setGhostNodes: (ghosts: GhostNodePayload[]) => void;
  addTraceStep: (step: TraceStep) => void;
  }
- `clearTrace` **implementation**
  - When invoked (e.g. on `CLEAR` telemetry):
    - Remove all dynamic edges.
    - Remove all non-ghost nodes.
    - Keep nodes where `data.status === "GHOST"` so the static/dynamic overlay remains.
- `setGhostNodes` **implementation**
  - For each `GhostNodePayload`:
    - If node with `id = stepName` does not exist:
      - Create a `Node` with:
        - `data.status = "GHOST"`.
        - Muted style (opacity, dashed border).
        - Initial grid position (or pass through to layout step).
    - Do **not** overwrite existing live nodes with the same ID.
  - After merging, pass `nodes` + existing `edges` into a layout function (see Section 3).
- `addTraceStep` **implementation**
  - Compute `newNodeId = step.stepName || step.jobId`.
  - Find existing node with that ID (if any).
  - **Status-update rule**:
    - If existing node has `status` in `{ "SUCCESS", "FAILED" }` and the new step is `PENDING`, **do not downgrade** the status back to `PENDING`, but still:
      - Use the new step to attach `children` and `apiCalls` (to spawn ghost nodes and enrich context).
  - Node construction:
    - Preserve `position` from existing node; otherwise assign a default position (which will be replaced by layout).
    - Set `data`:
      - `label: step.stepName`
      - `status: step.status`
      - `location: step.location`
      - `payload: step.payload`
      - `context: step.context`
      - `apiCalls: step.apiCalls`
      - `__not_async: step.__not_async`
  - Edge construction:
    - If `step.previousStep` exists:
      - Edge ID: `e-${previousStep}-${stepName}`.
      - Source: `previousStep`, target: `stepName`.
      - For `PENDING`: `animated: true`, bright stroke; for other states: disable animation.
      - Upsert the edge (replace on same ID).
  - Ghost children:
    - If `step.children` is present:
      - For each `childName`:
        - Create a `GHOST` node (if it doesn’t exist):
          - Muted styling, default position under parent (exact parent/child geometry doesn’t matter because layout will recalculate).
        - Create a dashed ghost edge from parent (`stepName`) to child.
  - Finally, call layout (Section 3) to obtain updated `nodes` and `edges`.

#### **3. Graph Layout (Tree-like Hierarchy)**

- Use `dagre` to compute layout:
  - Maintain a `dagreGraph` with:
    - Rank direction `TB` (top-to-bottom) or `LR` (left-to-right).
    - Node size approximations (e.g. width 200, height 80).
  - On each state change (after merging nodes/edges):
    1. For every node ID, call `graph.setNode(id, { width, height })`.
    2. For every edge, call `graph.setEdge(source, target)`.
    3. Run `dagre.layout(graph)`.
    4. Map dagre positions into ReactFlow nodes:
      - `node.position = { x: dagreNode.x - width / 2, y: dagreNode.y - height / 2 }`.
      - `node.sourcePosition` / `node.targetPosition` set according to orientation.
  - Return the new `nodes` and `edges` from the store helpers.

#### **4. ReactFlow Integration**

- `Flow` **Component**
  - Fetch `nodes`, `edges`, `addTraceStep`, `setGhostNodes` from the store.
  - Get `fitView` from `useReactFlow`.
- **Auto-fit**
  - `useEffect` on `[nodes]`:
    - When `nodes.length > 0`, schedule `fitView` with a small timeout (e.g. 50 ms) so ReactFlow has rendered DOM nodes before fitting.
- **ReactFlow component**
  <ReactFlow
  nodes={nodes}
  edges={edges}
  onNodeClick={onNodeClick}
  >
  <Background />
  <Controls />
  </ReactFlow>

#### **5. VS Code Webview Messaging**

- **Inbound (from extension)**
  - In `useEffect`:
    const handleMessage = (event: MessageEvent) => {
    const traceData = event.data;
    if (traceData?.type === "CLEAR") {
    useStore.getState().clearTrace();
    return;
    }
    if (traceData?.type === "GHOST_NODES") {
    setGhostNodes(traceData.nodes as GhostNodePayload[]);
    return;
    }
    if (traceData?.status) {
    addTraceStep(traceData as TraceStep);
    }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
- **Outbound (to extension)**
  - On node click:
    const onNodeClick = (event: React.MouseEvent, node: any) => {
    const vscode = (window as any).vscode;
    if (vscode && node.data?.location) {
    vscode.postMessage({
    command: "jumpToCode",
    location: node.data.location,
    });
    }
    setSelectedNodeId(node.id);
    };

#### **6. Context Inspector UI**

- **State**
  - `const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);`
  - `const selectedNode = nodes.find(n => n.id === selectedNodeId);`
  - `const selectedData = selectedNode?.data || {};`
- **Panel Content**
  - Display:
    - Name + sync badge (from `__not_async`).
    - Location (`file:line`).
    - Status.
    - API Calls:
      - Loop over `selectedData.apiCalls`.
    - Context:
      - Pretty-print `selectedData.context` (input/output/duration).
    - Raw Payload:
      - Pretty-print `selectedData.payload`.
- **Layout**
  - Left: graph; right: inspector:
    <div style={{ display: "flex", flexDirection: "row", height: "100vh" }}>
    <div style={{ flex: 3, position: "relative" }}>
    {*/* ReactFlow + debug overlay */*}
    </div>
    <div style={{ flex: 2, borderLeft: "1px solid #333", overflow: "auto" }}>
    {*/* Node details as described above */*}
    </div>
    </div>

#### **7. Visual Design Rules**

- **Ghost nodes**
  - `opacity: 0.3`
  - `borderStyle: "dashed"`
  - `borderWidth: "2px"`
- **Active nodes**
  - Default: neutral background, solid border.
  - `FAILED`: red-tinted background or border.
  - Maintain a cursor pointer everywhere so nodes feel interactive.
- **Edges**
  - Live (PENDING): bright color (e.g. yellow) and drop shadow.
  - Ghost: dashed stroke, muted opacity.

#### **8. Definition of Done (for D)**

- Running the instrumented backend produces:
  - A tree-like ReactFlow diagram where:
    - All relevant functions appear as nodes.
    - Ghost children appear based on `children` metadata.
    - Edges reflect actual or potential control flow.
- Nodes visually update on telemetry:
  - Pending → success/failure with appropriate styling.
- Clicking any node:
  - Scrolls VS Code to the corresponding file and line.
  - Opens the Context Inspector with:
    - Input/output/duration.
    - Error info for failures.
    - API calls where inferred.
- The CLEAR command resets live trace state while optionally preserving ghost nodes.

