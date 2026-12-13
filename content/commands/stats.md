---
description: Show real token usage, delegation rate, and actual savings for the current Hydra session (parses Claude Code session JSONL — no AI estimation)
allowed-tools: Bash, Read
---

# Hydra Stats — Real Token Tracking

Read the active Claude Code session log and compute actual token usage and
savings. NO AI estimation — pure JSONL parsing. The main session and its
`subagents/` transcripts (Hydra heads and built-in agents) are both counted.

Math + JSONL parsing live in the shared helper at
`~/.claude/hooks/hydra-token-math.js`. Statusline and `/hydra:stats` both
call it so numbers stay consistent.

## Pricing (per 1M tokens, verified 2026-12)

| Generation        | Models                       | Input | Output | 5m write | 1h write | Cache read |
|-------------------|------------------------------|-------|--------|----------|----------|------------|
| Haiku 4.5         | haiku-4-5                    | $1    | $5     | $1.25    | $2       | $0.10      |
| Haiku 5.5 (≤100k) | haiku-5-5                    | $0.10 | $0.50  | $0.125   | $0.20    | $0.01      |
| Haiku 5.5 (>100k) | haiku-5-5                    | $0.50 | $2.50  | $0.625   | $1       | $0.05      |
| Sonnet 4          | sonnet-4.x                   | $3    | $15    | $3.75    | $6       | $0.30      |
| Sonnet 5          | sonnet-5                     | $2    | $10    | $2.50    | $4       | $0.20      |
| Sonnet 5.5        | sonnet-5-5                   | $2    | $10    | $2.50    | $4       | $0.10      |
| Opus 4            | opus-4, opus-4-1             | $15   | $75    | $18.75   | $30      | $1.50      |
| Opus 4.5          | opus-4-5 … opus-5            | $5    | $25    | $6.25    | $10      | $0.50      |
| Opus 5.5          | opus-5-5                     | $4    | $20    | $5       | $8       | $0.20      |
| Fable 5           | fable-5, mythos-5            | $10   | $50    | $12.50   | $20      | $1.00      |
| Fable 5.1         | fable-5-1, mythos-5-1        | $10   | $50    | $12.50   | $20      | $0.25      |
| Fable 5.2         | fable-5-2, mythos-5-2        | $8    | $40    | $10      | $16      | $0.20      |

Prices are keyed by generation; newer unknown point releases bill at the
newest known generation of their family. The Haiku 5.5 band is chosen per
request: prompts (input + cache read + cache write) over 100k tokens use the
long rate. `claude-mythos-preview` has no published price and is reported as
an unknown model. Edit the `PRICING` / `GENERATIONS` maps in
`hydra-token-math.js` only if Anthropic publishes new prices.

The all-Opus baseline prices every turn at the session's most-used Opus
generation (Opus 5.5 if the session used no Opus).

Fable sits *above* the Opus baseline, so Fable turns are not counted as
delegations and they reduce (never increase) reported savings.

## Run

