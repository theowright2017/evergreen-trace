### **Overview**

**Goal**: Replace the heavy build-time Babel setup with a **runtime pre-loader** that transparently instruments user code, preserves full traceability (file/line), and requires **zero config** from the user beyond `--require evergreen-trace/register`.

**User Experience**:  
They run their app like this (or via a small CLI wrapper):

node --require evergreen-trace/register app.js

*# or*

evergreen-trace run app.js

Everything else (transpilation, instrumentation, caching, and AsyncLocalStorage-based context) is handled by Evergreen.

---

### **Phase 1 – Loader Hook & Entry Point (**`register.js`**)**

**Objective**: Intercept Node’s module compilation so we can transform source code on the fly, without a build step.

1. **Create the entry point module**
  - File: `register.js` (published by `evergreen-trace`).
  - This file will be used via `node --require evergreen-trace/register`.
2. **Capture the original compiler**
  - Use the built-in `module` system:
    - `const Module = require('module');`
    - `const originalCompile = Module.prototype._compile;`
  - Define a named hook function for debuggability:
    - `function evergreenCompileHook(content, filename) { ... }`
3. **Install the hook**
  - Override:
    Module.prototype._compile = function evergreenCompileHook(content, filename) {
    *// decide whether to instrument*
    *// maybe transform code*
    *// then call originalCompile*
    };
  - Always call `originalCompile` at the end:
    - `return originalCompile.call(this, transformedOrOriginalContent, filename);`
4. **Guardrails in the hook**
  - Before doing any heavy work:
    - **Skip** `node_modules`:
      - If `filename.includes('node_modules')`, call `originalCompile` with original content.
    - **Skip internal Node files**:
      - For example, if `filename` starts with `internal/` or matches `process.execPath` related internals.
    - **Skip non-JS files**:
      - Only process `.js` (and possibly `.cjs` / `.mjs` where appropriate).
    - **Apply configuration-based ignore rules** (see Phase 4) before transformation.
5. **Error handling**
  - If the instrumentation or transform throws:
    - Log a concise warning (`Evergreen Trace: failed to instrument <filename>, using original code`).
    - Fallback to `originalCompile` with unmodified `content` so the app still runs.
6. **Future-proofing note (ESM)**
  - **MVP scope**: CommonJS only via `_compile`.
  - **Planned extension**: Add an ESM loader file (e.g. `loader.mjs`) using `--experimental-loader evergreen-trace/loader.mjs` with `load/transformSource` for ESM projects (`type: "module"`, `.mjs`).
  - This is tracked as a follow-on milestone, not part of the initial MVP.

---

### **Phase 2 – On-the-Fly Transpilation & Caching**

**Objective**: Integrate the existing AST (Babel) function-wrapping logic into the hook and make it fast via a persistent cache.

#### **2.1 Integrate the AST transformation**

1. **Re-use existing logic**
  - Use the existing Babel/AST pipeline that currently runs in a build step.
  - Implementation options:
    - Use `@babel/core`’s `transformSync(content, { filename, plugins: [tracePlugin] })`, where `tracePlugin` is the current function-wrapping plugin.
    - Or directly use the low-level stack (`@babel/parser`, `@babel/traverse`, `@babel/generator`) if already implemented that way.
2. **API contract of the transform**
  - The transform function should be something like:
    function instrumentSource(content: string, filename: string, config: EvergreenConfig): {
    code: string;
    map: RawSourceMap; *// source map object*
    }
  - It must:
    - Accept raw source and filename.
    - Use filename in parser/generator so positions and source maps are correct.
    - Inject function wrappers with metadata (original file, line, column).
    - Return both transformed `code` and `map`.
3. **Restrict scope of transformation**
  - Only call `instrumentSource` if:
    - The file is **not** in `node_modules`.
    - The file is **not** ignored by config (Phase 4).
    - The extension is `.js` (and possibly `.cjs`, `.mjs` if desired).
    - Optionally (later optimization): the file contains patterns that suggest it has instrumentable code (e.g. `function`, `=>`) to skip trivial files.

#### **2.2 Add a persistent cache (**`.evergreen-cache`**)**

**Goal**: Avoid re-transforming unchanged files to keep startup and reload fast.

1. **Cache directory**
  - Location: project root (auto-detected) or current working directory’s `.evergreen-cache`.
  - Structure:
    - `.evergreen-cache/`
      - `index.json` – mapping from cache keys to cache file paths.
      - `*.json` or `*.jsmap` – per-file cache entries containing `code` and `map`.
