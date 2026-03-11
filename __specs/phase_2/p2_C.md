Currently, your src/extension.ts handles the WebSocket hub and deep linking, but it relies entirely on live telemetry. To build the "Ghost Paths," we need to statically analyze the workspace to find async functions before the code even runs.

### **Step 1: Install Dependencies**

We need an AST parser capable of handling TypeScript and modern JavaScript.

- Run npm install @typescript-eslint/typescript-estree in the root of the project.

- *Note: We don't need a separate file traversal library since we can use the native vscode.workspace.findFiles API.*

### **Step 2: Create the AST Scanner (src/astScanner.ts)**

Create a new module to encapsulate the static analysis logic.

1. **The Parsing Logic:**

- Import parse from @typescript-eslint/typescript-estree.

- Write a scanFile(fileUri, fileContent) function.

- It will call parse(fileContent, { loc: true, range: true }) to generate an AST.

- **Important:** Wrap the parser in a try/catch. As developers type and save, they will frequently save files with syntax errors. The scanner must silently ignore parsing failures to avoid spamming the editor with errors.

1. **The AST Walker:**

- Write a recursive function to walk the AST nodes.

- Look for nodes where node.async === true. Specifically target:

- FunctionDeclaration (async function foo() {})

- ArrowFunctionExpression (const foo = async () => {})

- FunctionExpression (const foo = async function() {})

- Extract the function name (similar to how we did it in the Babel plugin) and the location (node.loc.start.line).

1. **State Management:**

- The scanner should maintain an internal registry (e.g., Map<string, GhostNode[]>) mapping file paths to their discovered async functions.

- A GhostNode interface should look like: { stepName: string, location: { file: string, line: number } }.

### **Step 3: Integrate Scanner into the Extension Lifecycle (src/extension.ts)**

We need to trigger this scanner at specific times and send the results to the Webview.

1. **Workspace Initialization (Activation):**

- In the activate function, use vscode.workspace.findFiles('**/*.{ts,js}', '**/node_modules/**') to get all source files in the project.

- Loop through these files, read their content, and feed them into the AstScanner.

- Once complete, compile all found Ghost Nodes into a single array.

1. **File Watcher (Live Updates):**

- Register a listener using vscode.workspace.onDidSaveTextDocument(async (document) => { ... }).

- If the saved document is a .ts or .js file, run it through scanFile.

- Update the internal registry for that specific file and re-compile the full list of Ghost Nodes.

1. **Webview Communication:**

- Create a new payload type to send to the Webview:
       {
         "type": "GHOST_NODES",
         "nodes": [
           { "stepName": "processData", "location": { "file": "/src/worker.ts", "line": 42 } }
         ]
       }

- Use provider.postMessage(payload) to send this data upon initialization and every time a file is saved.

### **Step 4: Webview UI Handling (Connecting Part C to Part D)**

While technically Part D, the webview must be updated to listen for this new event so you can verify Part C works.

- Update webview-ui/src/App.tsx (or wherever your message listener is) to handle if (message.type === 'GHOST_NODES').

- Store these nodes in a separate state array (e.g., ghostNodes).

- Render them on the ReactFlow canvas using a distinct visual style (e.g., muted colors, opacity: 0.3, dashed borders) to represent potential execution paths.

- When live telemetry comes in (NODE_STARTED), the UI will match the telemetry to a Ghost Node and upgrade it to an "Active" node.