```bash
node -e "
const path = require('path');
const os = require('os');
const helperPath = path.join(os.homedir(), '.claude', 'hooks', 'hydra-token-math.js');
let tokenMath;
try {
  tokenMath = require(helperPath);
} catch (e) {
  console.log('hydra-token-math.js not installed at ' + helperPath);
  console.log('Run: hail-hydra-cc  to (re)install Hydra hooks.');
  process.exit(0);
}

const summary = tokenMath.computeSummary();
if (!summary.available) {
  console.log('No session data for this project yet.');
  process.exit(0);
}

const GREEN = '\x1b[32m';
const RESET = '\x1b[0m';

function fmt(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'k';
  return n.toString();
}

const { stats, totalTurns, haikuCost, sonnetCost, opusCost, fableCost,
        hypotheticalCost, savedUSD, savedPct,
        delegatedTurns, delegationRate, sessionFile, unknownModels, subagents } = summary;

const bar = '━'.repeat(40);

// No-delegation guidance branch — when no Haiku/Sonnet turns ran OR savings below indicator threshold
if (delegatedTurns === 0 || savedUSD < 0.01) {
  console.log('');
  console.log('🐉 Hydra Stats');
  console.log(bar);
  console.log('Session: ' + path.basename(sessionFile));
  console.log(bar);
  console.log('');
  console.log('🟣 Opus  (' + stats.opus.turns + ' turns):  ' + fmt(stats.opus.input + stats.opus.cache_create) + ' in / ' + fmt(stats.opus.output) + ' out  → \$' + opusCost.toFixed(3));
  if (stats.fable.turns > 0) {
    console.log('🔴 Fable (' + stats.fable.turns + ' turns):  ' + fmt(stats.fable.input + stats.fable.cache_create) + ' in / ' + fmt(stats.fable.output) + ' out  → \$' + fableCost.toFixed(3));
  }
  console.log(bar);
  console.log('');
  if (subagents && subagents.count > 0) console.log('Subagents:          ' + subagents.count + ' (hydra: ' + subagents.hydra + ', other: ' + subagents.other + ')');
  console.log('No Haiku/Sonnet turns recorded in this session.');
  console.log('');
  console.log('Hydra works best when invoked explicitly. Try:');
  console.log('  /hydra:guard       — security scan on Haiku');
  console.log('  /hydra:preflight   — environment validation');
  console.log('  /hydra:map         — codebase dependency map');
  console.log('');
  console.log('Or include \"use hydra\" in prompts that involve multi-file');
  console.log('exploration, codebase analysis, or routine verification.');
  console.log('');
  console.log('Full session cost and limits: /usage');
  console.log(bar);
  if (unknownModels && unknownModels.size > 0) {
    console.log('');
    console.log('⚠️  Unknown models (not counted): ' + Array.from(unknownModels).join(', '));
  }
  process.exit(0);
}

console.log('');
console.log('🐉 Hydra Stats');
console.log(bar);
console.log('Session: ' + path.basename(sessionFile));
console.log(bar);
console.log('');
console.log('🟢 Haiku  (' + stats.haiku.turns  + ' turns):  ' + fmt(stats.haiku.input  + stats.haiku.cache_create)  + ' in / ' + fmt(stats.haiku.output)  + ' out  → \$' + haikuCost.toFixed(3));
console.log('🔵 Sonnet (' + stats.sonnet.turns + ' turns):  ' + fmt(stats.sonnet.input + stats.sonnet.cache_create) + ' in / ' + fmt(stats.sonnet.output) + ' out  → \$' + sonnetCost.toFixed(3));
console.log('🟣 Opus   (' + stats.opus.turns   + ' turns):  ' + fmt(stats.opus.input   + stats.opus.cache_create)   + ' in / ' + fmt(stats.opus.output)   + ' out  → \$' + opusCost.toFixed(3));
if (stats.fable.turns > 0) {
  console.log('🔴 Fable  (' + stats.fable.turns + ' turns):  ' + fmt(stats.fable.input + stats.fable.cache_create) + ' in / ' + fmt(stats.fable.output) + ' out  → \$' + fableCost.toFixed(3));
}
console.log(bar);
console.log('');
console.log('Delegation rate:    ' + delegationRate.toFixed(1) + '% (' + delegatedTurns + '/' + totalTurns + ' turns)');
console.log('All-Opus baseline:  \$' + hypotheticalCost.toFixed(3));
if (subagents && subagents.count > 0) console.log('Subagents:          ' + subagents.count + ' (hydra: ' + subagents.hydra + ', other: ' + subagents.other + ')');
console.log(bar);
console.log('💰 ' + GREEN + 'Saved:           \$' + savedUSD.toFixed(3) + ' (' + savedPct.toFixed(1) + '%)' + RESET);
console.log(bar);
console.log('');
console.log('Full session cost and limits: /usage');
console.log('Reads Claude Code session JSONL (and subagents/) directly. No AI estimation.');
if (unknownModels && unknownModels.size > 0) {
  console.log('');
  console.log('⚠️  Unknown models (not counted): ' + Array.from(unknownModels).join(', '));
  console.log('    Update PRICING map in ~/.claude/hooks/hydra-token-math.js');
}
"
```

## Display

Print the output exactly as the script emits. Do not summarize or reformat.

## Notes

- `All-Opus baseline` is hypothetical cost if every turn had been the session's Opus generation.
- Stats are session-scoped. They cover the main transcript plus every `subagents/agent-*.jsonl` (Hydra heads and built-in agents such as general-purpose, Explore, Plan). Tiers are classified by model, not agent name, so Opus or Fable subagents add cost and no savings. `Subagents` counts transcripts that recorded at least one turn.
- Repeated content-block lines of one API message are counted once.
- Cache-read and cache-write prices are per generation (see the table above), not a fixed share of input.
- Session cost, plan limits and activity are in Claude Code's built-in `/usage`. This command shows only Hydra's per-tier split and savings.
