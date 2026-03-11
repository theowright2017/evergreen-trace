# A. The Backend SDK (`evergreen-sdk.ts`)

### Step 1: SDK Project Setup & Configuration

The SDK needs to be an independent, importable module (or npm package) that Node.js applications can use to send telemetry.

**Scaffold the SDK:**

- Create a new directory for the SDK (e.g., `packages/evergreen-sdk` or simply an `sdk` folder if using a basic structure).
- Initialize a `package.json` (`npm init -y`) and install dependencies: `npm install ws` and `npm install -D typescript @types/ws @types/node`.
- Configure `tsconfig.json` to compile to CommonJS/ESM so it can be easily imported by standard Node.js backends.

### Step 2: Establish `AsyncLocalStorage` (The Context Manager)

To avoid manual "prop drilling" of the `jobId` through every function call, we will use Node's native `AsyncLocalStorage`.

**Create the Storage Context:**

- Import `AsyncLocalStorage` from `node:async_hooks`.
- Define a strongly-typed context interface:
  ```typescript
  interface EvergreenContext {
    jobId: string;
    previousStep?: string;
  }
  ```
- Initialize the storage: `const traceStorage = new AsyncLocalStorage<EvergreenContext>();`

**Implement `evergreen.run(jobId, fn)`:**

- Create the entry-point method that initializes the context for a specific job.
- Inside `run`, call `traceStorage.run({ jobId }, fn)`. This guarantees that any asynchronous code executed inside `fn` will have access to this `jobId`.

### Step 3: Implement Telemetry Transport (WebSocket)

The SDK needs a non-blocking way to blast telemetry over to the VS Code Extension.

**The "Fire and Forget" WebSocket:**

- Establish a singleton WebSocket connection to `ws://localhost:3000` (the VS Code Extension hub).
- Implement a robust queuing or silent-fail mechanism. If the WebSocket is disconnected (e.g., the developer closed VS Code), the SDK should catch the error silently and never crash the main backend process.

**Data Sanitization (Depth Limiter):**

- Write a helper function `sanitizePayload(obj, maxDepth = 3)`.
- This function must parse inputs/outputs and safely stringify them, stripping out circular references and truncating massive nested objects so the WebSocket isn't overwhelmed.

### Step 4: Implement `evergreen.step(name, fn, options)`

This is the core wrapper that developers will use to trace their business logic.

**Context Extraction & Location Parsing:**

- Inside `step()`, retrieve the current context using `traceStorage.getStore()`. If no context exists, fallback gracefully (execute `fn` without tracing).
- Capture the location: Generate a throwaway error (`new Error().stack`), parse the 3rd line of the stack trace using a Regex, and extract the calling `file` and `line` number.

**Emit `NODE_STARTED`:**

- Send the initial telemetry payload via the WebSocket:
  ```json
  {
    "event": "NODE_STARTED",
    "jobId": "...",
    "stepName": "...",
    "location": "...",
    "timestamp": "..."
  }
  ```

**Execute the Wrapped Function:**

- Record `startTime = Date.now()`.
- Update the `AsyncLocalStorage` context to set `previousStep = name`, so nested steps know who called them (enabling the DAG edge mapping).
- Execute the developer's function `await fn()`.

**Emit Completion or Failure:**

- **If successful:** Calculate the duration. Sanitize the output/return value. Emit `NODE_COMPLETED` with the sanitized data context.
- **If failed (`catch` block):** Serialize the Error object (message, stack trace). Emit `NODE_FAILED`. Re-throw the error so the backend logic behaves normally.

---

---

---

# LOGS

### Step 1

1. Created the Workspace:
   Created a new packages/evergreen-sdk folder at the root of your project to act as the standalone Node.js telemetry package.
2. Configured the Project (package.json & tsconfig.json):

- Initialized the package with ws and standard TypeScript dependencies.
- Configured tsconfig.json to compile to a clean CommonJS/ESM format out to a dist/ directory so it's fully compatible with any Node.js environment.

3. Implemented the Core SDK (src/index.ts):

- AsyncLocalStorage: Configured a traceStorage context to pass the jobId across asynchronous operations invisibly.
- The Hub Connection: Implemented the singleton WebSocket (ws://localhost:3000) with a "fire and forget" logic that suppresses errors and guarantees zero-impact on business logic.
- The Depth Limiter: Implemented sanitizePayload(obj, maxDepth) to safely serialize complex recursive or large objects without crashing the telemetry pipeline.
  evergreen.run: Implemented the wrapper to initialize the global trace storage context for an incoming task.
- evergreen.step: Created the core interceptor! It handles extracting the location via Error().stack, records the process.hrtime.bigint() duration, establishes the DAG structure (previousStep), handles child scopes appropriately, and sends the NODE_STARTED, NODE_COMPLETED, and NODE_FAILED telemetry updates.

4. Compiled the Package:
   Ran npm run build so the dist/index.js is fully compiled and ready to be imported into any Node backend script.

////////

I have successfully tested the new SDK!
I created a dummy backend script at mock-backend/test-sdk.js that imports the newly compiled evergreen-sdk. It simulates a real backend worker job:

1. evergreen.run(jobId, ...) sets up the AsyncLocalStorage context.
2. The job calls three functions asynchronously: downloadData, processData, and saveToDatabase.
3. Inside each function, we wrapped the logic in evergreen.step(). Note that we didn't have to manually pass the jobId or the previousStep to these functions—the SDK handled the context tracking and DAG linking entirely invisibly via AsyncLocalStorage!
4. The saveToDatabase step intentionally throws an error to test the NODE_FAILED pipeline.
   The script runs beautifully without errors in the terminal!
