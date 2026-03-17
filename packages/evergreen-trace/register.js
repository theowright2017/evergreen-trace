#!/usr/bin/env node
"use strict";

// Runtime entrypoint for Evergreen Trace loader.
// In this monorepo, we reuse the root loader implementation.
// When publishing, this file can be replaced with a compiled copy.

module.exports = require("./src/register.js");