2. **Cache key design**
  - Key should uniquely represent:
    - `filename` (absolute path).
    - File content fingerprint:
      - Preferred: hash of `content` (e.g., SHA-1, SHA-256, or a fast hash).
    - Evergreen “transform version”:
      - E.g. `evergreenVersion` and/or `tracePluginVersion`.
    - Relevant config:
      - Hash of the parts of the Evergreen config that affect code generation.
  - Example conceptual key:
    type CacheKey = {
    filename: string;
    contentHash: string;
    configHash: string;   *// includes plugin + version*
    };
  - `index.json` can store these keys serialized and map them to a cache file name.
3. **Cache read path in** `_compile`
  - Steps inside `evergreenCompileHook`:
    1. Read `content`.
    2. Compute `contentHash`.
    3. Build `cacheKey` from `filename`, `contentHash`, and `configHash`.
    4. Look up `cacheKey` in `index.json`.
    5. If found:
      - Load `code` (and `map`) from its cache file.
      - Optionally verify minimal sanity (e.g. version).
      - Proceed to apply source map comment (see Phase 3) and call `originalCompile`.
    6. If not found:
      - Call `instrumentSource(content, filename, config)`.
      - Persist `{ code, map }` to a new cache file.
      - Update `index.json` with the new key → file mapping.
      - Use transformed `code` for compilation.
4. **Cache write path**
  - For each new transform:
    - Generate a deterministic cache file name (e.g. based on hash).
    - Write:
      {
      "code": "...",
      "map": { ... },
      "meta": {
      "evergreenVersion": "...",
      "configHash": "...",
      "createdAt": "..."
      }
      }
    - Update `index.json` atomically (best-effort – MVP can be simplistic, later we can harden).
5. **Failure behavior**
  - If cache read/write fails:
    - Log a non-fatal warning.
    - Proceed using fresh transformation without cache (never break the app).

---

### **Phase 3 – Path Mapping & Source Maps (Jump-to-Code Friendly)**

**Objective**: Ensure all trace metadata (file/line) and debugging experience map back to the original source.

#### **3.1 Generating source maps in the transform**

1. **Configure generator to emit source maps**
  - Whether using Babel or other tools, always produce:
    - `code` – final transformed JS.
    - `map` – source map from transformed code back to original.
2. **Source map correctness requirements**
  - `map.file` should correspond to the transformed filename.
  - `map.sources` should contain the original source path (preferably absolute or project-root-relative in a consistent way).
  - Use original AST node positions (`node.loc`) for mapping; do not guess.

#### **3.2 Attaching source maps in the loader**

1. **Inline source map**
  - After transformation (or cache load), inject an inline source map comment at the end of `code`:
    const sourceMapComment =
    '//# sourceMappingURL=data:application/json;base64,' +
    Buffer.from(JSON.stringify(map), 'utf8').toString('base64');
    const codeWithMap = code + '\n' + sourceMapComment + '\n';
  - Pass `codeWithMap` into `originalCompile.call(this, codeWithMap, filename);`.
2. **Effect**
  - Debuggers and tooling that understand source maps will:
    - Map stack traces back to the original file and line.
    - Allow “Jump to Code” from UI to open the original source file at the correct location.

#### **3.3 Trace metadata (Evergreen’s own file/line/column)**

1. **Capture positions from the original AST**
  - In the Babel/AST plugin that wraps functions:
    - Use `path.node.loc.start` (line/column) from the **original** code to annotate wrappers.
  - Store metadata like:
    {
      file: originalFilePath,
      line: originalStartLine,
      column: originalStartColumn
    }
  - Pass this metadata into your instrumentation wrapper (e.g. `wrap(fn, meta)`).
2. **Use original file paths**
  - The file path used in trace metadata should be:
    - The original file path seen at parse time (same as `filename` passed to the transform).
  - This way, “Jump to Code” in the Evergreen UI:
    - Uses the original path and original line/column directly.
    - Does not need to know about transformed locations at all.

---

### **Phase 4 – Selective Instrumentation (Ignore / Include Rules)**

**Objective**: Avoid over-tracing and maintain performance and signal quality by allowing users (and defaults) to control which files are instrumented.

1. **Configuration source**
  - Config can be loaded from:
    - A project-level file: `.evergreen-trace.json` or `evergreen.trace.config.js`.
    - Environment variables: `EVERGREEN_TRACE_IGNORE`, `EVERGREEN_TRACE_INCLUDE`.
  - Define a **clear precedence**:
    - Env vars override config file for quick tweaks.
    - If nothing set, fallback to sane defaults.
2. **Config shape (conceptual)**
  - Example JSON shape:
    {
    "ignore": [
    "node_modules/**",
    "dist/**",
    "coverage/**",
    "**/*.test.js"
    ],
    "include": [
    "src/**"
    ]
    }
  - `include` optional; if omitted, default to “everything except `node_modules` and internal Node”.
