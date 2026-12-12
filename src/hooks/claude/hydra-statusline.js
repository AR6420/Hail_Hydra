#!/usr/bin/env node

// Hydra StatusLine — persistent status bar at bottom of Claude Code
// Receives session JSON via stdin, outputs one formatted line to stdout.
//
// Display format:
//   🐉 │ Opus │ Ctx: 37% ████░░░░░░ │ $0.42 │ my-project │ ⚡ Update available
//
// Context bar is color-coded:
//   Green (0-49%) → Yellow (50-74%) → Red (75%+)
// The percentage is relative to the auto-compact window (CC 2.1.336+), so the
// warnings follow a window set with /autocompact or CLAUDE_CODE_AUTO_COMPACT_WINDOW.

const fs = require('fs');
const path = require('path');
const os = require('os');

const sentinel = require('../../lib/sentinel-state');

const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const cacheFile = path.join(configDir, 'cache', 'hydra-update-check.json');

function versionAtLeast(v, min) {
  const a = String(v || '').split('.').map(Number);
  const b = min.split('.').map(Number);
  if (a.length < 3 || a.some(isNaN)) return false;
  for (let i = 0; i < b.length; i++) {
    if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  }
  return true;
}

// "200000", "500k", "1M" -> tokens; invalid or < 100000 -> null
function parseTokens(s) {
  const m = /^(\d+(?:\.\d+)?)\s*([km])?$/i.exec(String(s ?? '').trim());
  if (!m) return null;
  const n = Math.round(Number(m[1]) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1));
  return n >= 100000 ? n : null;
}

// Settings files, highest precedence first.
function readSettings(data) {
  const proj = data.workspace?.project_dir || data.workspace?.current_dir || data.cwd;
  const files = typeof proj === 'string'
    ? [path.join(proj, '.claude', 'settings.local.json'), path.join(proj, '.claude', 'settings.json')]
    : [];
  files.push(path.join(configDir, 'settings.json'));
  const out = [];
  for (const f of files) {
    try {
      const st = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (st && typeof st === 'object') out.push(st);
    } catch (e) { /* missing/invalid — skip */ }
  }
  return out;
}

function resolveCompactWindow(data) {
  const env = parseTokens(process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  if (env) return env;
  const id = data.model?.id;
  for (const st of readSettings(data)) {
    const w = parseTokens(st.modelSettings?.[id]?.autoCompactWindow) || parseTokens(st.autoCompactWindow);
    if (w) return w;
  }
  return null;
}

function autoCompactOff(data) {
  const t = (v) => /^(1|true)$/i.test(String(v || '').trim());
  if (t(process.env.DISABLE_AUTO_COMPACT) || t(process.env.DISABLE_COMPACT)) return true;
  return readSettings(data).some((st) => st.autoCompactEnabled === false);
}

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);

    // === Model ===
    const model = data.model?.display_name || 'Unknown';

    // === Context Usage ===
    // CC 2.1.336+: used_percentage is already relative to the auto-compact window.
    // Older: recompute from tokens against the configured window when we can find it.
    const cw = data.context_window || {};
    let ctxPct = Math.round(cw.used_percentage || 0);
    if (!versionAtLeast(data.version, '2.1.336')) {
      const W = resolveCompactWindow(data);
      if (W && typeof cw.total_input_tokens === 'number') {
        ctxPct = Math.round(cw.total_input_tokens * 100 / Math.min(W, cw.context_window_size || W));
      }
    }

    // Build visual context bar (10 chars wide)
    const filled = Math.round(Math.min(Math.max(ctxPct, 0), 100) / 10);
    const empty = 10 - filled;
    const bar = '█'.repeat(filled) + '░'.repeat(empty);

    // Color-code: Green <50%, Yellow 50-74%, Red 75%+
    let ctxColor;
    if (ctxPct < 50) {
      ctxColor = '\x1b[32m'; // Green
    } else if (ctxPct < 75) {
      ctxColor = '\x1b[33m'; // Yellow
    } else {
      ctxColor = '\x1b[31m'; // Red
    }
    const reset = '\x1b[0m';
    const dim = '\x1b[2m';

    const ctxDisplay = `${ctxColor}Ctx: ${ctxPct}% ${bar}${reset}`;

    // === Session Cost ===
    const cost = (data.cost?.total_cost_usd || 0).toFixed(2);

    // === Savings vs all-Opus baseline (cached, silent on failure) ===
    let savingsStr = '';
    try {
      const tokenMath = require('./hydra-token-math');
      const summary = tokenMath.computeSummaryCached();
      if (summary.available && summary.savedUSD >= 0.01) {
        savingsStr = ` \x1b[32m↓$${summary.savedUSD.toFixed(2)}\x1b[0m`;
      }
    } catch (e) { /* silent fallback */ }

    // === Working Directory ===
    const dirName = path.basename(data.workspace?.current_dir || data.cwd || '');

    // === Update Check (read from cache) ===
    let updateNotice = '';
    try {
      const cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (cache.update_available) {
        updateNotice = ` \x1b[33m⚡ v${cache.latest} available${reset}`;
      }
    } catch (e) {
      // No cache — skip update notice
    }

    // === Compose Status Line ===
    const parts = [
      '\x1b[32m🐲\x1b[0m',         // Green dragon emoji (🐉)
      `${dim}${model}${reset}`,                 // Dim model name
      ctxDisplay,                               // Color-coded context bar
      `${dim}$${cost}${reset}${savingsStr}`,   // Dim cost + green ↓savings
      `${dim}${dirName}${reset}`,              // Dim directory
    ];

    // Append update notice if available
    if (updateNotice) {
      parts.push(updateNotice);
    }

    // Warning — only at 75%+ of the compact window; wording depends on auto-compact
    if (ctxPct < 75) {
      // no warning — skip the settings reads below
    } else if (autoCompactOff(data)) {
      if (ctxPct >= 85) parts.push(`\x1b[31m⚠ Context nearly full\x1b[0m`);
    } else if (ctxPct >= 85) {
      parts.push(`\x1b[31m⚠ Compacting soon!\x1b[0m`);
    } else if (ctxPct >= 75) {
      parts.push(`\x1b[31m⚠ Nearing auto-compact\x1b[0m`);
    }

    // === Sentinel Indicator: 3 states (pending / clean / quiet) ===
    const indicator = sentinel.readIndicator(data.session_id || 'unknown');
    if (indicator.state === 'pending') {
      parts.push(`\x1b[33m⚠ Sentinel pending (${indicator.count} file${indicator.count === 1 ? '' : 's'})\x1b[0m`);
    } else if (indicator.state === 'clean') {
      parts.push(`\x1b[32m✅ Sentinel clean\x1b[0m`);
    }

    process.stdout.write(parts.join(' │ '));

  } catch (e) {
    // Fallback if JSON parse fails
    process.stdout.write('🐲 Hydra');
  }
});
