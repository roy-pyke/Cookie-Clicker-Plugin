#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const REPOSITORY_ROOT = __dirname;
const OUTPUT_PATH = path.join(REPOSITORY_ROOT, "dist", "cps-long-term-optimizer.v2.user.js");
const PREFERRED_USERSCRIPT = "cps-long-term-optimizer.user.js";
const METADATA_PATTERN = /^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\r?\n?/;

function main() {
  const userscripts = findUserscripts(REPOSITORY_ROOT);
  const selectedUserscript = selectUserscript(userscripts);
  const mathLayerPath = findMathLayerPath();

  const mathLayerSource = fs.readFileSync(mathLayerPath, "utf8");
  const userscriptSource = fs.readFileSync(selectedUserscript, "utf8");
  const metadataMatch = userscriptSource.match(METADATA_PATTERN);
  if (!metadataMatch) {
    throw new Error(`Userscript metadata block not found in ${path.relative(REPOSITORY_ROOT, selectedUserscript)}`);
  }

  const metadata = metadataMatch[0].trimEnd();
  const adapterSource = userscriptSource.slice(metadataMatch[0].length).trimStart();
  const output = [
    metadata,
    "",
    mathLayerSource.trimEnd(),
    "",
    adapterSource
  ].join("\n");

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, output, "utf8");
  console.log(`Built ${path.relative(REPOSITORY_ROOT, OUTPUT_PATH)}`);
  console.log(`Math layer: ${path.relative(REPOSITORY_ROOT, mathLayerPath)}`);
  console.log(`Adapter: ${path.relative(REPOSITORY_ROOT, selectedUserscript)}`);
}

function findUserscripts(directory) {
  const results = [];

  function walk(currentDirectory) {
    fs.readdirSync(currentDirectory, { withFileTypes: true }).forEach((entry) => {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist") return;

      const fullPath = path.join(currentDirectory, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".user.js")) {
        results.push(fullPath);
      }
    });
  }

  walk(directory);
  return results.sort();
}

function selectUserscript(userscripts) {
  const preferredPath = path.join(REPOSITORY_ROOT, PREFERRED_USERSCRIPT);
  if (userscripts.includes(preferredPath)) return preferredPath;
  if (userscripts.length === 1) return userscripts[0];
  if (userscripts.length > 1) {
    console.error("Multiple .user.js files found and cps-long-term-optimizer.user.js does not exist:");
    userscripts.forEach((filePath) => console.error(path.relative(REPOSITORY_ROOT, filePath)));
    process.exit(1);
  }
  throw new Error("No .user.js userscript file found.");
}

function findMathLayerPath() {
  const candidates = [
    path.join(REPOSITORY_ROOT, "math-modeling-layer.js"),
    path.join(REPOSITORY_ROOT, "2.0 version", "math-modeling-layer.js")
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("math-modeling-layer.js not found.");
  }
  return found;
}

main();
