'use strict';

// Shared generator utilities used by every per-host emitter
// (src/generator/emit-<host>.js). Emitters own their host's token values,
// tool/model maps, and output layout; this module owns paths and mechanics.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CONTENT = path.join(ROOT, 'content');
const DIST = path.join(ROOT, 'dist');
const VERSION = require(path.join(ROOT, 'package.json')).version;

function write(dest, content) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, 'utf8');
}

// Replace {{HYDRA_*}} tokens. Throws on unknown tokens so a typo fails the
// build instead of shipping a literal '{{HYDRA_...}}'.
function applyTokens(text, tokens) {
  return text.replace(/\{\{(HYDRA_[A-Z0-9_]+)\}\}/g, (m, name) => {
    const value = tokens[name];
    if (value === undefined) {
      throw new Error(`Unknown generator token {{${name}}}`);
    }
    return value;
  });
}

function emitText(srcFile, destFile, tokens) {
  const text = applyTokens(fs.readFileSync(srcFile, 'utf8'), tokens);
  if (/\{\{HYDRA_[A-Z0-9_]+\}\}/.test(text)) {
    throw new Error(`Unresolved generator token left in ${destFile}`);
  }
  write(destFile, text);
}

function listMd(dir) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
}

// Pre-2.6 SKILL.md text for hosts without Claude Code's background subagents
// (Codex, Gemini). emit-claude.js overrides both. Applied before the host
// rewrite, so 'Claude Code' still becomes the host name.
const LEGACY_SKILL_TOKENS = {
  HYDRA_DISPATCH_RULE:
    '2. Never use fire-and-forget or background dispatch: background agent\n' +
    '   completion triggers an empty user turn in Claude Code, causing Claude to respond\n' +
    '   to nothing. Every dispatched agent must be awaited.',
  HYDRA_PLAN_EXPLORE_RULE:
    "During planning (before execution), Claude Code's built-in Explore agent is\n" +
    'acceptable for quick codebase understanding.',
};

module.exports = { ROOT, CONTENT, DIST, VERSION, write, applyTokens, emitText, listMd, LEGACY_SKILL_TOKENS };
