"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const { instrumentSource } = require(path.join(ROOT_DIR, "packages", "evergreen-trace", "src", "transform.js"));
const { createInstrumentCache } = require(path.join(
  ROOT_DIR,
  "packages",
  "evergreen-trace",
  "src",
  "instrument-cache.js",
));
const CACHE_DIR = path.join(ROOT_DIR, ".evergreen-cache", "entries");

function cleanupCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) return;
  for (const file of fs.readdirSync(CACHE_DIR)) {
    fs.unlinkSync(path.join(CACHE_DIR, file));
  }
}

test("Phase 2: instrumentSource injects evergreen.__autoStep", () => {
  cleanupCacheDir();

  const content = `
    async function target(a, b) {
      return a + b;
    }
    module.exports = target;
  `;
  const filename = path.join(__dirname, "fixtures", "instrumented-target.js");

  const { code, map } = instrumentSource(content, filename, {
    ignore: [],
    include: [],
  });

  assert.ok(
    typeof code === "string" && code.includes("evergreen.__autoStep"),
    "expected transformed code to include evergreen.__autoStep",
  );
  // Phase 2 emits a map; Phase 3 will wire it into runtime.
  assert.ok(map, "expected a source map object");
});

test("Phase 2: cache is reused for unchanged content", () => {
  cleanupCacheDir();

  const cache = createInstrumentCache({
    projectRoot: ROOT_DIR,
    onWarn: () => {},
  });

  const filename = path.join(__dirname, "fixtures", "instrumented-target.js");
  const content = `
    async function target(a, b) {
      return a + b;
    }
    module.exports = target;
  `;
  const config = { ignore: [], include: [] };

  const first = cache.getOrTransform(content, filename, config, instrumentSource);
  assert.strictEqual(first.hit, false, "first call should be a cache miss");

  assert.ok(fs.existsSync(CACHE_DIR), "cache directory should exist");
  const entryPath = path.join(CACHE_DIR, `${first.cacheKey}.json`);
  assert.ok(fs.existsSync(entryPath), "cache entry file should exist");

  const second = cache.getOrTransform(
    content,
    filename,
    config,
    instrumentSource,
  );
  assert.strictEqual(second.hit, true, "second call should be a cache hit");
  assert.strictEqual(
    second.cacheKey,
    first.cacheKey,
    "cacheKey should be stable across unchanged loads",
  );
});

