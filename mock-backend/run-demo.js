import babel from "@babel/core";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// Recreate __dirname for ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Read the original demo file
const demoFilePath = path.join(__dirname, "demo.js");
const code = fs.readFileSync(demoFilePath, "utf-8");

// 2. Resolve the Babel plugin path
const pluginPath = path.resolve(
  __dirname,
  "../packages/evergreen-babel-plugin/dist/index.js",
);

// 3. Transform the code using the plugin (Auto-Instrumentation)
const output = babel.transformSync(code, {
  plugins: [pluginPath],
  filename: demoFilePath,
  sourceType: "module",
});

console.log("--- AST Auto-Instrumentation Complete ---");

// 4. Save the instrumented code to a temporary file
const instrumentedFilePath = path.join(__dirname, "demo.instrumented.js");
fs.writeFileSync(instrumentedFilePath, output.code);

// 5. Run the instrumented code
console.log("--- Executing the Instrumented Code ---");
import { evergreen } from "../packages/evergreen-sdk/dist/index.js";

// We must import the dynamically generated file dynamically
const instrumentedModule = await import("./demo.instrumented.js");

// We need to wrap the entire execution in an evergreen.run context to start the trace
evergreen.run("test-job-123", async () => {
  try {
    await instrumentedModule.processRequest();
    console.log("--- Execution Finished! Check your Webview. ---");
  } catch (e) {
    console.error("Execution failed:", e);
  }
});
