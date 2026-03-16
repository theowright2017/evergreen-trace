"use strict";

// Simple async function to verify that Phase 2 instrumentation
// (Babel + Evergreen plugin) and caching work as expected.
module.exports = async function target(a, b) {
  return a + b;
};

