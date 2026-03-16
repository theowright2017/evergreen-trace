"use strict";

const { transformSync } = require("@babel/core");
const path = require("path");

// Try to resolve the Evergreen Babel plugin. In this monorepo it should be
// available as a local package; in published form it will be a normal
// dependency.
let evergreenBabelPlugin;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  evergreenBabelPlugin = require("evergreen-babel-plugin");
  // Support both default and named export styles
  if (evergreenBabelPlugin && evergreenBabelPlugin.default) {
    evergreenBabelPlugin = evergreenBabelPlugin.default;
  }
} catch (err) {
  throw new Error(
    "[Evergreen Trace] Failed to load evergreen-babel-plugin. " +
      "Ensure it is installed and built before using the loader.\n" +
      String(err),
  );
}

/**
 * Perform on-the-fly instrumentation of a single source file.
 * Returns transformed code and a source map.
 *
 * @param {string} content - Original source code.
 * @param {string} filename - Absolute path to the file on disk.
 * @param {object} config - Evergreen config (include/ignore etc).
 * @returns {{ code: string; map: any }}
 */
function instrumentSource(content, filename, config) {
  const result = transformSync(content, {
    filename,
    // Pass config through in case the plugin wants to use it.
    plugins: [[evergreenBabelPlugin, { evergreenConfig: config }]],
    sourceMaps: true,
    ast: false,
    // Allow parsing modern syntax; tweak as needed.
    parserOpts: {
      sourceType: "unambiguous",
    },
    generatorOpts: {
      // Keep output readable; not strictly required.
      compact: false,
    },
  });

  if (!result || typeof result.code !== "string") {
    throw new Error(
      `[Evergreen Trace] Babel transform returned no code for ${filename}`,
    );
  }

  let map = result.map || null;

  if (map) {
    // Ensure the map clearly references the transformed file and original source.
    map.file = filename;
    if (!Array.isArray(map.sources) || map.sources.length === 0) {
      map.sources = [filename];
    } else {
      map.sources[0] = filename;
    }

    // Normalize sources to absolute paths so debuggers and Jump to Code work
    // regardless of how Babel chose to emit them.
    map.sources = map.sources.map((s) =>
      path.isAbsolute(s) ? s : path.resolve(path.dirname(filename), s),
    );
  }

  return {
    code: result.code,
    map,
  };
}

module.exports = {
  instrumentSource,
};

