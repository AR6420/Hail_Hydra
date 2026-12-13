#!/usr/bin/env node

// Hydra Auto-Guard Hook — Codex CLI PostToolUse
// (matcher: apply_patch|Write|Edit|MultiEdit)
//
// Codex edits files through apply_patch: tool_name "apply_patch", patch text in
// tool_input.command (fallbacks: input, patch; arrays are joined). Legacy
// file_path/old_string/new_string payloads are still handled.
//
// Codex's hook stdin payload uses the same field names as Claude Code (C7:
// session_id, tool_name, tool_input) — verified against the live install.
// Normalizes the payload and delegates to lib/guard-core (shared with the
// Claude and Gemini entries).
//
// Stdout contract (C8): substantial edits emit the envelope
// {hookSpecificOutput:{hookEventName:'PostToolUse', additionalContext}} —
// kept well under Codex's ~2500-token additionalContext default limit by
// construction (guard-core directives are < 500 tokens). Trivial edits and
// malformed input stay silent. Never exits non-zero.
//
// Codebase-map risk notes read .codex/hydra/codebase-map.json (fixes the C22
// .claude leak in the manual port).

const path = require('path');
const guard = require('../../lib/guard-core');

const CONFIG_DIR_NAME = '.codex';

const MAX_PATCH_FILES = 3; // keeps the joined envelope under the additionalContext cap

function patchText(ti) {
  const v = [ti.command, ti.input, ti.patch].find((x) => typeof x === 'string' || Array.isArray(x));
  return Array.isArray(v) ? v.join('\n') : v || '';
}

// Per-line matching so the heredoc-wrapped `apply_patch <<'EOF'` form works.
// Delete ops are dropped (nothing to scan); "Move to" repoints the file.
function parsePatch(text) {
  const files = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^\*\*\* End Patch\s*$/.test(line)) break;
    let m = /^\*\*\* (Update|Add|Delete) File: (.+?)\s*$/.exec(line);
    if (m) {
      cur = m[1] === 'Delete' ? null : { path: m[2], op: m[1], added: [], removed: [] };
      if (cur) files.push(cur);
      continue;
    }
    m = /^\*\*\* Move to: (.+?)\s*$/.exec(line);
    if (m) { if (cur) cur.path = m[1]; continue; }
    if (!cur || line.startsWith('***') || line.startsWith('@@')) continue;
    if (line[0] === '+') cur.added.push(line.slice(1));
    else if (line[0] === '-') cur.removed.push(line.slice(1));
  }
  return files;
}

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);

    const toolName = data.tool_name || '';
    const sessionId = data.session_id || process.env.CODEX_SESSION_ID || 'unknown';
    const ti = data.tool_input || {};
    let directive;

    if (toolName === 'apply_patch') {
      const base = data.cwd || process.cwd();
      const found = new Set();
      for (const f of parsePatch(patchText(ti)).slice(0, MAX_PATCH_FILES)) {
        const d = guard.processEdit({
          sessionId,
          toolKind: f.op === 'Add' ? 'write' : 'edit',
          filePath: path.resolve(base, f.path),
          oldStr: f.removed.join('\n'),
          newStr: f.added.join('\n'),
          configDirName: CONFIG_DIR_NAME,
        });
        if (d) found.add(d);
      }
      directive = [...found].join('\n');
    } else {
      directive = guard.processEdit({
        sessionId,
        toolKind:
          toolName === 'Write'     ? 'write' :
          toolName === 'MultiEdit' ? 'multiedit' :
                                     'edit',
        filePath: ti.file_path || ti.path || null,
        oldStr: ti.old_string || '',
        newStr: ti.new_string || '',
        configDirName: CONFIG_DIR_NAME,
      });
    }

    if (directive) {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PostToolUse',
          additionalContext: directive,
        },
      }));
    }
  } catch (e) {
    // Silently fail — NEVER block Codex CLI.
  }
  process.exit(0);
});
