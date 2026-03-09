### Step 1: Initialize the React Sub-Project within the Extension

Unlike standard React apps, rendering React inside a VS Code Webview requires bundling the React code into a single, static JavaScript file that the Webview can load securely.

**Scaffold the UI Directory:**

- Create a `webview-ui` folder inside the project root to house the React application.
- Initialize a `package.json` specifically for this folder (`cd webview-ui && npm init -y`).

**Install Dependencies:**

- Install core dependencies: `npm install react react-dom reactflow zustand`.
- Install build tools: `npm install -D vite @vitejs/plugin-react typescript @types/react @types/react-dom`.

**Configure Vite:**

- Create a `vite.config.ts` in the `webview-ui` folder.
- Configure Vite to output a single, non-hashed file (e.g., `build/assets/index.js`) so the VS Code extension host can reliably load it without guessing filenames.
- Set `build.rollupOptions.output.entryFileNames = "assets/[name].js"`.

### Step 2: Establish the ReactFlow Foundation

Now we need to set up the basic React application and render an empty ReactFlow canvas.

**Create the Entry Point:**

- Create `webview-ui/src/index.tsx` to mount the React app to the DOM using `createRoot`.

**Implement the Base Dashboard (`App.tsx`):**

- Import `ReactFlow`, `Background`, and `Controls` from `reactflow`.
- Ensure you import the necessary CSS: `import 'reactflow/dist/style.css'`.
- Render a `<ReactFlow>` component that takes `nodes` and `edges` arrays as props.
- Set a fixed height for the container (e.g., `height: 100vh; width: 100vw;`) so the canvas fills the sidebar.

### Step 3: Implement Zustand State Management

To handle incoming "Trace Step" telemetry cleanly and decouple VS Code message parsing from our React components, we will use a Zustand store. This will manage the Directed Acyclic Graph (DAG) state dynamically.

**Create the Store (`store.ts`):**

- Import `create` from `zustand`.
- Define an interface for the store containing `nodes`, `edges`, and an `addTraceStep` action.
- Initialize the Zustand store with empty `nodes` and `edges` arrays.

**Create the Layout Logic ("Linear-Growth"):**

- Inside the `addTraceStep` action, convert a `TraceStep` object into a ReactFlow `Node`.
- **Dynamic X/Y Positioning:** Since the spec calls for a "Linear-Growth" layout, increment the `x` and `y` coordinates dynamically based on the number of existing nodes (e.g., `x: get().nodes.length * 200`, `y: get().nodes.length * 100`).

**Manage Nodes and Edges in Store:**

- **Add Nodes:** Push a new node to the state's `nodes` array. If `status === 'FAILED'`, set the node's background color to `#fee2e2`.
- **Add Edges:** If the `traceData` includes a `previousStep`, create an edge object linking `previousStep` (source) to the new `stepName` or `jobId` (target).
- **HCI Elements:** If the `status === 'PENDING'`, set `animated: true` on the created edge, and apply a CSS box-shadow glow to the target node.

**Setup the Event Listener (`App.tsx`):**

- In `App.tsx`, use a `useEffect` hook to listen for VS Code messages.
- When a message arrives, call the `addTraceStep` action from the Zustand store:
  ```javascript
  window.addEventListener("message", (event) => {
    const traceData = event.data;
    useStore.getState().addTraceStep(traceData);
  });
  ```

### Step 4: Implement "Auto-fit" Behavior

As the graph grows, nodes will eventually spill off the screen. We need ReactFlow to automatically center and zoom to fit the current graph.

**Integrate `useReactFlow` hook:**

- Wrap your `<ReactFlow>` component inside a `<ReactFlowProvider>`.
- Use the `useReactFlow` hook to gain access to the `fitView` method.

**Trigger `fitView` on updates:**

- Add a `useEffect` that watches the `nodes` array.
- Whenever the `nodes` array changes, call `fitView({ padding: 0.2, duration: 800 })` so the viewport gracefully pans out to show the newly added nodes.

### Step 5: Update the Extension Host (`extension.ts`)

Finally, update the Webview Provider to serve the bundled React application instead of the raw HTML waiting screen.

**Link the Bundle:**

- In `resolveWebviewView`, read the compiled output from `webview-ui/build/assets/index.js` using `vscode.Uri.joinPath`.
- Generate a proper VS Code Webview URI using `webviewView.webview.asWebviewUri`.

**Update the HTML Shell:**

- Modify `_getHtmlForWebview()` to return a simple `<body><div id="root"></div></body>` along with a `<script>` tag pointing to the bundled React script URI.

---

---

---

# Logs

Here is a step-by-step breakdown of exactly what I did:

1. Created the React Sub-Project (webview-ui)
   Created a nested webview-ui folder inside your project.
   Created package.json to handle dependencies for React, ReactFlow, and Zustand.
   Set up Vite (vite.config.ts) and configured it specifically to compile the entire React app into predictable, non-hashed filenames (build/assets/index.js and build/assets/index.css). This makes it easy for the VS Code extension host to statically load the files without guessing long chunk names.
   Configured a basic tsconfig.json tailored for a Vite React application.
2. Scaffolded the React App
   index.html & src/index.tsx: Bootstraps the application and hooks it into the DOM.
   src/store.ts (Zustand): I built a robust useStore store to handle incoming TraceStep messages.
   Automatically translates your backend payload into ReactFlow Node and Edge objects.
   Implements the "Linear-Growth" algorithm (e.g. dynamically positioning nodes via x: nodes.length \* 200).
   Sets up the custom HCI states mentioned in your spec (e.g. failing nodes become red, pending edges gain a yellow glow).
   src/App.tsx (ReactFlow):
   Listens to window.addEventListener('message') and pipes the telemetry straight into the Zustand store.
   Sets up the main <ReactFlow> canvas.
   Implements the "Auto-fit" behavior using the useReactFlow() hook so the view automatically pans out as the pipeline grows.
3. Updated the Extension Host (src/extension.ts)
   Replaced the simple "waiting text" HTML with a robust setup that reads the index.js and index.css directly from the newly created webview-ui/build/ directory using the safe asWebviewUri API.

---

I've implemented the fixes!
Here's exactly what I just did:

1. Updated the Zustand Store: Added a clearTrace() function inside store.ts that safely resets both the nodes and edges arrays back to empty.
2. Updated the ReactFlow App: Modified App.tsx to intercept any messages containing { type: 'CLEAR' } and trigger the new clearTrace() function. Also wrapped the fitView() call in a setTimeout so React has time to render the new nodes to the DOM before calculating the bounding box zoom.
3. Updated the Mock Backend: Added ws.send(JSON.stringify({ type: 'CLEAR' })); right as the connection opens in mock-backend.js, ensuring it wipes the canvas clean before sending new data.
4. Rebuilt the UI: Triggered npm run build inside webview-ui so these fixes are compiled into the final extension bundle.
