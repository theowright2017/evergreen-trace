"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const REGISTER_PATH = path.join(ROOT_DIR, "packages", "evergreen-trace", "src", "register.js");

function clearRegister() {
  delete require.cache[REGISTER_PATH];
}

function withEnv(env, fn) {
  const originalIgnore = process.env.EVERGREEN_TRACE_IGNORE;
  const originalInclude = process.env.EVERGREEN_TRACE_INCLUDE;
  try {
    if (env.ignore !== undefined) {
      process.env.EVERGREEN_TRACE_IGNORE = env.ignore;
    } else {
      delete process.env.EVERGREEN_TRACE_IGNORE;
    }
    if (env.include !== undefined) {
      process.env.EVERGREEN_TRACE_INCLUDE = env.include;
    } else {
      delete process.env.EVERGREEN_TRACE_INCLUDE;
    }
    return fn();
  } finally {
    if (originalIgnore !== undefined) {
      process.env.EVERGREEN_TRACE_IGNORE = originalIgnore;
    } else {
      delete process.env.EVERGREEN_TRACE_IGNORE;
    }
    if (originalInclude !== undefined) {
      process.env.EVERGREEN_TRACE_INCLUDE = originalInclude;
    } else {
      delete process.env.EVERGREEN_TRACE_INCLUDE;
    }
  }
}

function getShouldInstrument() {
  const register = require(REGISTER_PATH);
  const testExports = register.__test__;
  if (!testExports || typeof testExports.shouldInstrument !== "function") {
    throw new Error("shouldInstrument test hook is not exposed");
  }
  return testExports.shouldInstrument;
}

test("Phase 4: default config instruments mock-backend files", () => {
  withEnv({ ignore: undefined, include: undefined }, () => {
    clearRegister();
    const shouldInstrument = getShouldInstrument();
    const mockBackendFile = path.join(ROOT_DIR, "mock-backend", "mock-backend.js");

    const result = shouldInstrument(mockBackendFile);
    assert.strictEqual(
      result,
      true,
      "expected mock-backend file to be instrumented with default config",
    );
  });
});

test("Phase 4: ignore patterns prevent instrumentation", () => {
  withEnv({ ignore: "mock-backend/**", include: undefined }, () => {
    clearRegister();
    const shouldInstrument = getShouldInstrument();
    const mockBackendFile = path.join(ROOT_DIR, "mock-backend", "mock-backend.js");

    const result = shouldInstrument(mockBackendFile);
    assert.strictEqual(
      result,
      false,
      "expected mock-backend file to be skipped due to config ignore",
    );
  });
});

test("Phase 4: include patterns restrict instrumentation", () => {
  withEnv(
    {
      ignore: "",
      include: "mock-backend/**",
    },
    () => {
      clearRegister();
      const shouldInstrument = getShouldInstrument();
      const mockBackendFile = path.join(
        ROOT_DIR,
        "mock-backend",
        "mock-backend.js",
      );
      const otherFile = path.join(ROOT_DIR, "other.js");

      const resultIncluded = shouldInstrument(mockBackendFile);
      const resultExcluded = shouldInstrument(otherFile);

      assert.strictEqual(
        resultIncluded,
        true,
        "expected mock-backend file to be instrumented when included",
      );
      assert.strictEqual(
        resultExcluded,
        false,
        "expected other.js to be skipped when include is set to mock-backend/**",
      );
    },
  );
});

