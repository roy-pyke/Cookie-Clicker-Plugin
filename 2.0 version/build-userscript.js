#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const root = __dirname;
const metadata = `// ==UserScript==
// @name         Cookie Clicker V2 Optimizer
// @namespace    cookie-clicker-v2
// @version      0.1.0
// @description  Capture Cookie Clicker state, run math model, and execute safe actions.
// @match        https://orteil.dashnet.org/cookieclicker/*
// @match        https://orteil.dashnet.org/experiments/cookie/*
// @grant        none
// ==/UserScript==`;

const mathLayer = fs.readFileSync(path.join(root, "math-modeling-layer.js"), "utf8");
const runtimeAdapter = fs.readFileSync(path.join(root, "runtime-adapter.js"), "utf8");
const outputPath = path.join(root, "cookie-clicker-v2.user.js");

fs.writeFileSync(outputPath, [metadata, "", mathLayer.trimEnd(), "", runtimeAdapter.trimEnd(), ""].join("\n"), "utf8");
console.log(`Built ${path.basename(outputPath)}`);