3. **Matching engine**
  - Use a glob matching library (e.g. `micromatch` / `minimatch`).
  - Resolve project root and compute:
    - Absolute file path → project-root-relative path for glob matching.
  - In `_compile`, early on:
    if (shouldIgnore(filename, config)) {
    return originalCompile.call(this, content, filename);
    }
  - `shouldIgnore` logic:
    - If matches any `ignore` pattern → skip instrumentation.
    - If `include` exists:
      - Only instrument if matches at least one `include` pattern.
4. **Performance**
  - Cache resolved config & compiled glob matchers.
  - Avoid re-reading config file per module; load once in `register.js`.

---

### **Phase 5 – Runtime Context Integration (AsyncLocalStorage “Dye”)**

**Objective**: Make sure the jobId (“Dye”) propagates through all wrapped functions across async boundaries.

1. **AsyncLocalStorage setup**
  - In a shared module (e.g. `context.js`):
    - Create a single `AsyncLocalStorage` instance.
    - Export helpers:
      - `runWithJob(jobId, fn)` – starts a context.
      - `getCurrentContext()` – reads from `asyncLocalStorage.getStore()`.
2. **Entry point integration**
  - At integration boundaries (e.g., Express middleware, message handlers, CLI invocations):
    - Wrap the request/operation handler using:
      asyncLocalStorage.run({ jobId }, () => handler(req, res));
  - Each trace has a uniquely assigned `jobId` stored in the ALS store.
3. **Instrumentation wrapper behavior**
  - The code injected by the AST transform around functions should:
    - Read current context:
      const store = asyncLocalStorage.getStore();
      if (!store || !store.jobId) {
      *// optional: early exit (no active trace)*
      } else {
      *// use store.jobId to associate spans/records*
      }
    - Emit trace events (spans, function calls, arguments, etc.) tagged with `jobId` and the original file/line metadata from Phase 3.3.
4. **Separation of concerns**
  - The loader (`register.js`) is responsible for:
    - Installing the hook.
    - Integrating the transformer and cache.
    - Ensuring instrumented code is used.
  - The ALS + wrapper logic is responsible for:
    - Managing and propagating `jobId`.
    - Deciding which calls are part of which trace.

---

### **Phase 6 – UX & Integration Details**

**Objective**: Make the system easy to adopt and robust in real-world environments.

1. **Official CLI / entrypoint options**
  - Support:
    - `node --require evergreen-trace/register app.js`
    - `evergreen-trace run app.js` (thin CLI that resolves and passes `--require` internally).
  - Document how to use with:
    - Node directly.
    - npm scripts (`"start": "node --require evergreen-trace/register app.js"`).
    - PM2 / nodemon (adding `--require`).
2. **Interoperability with other tools**
  - Avoid clobbering:
    - If other tools use `Module.prototype._compile`, respect the existing `originalCompile` chain.
  - If other loaders (e.g. `ts-node`) are in play:
    - Instrument the JS that they ultimately compile, not the original TS.
    - Detect `.ts` files and either:
      - Skip (if you trust ts-node to re-hook), or
      - Treat them as JS **after** ts-node has done its part (implementation detail to investigate separately).
3. **Logging & diagnostics**
  - On startup (in `register.js`), log a single concise line:
    - E.g. `🌲 Evergreen Trace: Active (Total Visibility Mode)`.
  - Optionally expose a debug mode:
    - `EVERGREEN_TRACE_DEBUG=1` to log when files are:
      - Instrumented.
      - Loaded from cache.
      - Skipped by ignore rules.
4. **Failure modes**
  - Rule: **Never prevent the user’s app from running** due to Evergreen’s instrumentation.
  - If transform, cache, or config reading fails:
    - Log a warning.
    - Fall back to `originalCompile` with unmodified content.

---

### **Summary**

This plan:

- **Replaces the heavy build step** with a **runtime pre-loader** that intercepts module compilation via `Module.prototype._compile`.
- **Integrates your existing Babel/AST logic** into this hook with a **persistent cache** (`.evergreen-cache`) keyed by file content and config.
- **Preserves accurate file/line metadata** using source maps and by storing original AST locations in trace metadata, so **VS Code “Jump to Code” continues to work**.
- **Adds selective instrumentation** via configurable include/ignore patterns to control scope and performance.
- **Ties everything together with AsyncLocalStorage**, so the “Dye” (`jobId`) flows through all wrapped functions in real time.

You can treat this as the **official implementation blueprint** for the simplified, zero-config “Invisible Babel” version of Evergreen Trace.