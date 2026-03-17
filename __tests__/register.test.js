// Tests for the Phase 1 loader hook in src/register.js

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const SRC_REGISTER = path.join(ROOT_DIR, "packages", "evergreen-trace", "src", "register.js");

function clearRegisterFromCache() {
  delete require.cache[SRC_REGISTER];
}

test("register module can be required without throwing", () => {
  clearRegisterFromCache();

  assert.doesNotThrow(() => {
    require(SRC_REGISTER);
  });
});

test("hook preserves behavior of a simple user module", () => {
  clearRegisterFromCache();
  require(SRC_REGISTER);

  const fixturesDir = path.join(__dirname, "fixtures");
  const simpleModulePath = path.join(fixturesDir, "simple.js");

  if (!fs.existsSync(fixturesDir)) {
    fs.mkdirSync(fixturesDir, { recursive: true });
  }

  fs.writeFileSync(
    simpleModulePath,
    `
      let counter = 0;
      module.exports = function () {
        counter += 1;
        return counter;
      };
    `,
    "utf8",
  );

  // Ensure a clean require for the fixture
  delete require.cache[simpleModulePath];

  const simple = require(simpleModulePath);

  assert.strictEqual(simple(), 1);
  assert.strictEqual(simple(), 2);
});

test("modules in node_modules still load correctly", () => {
  clearRegisterFromCache();
  require(SRC_REGISTER);

  const fixturesDir = path.join(__dirname, "fixtures");
  const nodeModulesDir = path.join(fixturesDir, "node_modules", "fake-package");
  const nodeModulesEntry = path.join(nodeModulesDir, "index.js");

  fs.mkdirSync(nodeModulesDir, { recursive: true });
  fs.writeFileSync(
    nodeModulesEntry,
    `
      module.exports = {
        value: 123,
      };
    `,
    "utf8",
  );

  // Add fixtures node_modules to module resolution by adjusting NODE_PATH for this require.
  // Instead of mutating NODE_PATH globally, require via an absolute path.
  delete require.cache[nodeModulesEntry];

  const pkg = require(nodeModulesEntry);
  assert.deepStrictEqual(pkg, { value: 123 });
});

