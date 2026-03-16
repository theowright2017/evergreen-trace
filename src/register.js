// register.js
"use strict";

const fs = require("fs");
const path = require("path");
const Module = require("module");

// -----------------------------------------------------------------------------
// 1. Project root detection
// -----------------------------------------------------------------------------

// For MVP we treat the CWD as the project root. Later you can walk up to find package.json.
const PROJECT_ROOT = process.cwd();

// -----------------------------------------------------------------------------
// 2. Config loading
// -----------------------------------------------------------------------------

/**
 * Shape of the in-memory Evergreen config.
 * ignore/include are arrays of glob strings (not yet compiled).
 */
function loadConfig() {
  const defaultConfig = {
    ignore: ["node_modules/**", "dist/**", "coverage/**"],
    include: [], // empty means "everything else"
  };

  let fileConfig = {};
  const configPath = path.join(PROJECT_ROOT, ".evergreen-trace.json");

  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        fileConfig = {
          ignore: Array.isArray(parsed.ignore) ? parsed.ignore : [],
          include: Array.isArray(parsed.include) ? parsed.include : [],
        };
      }
    }
  } catch (err) {
    // Fail-soft: just log and fall back to defaults.
    safeLogWarn("[Evergreen Trace] Failed to load .evergreen-trace.json:", err);
  }

  // Env overrides (comma-separated lists)
  const envIgnore =
    process.env.EVERGREEN_TRACE_IGNORE &&
    process.env.EVERGREEN_TRACE_IGNORE.split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const envInclude =
    process.env.EVERGREEN_TRACE_INCLUDE &&
    process.env.EVERGREEN_TRACE_INCLUDE.split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  return {
    ignore:
      envIgnore && envIgnore.length
        ? envIgnore
        : fileConfig.ignore || defaultConfig.ignore,
    include:
      envInclude && envInclude.length
        ? envInclude
        : fileConfig.include || defaultConfig.include,
  };
}

const CONFIG = loadConfig();
const DEBUG =
  process.env.EVERGREEN_TRACE_DEBUG === "1" ||
  process.env.EVERGREEN_TRACE_DEBUG === "true";

// -----------------------------------------------------------------------------
// 3. Logging helpers (fail-soft)
// -----------------------------------------------------------------------------

function safeLog(...args) {
  try {
    // eslint-disable-next-line no-console
    console.log(...args);
  } catch (_) {
    // ignore
  }
}

function safeLogWarn(...args) {
  try {
    // eslint-disable-next-line no-console
    console.warn(...args);
  } catch (_) {
    // ignore
  }
}

function debugLog(...args) {
  if (!DEBUG) return;
  safeLog("[Evergreen Trace DEBUG]", ...args);
}

// -----------------------------------------------------------------------------
// 4. Instrumentation decision stub (Phase 1)
// -----------------------------------------------------------------------------

/**
 * Decide whether this absolute filename should be instrumented.
 * Phase 1: only apply basic rules; glob-based include/ignore can be added later.
 */
function shouldInstrument(filename) {
  // Skip internal Node modules and non-absolute paths
  if (!path.isAbsolute(filename)) {
    debugLog("Skipping (non-absolute or internal):", filename);
    return false;
  }

  // Skip anything under node_modules
  const normalized = filename.split(path.sep).join(path.posix.sep);
  if (normalized.includes("/node_modules/")) {
    debugLog("Skipping (node_modules):", filename);
    return false;
  }

  // Extension filter: only .js and .cjs for Phase 1
  if (!filename.endsWith(".js") && !filename.endsWith(".cjs")) {
    debugLog("Skipping (extension):", filename);
    return false;
  }

  // Later: apply glob-based CONFIG.ignore / CONFIG.include here.
  // Phase 1: we rely on the coarse rules above.
  return true;
}

// -----------------------------------------------------------------------------
// 5. Transform stub (Phase 1)
// -----------------------------------------------------------------------------

/**
 * Phase 1 stub: returns content unmodified.
 * Phase 2 will replace this with real AST + cache logic.
 */
function transformWithEvergreenIfNeeded(content, filename, config) {
  void filename; // avoid lint warnings
  void config;
  // Later: integrate Babel/AST + cache and return transformed code.
  return content;
}

/**
 * Phase 1 stub: no source maps yet.
 * Phase 3 will append inline source map comments based on a map object.
 */
function attachSourceMapIfPresent(code /*, filename, maybeMap */) {
  return code;
}

// -----------------------------------------------------------------------------
// 6. Capture and wrap Module.prototype._compile
// -----------------------------------------------------------------------------

const originalCompile = Module.prototype._compile;

function evergreenCompileHook(content, filename) {
  // Early exit: if anything goes wrong, fall back to original behavior.
  try {
    if (!shouldInstrument(filename)) {
      return originalCompile.call(this, content, filename);
    }

    debugLog("Instrumenting file:", filename);

    // Phase 1: no-op transform; placeholder for Phase 2.
    const transformed = transformWithEvergreenIfNeeded(
      content,
      filename,
      CONFIG,
    );

    // Phase 1: no-op source map; placeholder for Phase 3.
    const finalCode = attachSourceMapIfPresent(transformed, filename, null);

    return originalCompile.call(this, finalCode, filename);
  } catch (err) {
    safeLogWarn(
      "[Evergreen Trace] Failed during compile hook for",
      filename,
      err,
    );
    // Fail-safe: execute original code so the app still runs.
    return originalCompile.call(this, content, filename);
  }
}

// Install the hook
Module.prototype._compile = function evergreenCompileWrapper(
  content,
  filename,
) {
  return evergreenCompileHook.call(this, content, filename);
};

// -----------------------------------------------------------------------------
// 7. Startup banner
// -----------------------------------------------------------------------------

safeLog("🌲 Evergreen Trace: Loader active (Phase 1).");

if (DEBUG) {
  safeLog("[Evergreen Trace] DEBUG mode enabled.");
  safeLog("[Evergreen Trace] Project root:", PROJECT_ROOT);
  safeLog("[Evergreen Trace] Config:", CONFIG);
}
