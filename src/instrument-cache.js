"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function hashContent(content) {
  return crypto.createHash("sha1").update(content, "utf8").digest("hex");
}

function hashConfig(config) {
  const minimal = {
    ignore: Array.isArray(config.ignore) ? config.ignore : [],
    include: Array.isArray(config.include) ? config.include : [],
  };
  return crypto
    .createHash("sha1")
    .update(JSON.stringify(minimal), "utf8")
    .digest("hex");
}

function hashKey(logicalKey) {
  // Stable serialization
  const json = JSON.stringify({
    filename: logicalKey.filename,
    contentHash: logicalKey.contentHash,
    configHash: logicalKey.configHash,
    toolVersion: logicalKey.toolVersion,
  });
  return crypto.createHash("sha1").update(json, "utf8").digest("hex");
}

function ensureDir(dirPath, onWarn) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (err) {
    if (onWarn) onWarn("[Evergreen Trace] Failed to ensure directory:", err);
  }
}

function readJsonFile(filePath, onWarn) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (onWarn) onWarn("[Evergreen Trace] Failed to read cache entry:", err);
    return null;
  }
}

function writeJsonFile(filePath, payload, onWarn) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(payload), "utf8");
  } catch (err) {
    if (onWarn) onWarn("[Evergreen Trace] Failed to write cache entry:", err);
  }
}

/**
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {(msg: string, ...args: any[]) => void} [args.onWarn]
 * @returns {{ getOrTransform: (content: string, filename: string, config: any, instrumentSource: Function) => { code: string, map: any, cacheKey: string, hit: boolean, meta: any } }}
 */
function createInstrumentCache({ projectRoot, onWarn }) {
  const cacheEntriesDir = path.join(projectRoot, ".evergreen-cache", "entries");
  ensureDir(cacheEntriesDir, onWarn);

  function getOrTransform(content, filename, config, instrumentSource) {
    const contentHash = hashContent(content);
    const configHash = hashConfig(config);
    const toolVersion = "v1";

    const meta = { filename, contentHash, configHash, toolVersion };
    const cacheKey = hashKey(meta);
    const entryPath = path.join(cacheEntriesDir, `${cacheKey}.json`);

    const cached = readJsonFile(entryPath, onWarn);
    if (cached && typeof cached.code === "string") {
      return {
        code: cached.code,
        map: cached.map || null,
        cacheKey,
        hit: true,
        meta: cached.meta || meta,
      };
    }

    const { code, map } = instrumentSource(content, filename, config);

    writeJsonFile(
      entryPath,
      {
        code,
        map: map || null,
        meta,
      },
      onWarn,
    );

    return { code, map: map || null, cacheKey, hit: false, meta };
  }

  return { getOrTransform };
}

module.exports = {
  createInstrumentCache,
};

