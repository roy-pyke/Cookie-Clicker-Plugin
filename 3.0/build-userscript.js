'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const here = __dirname;
const root = path.resolve(here, '..');
const basePath = path.join(root, 'cps-long-term-optimizer.user.js');
const corePath = path.join(here, 'core.js');
const runtimePath = path.join(here, 'runtime.js');
const outputPath = path.join(here, 'cookie-clicker-optimizer-3.0.user.js');

function replaceExactly(source, needle, replacement, label) {
  const occurrences = source.split(needle).length - 1;
  if (occurrences !== 1) {
    throw new Error(`${label}: expected exactly one occurrence, found ${occurrences}`);
  }
  return source.replace(needle, replacement);
}

function transformBase(source) {
  let output = source;
  output = replaceExactly(output,
    '// @name         CPS Long-Term Optimizer',
    '// @name         Cookie Clicker CPS Optimizer 3.0',
    'userscript name');
  output = replaceExactly(output,
    '// @namespace    local.cps.optimizer',
    '// @namespace    local.cps.optimizer.v3',
    'userscript namespace');
  output = replaceExactly(output,
    '// @version      1.6.1',
    '// @version      3.0.0',
    'userscript version');
  output = replaceExactly(output,
    '// @description  Long-term CPS purchase optimizer for Cookie Clicker-style browser games.',
    '// @description  Fast growth purchasing, exact FtHoF prediction, automatic buff combos and safe Godzamok recovery.',
    'userscript description');
  output = replaceExactly(output,
    'const VERSION = "1.6.1";',
    'const VERSION = "3.0.0";',
    'runtime version');

  // A distinct global and panel id let 1.6.1 remain installed without being
  // overwritten in the userscript manager.  Users should run only one active
  // optimizer on a game tab to avoid competing purchase loops.
  output = output.replace(/window\.CPSOptimizer/g, 'window.CPSOptimizer3');
  output = output.replace(/cps-optimizer-panel/g, 'cps-optimizer-v3-panel');
  output = replaceExactly(output,
    `  if (window.CPSOptimizer3 && typeof window.CPSOptimizer3.stop === "function") {
    try {
      window.CPSOptimizer3.stop();
    } catch (_error) {
      // Ignore errors from an older copy of the script during reload.
    }
  }`,
    `  if (window.CPSOptimizer3) {
    try {
      if (window.CPSOptimizer3.__runtime3 && typeof window.CPSOptimizer3.__runtime3.destroy === "function") {
        window.CPSOptimizer3.__runtime3.destroy();
      } else if (typeof window.CPSOptimizer3.stop === "function") {
        window.CPSOptimizer3.stop();
      }
    } catch (_error) {
      // Ignore errors from an older copy of the script during reload.
    }
  }`,
    'hot-reload cleanup');
  output = replaceExactly(output,
    'Use CPSOptimizer.getLastDecision() for the full list.',
    'Use CPSOptimizer3.getLastDecision() for the full list.',
    'console API hint');
  return output;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const baseSource = fs.readFileSync(basePath, 'utf8');
const coreSource = fs.readFileSync(corePath, 'utf8');
const runtimeSource = fs.readFileSync(runtimePath, 'utf8');
const transformedBase = transformBase(baseSource);
const output = [
  transformedBase.trimEnd(),
  '',
  '/* ===== CPS Optimizer 3.0 deterministic core ===== */',
  coreSource.trim(),
  '',
  '/* ===== CPS Optimizer 3.0 live runtime ===== */',
  runtimeSource.trim(),
  ''
].join('\n');

if (!output.includes('window.CPSOptimizer3 = api;')) {
  throw new Error('Transformed base does not expose window.CPSOptimizer3.');
}
if (output.includes('window.CPSOptimizer = api;')) {
  throw new Error('3.0 output would overwrite the 1.6.1 global.');
}
if (!output.includes("var CORE_VERSION = '3.0.0'")) {
  throw new Error('Core module was not appended.');
}
if (!output.includes('Base.__runtime3')) {
  throw new Error('Live runtime was not appended.');
}

fs.writeFileSync(outputPath, output);
process.stdout.write(JSON.stringify({
  output: outputPath,
  bytes: Buffer.byteLength(output),
  sha256: sha256(output),
  baseSha256: sha256(baseSource)
}, null, 2) + '\n');
