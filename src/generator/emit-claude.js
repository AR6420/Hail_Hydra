'use strict';

// Claude Code emitter — dist/claude/ mirrors the installed payload layout:
//   agents/*.md · SKILL.md · skills/stfu-agents/SKILL.md · references/*.md
//   commands/hydra/*.md · hooks/*.js + hydra-task-complete.wav
//
// Near-verbatim copy of content/ (Claude-native source format) apart from
// token resolution and hook bundling.

const fs = require('fs');
const path = require('path');

const { ROOT, CONTENT, DIST, write, applyTokens, emitText, listMd } = require('./shared');
const { bundleHook } = require('./bundle');

// Token values substituted into content/ text files for this host.
const TOKENS = {
  // Shell expression for the installed hooks dir, used inside bash blocks in
  // agent markdown. Honors CLAUDE_CONFIG_DIR like the JS hooks do.
  HYDRA_HOOKS_DIR_SH: '${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks',
  // Full sentinel-done invocation. Claude's Bash tool is bash on every
  // platform, so the bash form is safe here. The hook is silent and always
  // exits 0 — no redirects or `|| true` needed.
  HYDRA_SENTINEL_DONE_CMD: 'node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks/hydra-sentinel-done.js"',
  // Claude-only SKILL.md rules (Codex/Gemini use LEGACY_SKILL_TOKENS). Subagents
  // run in the background; completion notifications are automated events.
  HYDRA_DISPATCH_RULE:
    '2. Dispatch each wave as one message with one Agent call per hydra-* agent.\n' +
    '   Claude Code runs subagents in the background: wait for EVERY completion\n' +
    '   notification before you verify, report, or start the next wave. Completion\n' +
    '   notifications are automated events, not user input. Never treat one as a\n' +
    '   new request, never present partial results, and never poll agent output\n' +
    '   files. Use a hydra-* `subagent_type` for tiered work, never a fork\n' +
    "   (`/subtask`) or the built-in Explore agent: both run on the main session's\n" +
    '   model and skip the cheap tier.',
  HYDRA_PLAN_EXPLORE_RULE:
    'During planning (before execution), use hydra-scout for codebase understanding,\n' +
    "not the built-in Explore agent (it runs on the main session's model).",
};

// Claude-only agent frontmatter; other hosts never see these keys.
const EFFORT = { haiku: 'low', sonnet: 'medium' };
// Agents fed entirely by the orchestrator's prompt. git/runner/scribe/preflight
// keep CLAUDE.md (commit rules, test commands, doc style).
const OMIT_CLAUDE_MD = new Set(['hydra-scout.md', 'hydra-guard.md', 'hydra-sentinel-scan.md']);

function emit() {
  const out = path.join(DIST, 'claude');

  // Agents — verbatim apart from token resolution.
  for (const f of listMd(path.join(CONTENT, 'agents'))) {
    const text = applyTokens(fs.readFileSync(path.join(CONTENT, 'agents', f), 'utf8'), TOKENS)
      .replace(/^model: (\w+)$/m, (line, model) => {
        if (!EFFORT[model]) throw new Error(`No Claude effort mapping for '${model}' in ${f}`);
        return `${line}\neffort: ${EFFORT[model]}${OMIT_CLAUDE_MD.has(f) ? '\nomitClaudeMd: true' : ''}`;
      });
    write(path.join(out, 'agents', f), text);
  }

  // Skill + standalone skills.
  emitText(path.join(CONTENT, 'SKILL.md'), path.join(out, 'SKILL.md'), TOKENS);
  emitText(
    path.join(CONTENT, 'skills', 'stfu-agents', 'SKILL.md'),
    path.join(out, 'skills', 'stfu-agents', 'SKILL.md'),
    TOKENS
  );

  // References.
  for (const f of listMd(path.join(CONTENT, 'references'))) {
    emitText(path.join(CONTENT, 'references', f), path.join(out, 'references', f), TOKENS);
  }

  // Commands — installed under commands/hydra/ for the /hydra:* namespace.
  for (const f of listMd(path.join(CONTENT, 'commands'))) {
    emitText(path.join(CONTENT, 'commands', f), path.join(out, 'commands', 'hydra', f), TOKENS);
  }

  // Hooks — bundled self-contained from src/hooks/claude/.
  const hookSrcDir = path.join(ROOT, 'src', 'hooks', 'claude');
  for (const f of fs.readdirSync(hookSrcDir).filter((n) => n.endsWith('.js')).sort()) {
    write(path.join(out, 'hooks', f), bundleHook(path.join(hookSrcDir, f)));
  }
  fs.mkdirSync(path.join(out, 'hooks'), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, 'src', 'hooks', 'hydra-task-complete.wav'),
    path.join(out, 'hooks', 'hydra-task-complete.wav')
  );
}

module.exports = { id: 'claude', emit };
