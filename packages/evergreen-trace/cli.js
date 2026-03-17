#!/usr/bin/env node
"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");

function printUsage() {
  // eslint-disable-next-line no-console
  console.log(
    "Usage: evergreen-trace run <entry> [-- <args>...]\n" +
      "Example: evergreen-trace run src/server.js -- --port 4321",
  );
}

function run() {
  const argv = process.argv.slice(2); // drop node + script

  const [cmd, entry, ...rest] = argv;

  if (cmd !== "run" || !entry) {
    printUsage();
    process.exit(1);
  }

  const entryPath = path.resolve(process.cwd(), entry);

  const child = spawn(
    process.execPath,
    ["--require", "evergreen-trace-runtime/register", entryPath, ...rest],
    { stdio: "inherit" },
  );

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

run();
