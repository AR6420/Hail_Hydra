# Changelog

All notable changes to the Hydra framework will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.6.1] - 2026-12-13

### Added
- **Gemini 4 pricing.** Hydrogen 4 ($1.50/$7.50, $0.075 cache read), Neon 4
  ($3/$15, $0.15) and Carbon 4 ($4/$20, $0.20). `gemini-4-argon` is billed as
  Carbon 4 (routed from 2026-12-15). Hydrogen 4 is a delegated tier. The
  savings baseline stays Gemini 3.1 Pro, and `/hydra:stats` notes when Neon 4
  or Carbon 4 turns are present.
- **Copilot `hail-hydra-<role>` custom agents.** Twelve agents installed to the
  Copilot agents directory, with `user-invocable: false` and no `model:` field,
  so they inherit the session model. The installer records them in its
  manifest, leaves same-name files it did not install untouched, and removes
  only recorded agents on uninstall.
- **Copilot docs.** `--usage-output-file` (per-agent `agentMetrics`),
  `--max-ai-credits`, `/goal ... --max-ai-credits` and `/limits`.
- **Gemini hook timeouts.** Installed hooks declare explicit timeouts:
  auto-guard 10 s, update check 10 s, notify 5 s.

### Changed
- **Codex pricing.** GPT-5.6 Sol is now $5/$0.50/$30 per MTok. Added pricing for
  `gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-5.4`,
  `gpt-5.4-mini`, `gpt-5.4-nano` and `gpt-5.2`. The default savings baseline is
  now `gpt-6.3-astra` ($8/$40). `gpt-6-terra`, Spark, `*-pro` and
  `codex-auto-review` remain unpriced.
- **Codex hook matcher.** Auto-guard now matches `apply_patch|Write|Edit|MultiEdit`.
  Run `/hooks` once in Codex to re-trust the hooks. They stay inert until then.
- **Gemini pricing and notes.** Gemini stats describe OAuth usage as request
  metering and say Antigravity CLI is the path for free and Google One users
  (moved 2026-06-18). Host Notes mention built-in agents and `/stats heatmap`
  (newer Gemini CLI versions). Flash 3.6/3.8 prices are unchanged.
- **Copilot model and commands.** Mid-tier model is `gpt-6.1-terra` (was
  `gpt-5.6-terra`). `/skills info` is now `/skills get`. Hooks wording says
  Hail Hydra does not install Copilot hooks, and the installer prompt text
  matches.

### Fixed
- **Claude stats and statusline include subagents.** `/hydra:stats` and the
  statusline count subagent transcripts, including built-in general-purpose and
  Explore agents, billed at their own model's rate. Delegation rate and savings
  are no longer near zero when Claude runs agents in the background. A new
  `Subagents` line in `/hydra:stats` shows the count.
- **Claude token counts no longer double.** Content-block lines that share one
  API `message.id` were counted once per line, roughly doubling turns, tokens
  and cost. Lines are now deduplicated per transcript file. Numbers drop
  compared with 2.6.0.
- **Codex stats include subagent rollouts.** Child rollouts created by
  `thread_spawn` are added to the session total, and an active-session lookup
  no longer picks a subagent rollout.
- **Codex auto-guard sees `apply_patch` edits.** Edits made through
  `apply_patch` now trigger the substantial-edit check.
- **Invalid Codex agent setting removed.** `sandbox_mode` is no longer written
  to agent TOML files. Read-only agents inherit the parent sandbox.

### Known limitations
- Copilot model IDs (`gpt-6.1-terra`, `gpt-6-luna`, `claude-haiku-5.5`,
  `claude-sonnet-5.5`) are inferred from display names. Copilot agent dispatch
  by the `/hail-hydra` skill has not been tested live.
- Gemini 3.6/3.8 Flash has a price change scheduled for 2027-01-01. It is not
  applied yet.
- Codex long-context price bands (above 272K input tokens) are not modeled.
- Gemini 4 main turns can show zero savings, because the baseline is still
  Gemini 3.1 Pro.

## [2.6.0] - 2026-12-12

### Added
- **Fable 5.2 pricing** ($8 in / $40 out, $0.20 cache read). Fable 5.2 and
  Mythos 5.2 turns were billed at Fable 5.1 rates before.

### Changed
- **Claude Code: Hydra waits for background subagents.** Claude Code runs
  subagents in the background. The protocol now dispatches each wave in one
  message, waits for every completion notification before verifying or
  reporting, and treats notifications as automated events, not user requests.
  Codex CLI and Gemini CLI keep the previous rule.
- **Claude Code: tiered work stays on Hydra agents.** The protocol steers Claude
  away from fork subagents (`/subtask`) and the built-in Explore agent, which run
  on the main session's model. Plan mode now uses hydra-scout.
- **Claude Code: per-agent effort and lean context.** Agents set `effort`
  (`low` on the cheap tier, `medium` on the mid tier). hydra-scout, hydra-guard
  and hydra-sentinel-scan set `omitClaudeMd: true` (Claude Code 2.1.271+): their
  prompt carries everything they need. `CLAUDE_CODE_EFFORT_LEVEL` still overrides.
- **Claude Code: `/hydra:stats` no longer repeats `/usage`.** The Turns and
  Actual cost lines are gone and the card points to `/usage`. Per-tier costs,
  delegation rate, all-Opus baseline and savings stay.

### Removed
- Strikethrough Was/Now display in Claude Code `/hydra:stats`.
  `HYDRA_STRIKETHROUGH` no longer has any effect.

### Fixed
- **Status line context warnings follow your auto-compact window.** On Claude
  Code 2.1.336+ the context percentage is relative to the auto-compact window,
  so the bar is now yellow from 50%, red from 75%, with "Nearing auto-compact"
  at 75% and "Compacting soon!" at 85%. Older versions recompute the percentage
  from `CLAUDE_CODE_AUTO_COMPACT_WINDOW` or `autoCompactWindow` in settings.
  With auto-compact disabled the warning reads "Context nearly full". The
  hardcoded "Auto-compact at 85%" text is gone.

### Security
- **Auto-guard no longer trusts codebase-map values (all hosts).** The risk
  note injected after substantial edits read `risk` and `dependents_count`
  from `.claude/hydra/codebase-map.json` unchecked, so a crafted map in a
  cloned repo could inject text into the model's context. `risk` must now be
  low/medium/high/critical, `dependents_count` a non-negative integer, and the
  edited file name is reduced to filename-safe characters.

## [2.5.3] - 2026-10-12

### Changed
- **Pricing updated to current Anthropic, OpenAI and Google list prices**
  (verified 2026-10-12). Claude pricing in `/hydra:stats` is now keyed by
  model generation, not family: Haiku 5.5 ($0.10/$0.50, $0.50/$2.50 for
  prompts over 100K tokens), Sonnet 5.5 and Sonnet 5 ($2/$10), Opus 5.5
  ($4/$20) and Fable/Mythos 5.1 (cache reads $0.25) are priced exactly, while
  older generations keep their own prices. Savings are measured against the
  Opus generation the session actually uses (Opus 5.5 if none).
- **Codex prices every GPT-6 model exactly** — `gpt-6-luna`, `gpt-6-sol`,
  `gpt-6.1-sol` and `gpt-6-astra`, plus the current GPT-5.6 Sol price. The
  savings baseline is the session's main model (default `gpt-6.1-sol`).
- **New per-tier defaults:**
  - Codex: cheap `gpt-6-luna`, mid `gpt-6-sol`.
  - Gemini: cheap `gemini-3.5-flash-lite` (2.5 models are closed to new
    users), mid `gemini-3.8-flash`.
  - Copilot: cheap `claude-haiku-5.5` then `gpt-6-luna`; mid
    `claude-sonnet-5.5` then `gpt-5.6-terra`.
- README savings tables recomputed for the new prices.

### Fixed
- Codex model matching was substring-based, so `gpt-6-sol`, `gpt-6.1-sol` and
  `gpt-6-luna` were billed at GPT-5.6 prices and `gpt-6-astra` went
  uncounted. Matching is now by exact model ID.
- `gemini-3.5-flash-lite` was billed as `gemini-3.5-flash`.
- `claude-mythos-preview` has no published price and is now reported as an
  unknown model instead of being billed at Fable prices.

## [2.5.2] - 2026-09-18

### Fixed
- **Cache-write billing corrected in `/hydra:stats`** — cache writes were
  billed at plain input price; Anthropic actually bills 5-minute writes at
  1.25× and 1-hour writes at 2× input. The Claude adapter now reads the
  per-TTL breakdown from session logs (`cache_creation.ephemeral_1h_input_tokens`)
  and prices each bucket correctly; legacy logs without the breakdown bill at
  1.25×. Hosts without a write surcharge (Gemini/Codex) are unchanged.
  Savings numbers were slightly overstated on cache-heavy sessions before this.

### Added
- **`maxTurns` runaway guards on all 10 agents** — cheap tier caps at 25
  turns, mid tier at 50, using Claude Code's native `maxTurns` frontmatter;
  the Gemini emitter carries it as gemini-cli's `max_turns`. Guards against
  unbounded subagent loops (the class of incident where a trivial task burns
  1M+ tokens), zero effect on normal runs.
- **Opt-in GitHub Copilot CLI support** via `--copilot`, installing to
  `~/.copilot/skills/hail-hydra` (or `$COPILOT_HOME`) globally, or
  `.github/skills/hail-hydra` with `--local`. Adds the 10 canonical roles
  plus architect/researcher on Copilot's native subagents, with cheap
  per-tier default models, task-local Turbo/Balanced/Economy modes, an
  in-task quality gate, explicit `/hail-hydra` utilities, a run receipt
  helper, and manifest-owned install/uninstall. Copilot hooks are deferred
  until upstream hook reliability bugs are fixed; quality gates and
  `--notify` run in-task/manually for now. Contributed by @hsurapur (#6).

### Changed
- **One savings number everywhere** — README headline, badges, and impact
  tables now all say ~50% (the sample session's real 51.5% is shown as the
  receipt); a terminal-style `/hydra:stats` demo graphic (`assets/`) leads the
  README; a new section explains why Hydra's bounded dispatch avoids the
  documented 3–7× subagent fan-out cost explosion; the Sentinel feature is
  framed as the answer to "did the cheap model's output hold up?".

## [2.5.1] - 2026-08-11

### Removed
- **`/hydra:verbose`** — removed entirely (command file, help/status listings,
  SKILL.md rows, README, and the `dispatch_log: verbose` config value). The
  dispatch log itself and `/hydra:quiet` are unchanged; say "show dispatch
  logs" to re-enable after quiet.
- **`/hydra:config`** — it showed a subset of `/hydra:status`, which now also
  prints the customize-path hint. Command count is 10 (was 12). The
  `hydra.config.md` file and its three knobs are unchanged.
- **`.claude-plugin/`** — unwired plugin-marketplace manifest that could not
  install anything; restorable from git history if a marketplace launch
  happens later.
- **Unwired config claims** — the "Custom Agent Overrides" section of
  `hydra.config.md` promised per-agent model overrides nothing reads; deleted
  (edit the agent file's `model:` line instead). `/hydra:quiet`'s claim to
  suppress the completion sound was unwired (the hook plays unconditionally);
  the claim is gone. `auto_guard: off` is now documented honestly as
  orchestrator-honored (the hook reminder still appears).
- **Phantom `/hydra:scout` command** — was listed in SKILL.md, stats, and the
  README but never existed; references now point at "use hydra-scout".
- **Second pricing table** — `references/model-capabilities.md` no longer
  carries hardcoded prices that drift; the PRICING map in
  `hydra-token-math.js` is the single source, `/hydra:stats` shows real costs.

### Changed
- **Completion sound is now fully event-driven** — on Claude Code the sound
  moved from a per-task prompt-level bash call (which the model could forget)
  to the `Stop` hook; the SKILL.md "run hydra-notify.js as your last action"
  section is gone. Gemini keeps its `Notification` hook, Codex its `notify`
  chain. Reinstalling scrubs the old Notification-event registration.
- **`/hydra:report` simplified** — the interactive wizard is now a short
  command that prints pre-filled GitHub issue links (bug / feature /
  feedback). Same destination, no guided Q&A.
- **Prompts modernized for the 2026 model families** — all 10 agent prompts
  and SKILL.md rewritten for current Claude / Gemini / Codex models: thinking-
  compression scaffolds deleted (built into modern models), threats and
  ALL-CAPS replaced by single reasoned rules, duplicate output formats merged
  into the one compressed contract, prose model names genericized to tier
  language. Shipped prompt text shrinks ~46% (SKILL.md 1171 → 616 lines,
  agents ~1700 → ~1020) — a direct per-session context-tax cut on all hosts.
- **Per-family overlays (thin, emitter-applied)** — Gemini agents append
  Google's official 2-line persistence + anti-hallucination directive; Codex
  mid-tier agents now pin `model_reasoning_effort = "medium"` (cheap tier
  already pinned `low`); Claude output is unchanged (source is Claude-native).
- **hydra-sentinel is read-only** — its unused `Write` grant (forbidden by its
  own instructions) is gone; on Codex it now emits `sandbox_mode = "read-only"`.
- **Codex skill no longer references `hydra-notify.js`** — that hook is never
  installed on Codex (the `config.toml` notify chain owns the sound); the
  emitter strips the section.
- **`/hydra:status` template refreshed** — 10 agents / 11 commands / 6 hooks
  with tier labels instead of pinned model names.
- **routing-guide.md deduplicated** — three overlapping example sets merged,
  the git-status routing contradiction fixed (hydra-git owns it).

### Fixed
- **npm package 62% smaller** (516.9 KB → 194.5 kB packed, 1.7 MB → 791 kB
  unpacked) — notification WAV re-encoded to mono 22.05 kHz
  PCM (201 KB → 50 KB ×4 copies) and the tarball no longer ships `src/hooks/`
  + `src/generator/` (never read at install/runtime). The README's
  `cp templates/...` instruction now uses a `curl` command that works for
  npx installs.

## [2.5.0] - 2026-08-10

### Breaking
- **Repository restructure — single-source `content/` + generated `dist/`** —
  All agents, commands, skills, and references now live once in `content/`
  and are emitted per host into `dist/<host>/` by `npm run build`. The
  hand-synced `npm-package/` mirror and `scripts/install.sh` are removed —
  `npx hail-hydra-cc` is the one supported install path.

### Added
- **Multi-host support: Gemini CLI and Codex CLI** — The installer now
  targets three hosts. Gemini CLI gets Markdown agents, TOML `/hydra:*`
  commands, hooks registered in `~/.gemini/settings.json`, and a `GEMINI.md`
  marker block. Codex CLI gets TOML agents, `$hydra-*` skills in
  `~/.agents/skills/`, hooks via `hooks.json` + `config.toml` marker blocks,
  and an `AGENTS.md` marker block (one-time `/hooks` trust review required).
  Agents pin to each host's own model tiers, and `/hydra:stats` prices them
  with host-native pricing.
- **New CLI flags** — `--agent=claude,gemini,codex` (aliases `--claude` /
  `--gemini` / `--codex`), `--all` (every detected agent), `--local` /
  `--both` scopes, `--yes` (non-interactive), `--dry-run`, and
  `--config-dir <path>`. `--global`, `--status`, and `--uninstall` behave as
  before, now host-aware.

### Fixed
- **Update banner was dead in v2.x** — the SessionStart check read VERSION
  from a path the installer never wrote, so the installed version stayed
  `unknown` and the `⚡ vX.Y.Z available` banner never appeared. VERSION is
  now read from `<base>/skills/hydra/VERSION` (project first, then global).
- **`⚠ Sentinel pending` indicator stuck on Windows** — the pending flag's
  producer and consumer used bash `${TMPDIR:-/tmp}` blocks that diverged
  from `os.tmpdir()` on Windows. All hooks now share
  `src/lib/sentinel-state.js`, keyed on `os.tmpdir()` everywhere.
- **Pricing keyed by tier + Fable tier added** — the PRICING map was keyed
  by model prefix (`claude-opus-4`, …) and went stale the moment the
  5-series shipped; it is now keyed by tier so `getTier()` is the single
  place that knows model IDs. `claude-fable-*` / `claude-mythos-*` turns
  were previously dropped into `unknownModels` and excluded from cost and
  delegation math; they now bill at the Fable tier ($10/$50 per MTok),
  excluded from delegated tiers.

## [2.4.2] - 2026-06-09

### Fixed
- **`/hydra:stats` now resolves sessions for project paths with underscores
  and special characters** (#4) — The session directory slug computation was
  stripping the leading dash that Claude Code includes in project directory
  names, causing "No session data" for affected paths. Slug now matches
  Claude Code's directory naming exactly. Thanks to @irodimus for the
  detailed report and verified fix.
- Hardened the fallback session-matching logic to normalize basenames
  consistently (underscores and special characters).

## [2.4.1] - 2026-05-26

### Fixed
- **Sentinel pending indicator now clears after scan completes** — The
  statusline previously showed a persistent `⚠ Sentinel pending (N files)`
  counter even after `hydra-sentinel-scan` had successfully verified the
  changes. Pending flag is cleared at scan completion and the counter no
  longer accumulates across the session.

### Added
- **`✅ Sentinel clean` confirmation in statusline** — After a successful
  sentinel scan, the statusline displays `✅ Sentinel clean` (green) for
  ~60 seconds before fading to quiet state. Provides positive feedback
  that verification ran and the session is clear.
- Auto-guard hook now invalidates the clean marker when new edits occur,
  so subsequent edits immediately revert the indicator to pending.

## [2.4.0] - 2026-05-22

### Added
- **Auto-verification on substantial code changes** — The hydra-auto-guard
  hook now injects a sentinel verification directive when changes are
  substantial (new files, MultiEdit batches, or edits affecting more than
  ~5 lines / 200 characters). Trivial edits don't trigger the hook.
- **`/hydra:stats` no-delegation guidance** — When a session has no
  subagent dispatches, `/hydra:stats` now shows actionable guidance on
  how to invoke Hydra explicitly instead of displaying empty savings.

### Changed
- **SKILL.md refocused** — Documentation of Hydra's capabilities updated
  to reflect the toolkit-with-touchpoints model. Slash commands and
  subagent dispatch guidance consolidated into clearer reference sections.
- **README repositioned** — Updated framing to highlight Hydra's role as
  a specialized toolkit with explicit invocation paths and one
  auto-verification touchpoint.
- **Installer deploys `commands/hydra/stfu.md` and `skills/stfu-agents/SKILL.md`**
  — `npm-package/src/files.js` and `installer.js` updated so fresh installs
  include the STFU slash command and skill file alongside the rest of the
  toolkit.

### Internal
- Mirror sync verified between canonical and npm-package paths
- No breaking changes
- Existing slash commands, agents, hooks, and skills all preserved

## [2.3.2] - 2026-05-17

### Added
- **Internal compression for subagents** — All Hydra subagents now run with
  compressed internal reasoning, in addition to the compressed final output
  introduced in v2.3.0. Intermediate prose ("Let me check...", "I'll
  examine...") is reduced significantly, lowering per-dispatch token costs
  with no change to the final summary returned to the orchestrator.
- **`/hydra:stfu` slash command and STFU-Agents skill** — Activates
  internal-thinking compression for every subagent dispatched in the
  session, regardless of source. Session-scoped, opt-in, no agent files
  modified at runtime.
- **System prompt refinement across all agents** — Trimmed redundancies,
  consolidated overlapping rules, and standardized output formats.

### Fixed
- **Statusline savings indicator path resolution** — Session JSONL slug
  computation now uses a more permissive character class, improving
  resolution accuracy across Windows path encodings and IDE-embedded
  terminals.

### Internal
- Slash command count: 11 → 12 (`/hydra:stfu` added)
- `scripts/install.sh` COMMANDS array and PACKAGE_VERSION refreshed
- Agent file mirror sync between canonical and npm-package paths re-verified

## [2.3.1] - 2026-05-09

### Added
- **Statusline savings indicator** — green `↓$X.XX` after the cost field,
  showing real USD saved vs an all-Opus baseline. Hidden when savings
  `<$0.01` or session has no delegations yet.
- **`/hydra:stats` retail-price effect** — strikethrough on hypothetical
  all-Opus cost, bold green on actual cost. Visually reinforces savings.
- **Shared `hooks/hydra-token-math.js` helper** — single source of truth
  for token parsing and savings math. Statusline and `/hydra:stats` both
  call it so numbers never disagree.
- **Terminal capability detection** — strikethrough auto-enabled on
  iTerm2, kitty, Alacritty, WezTerm, Windows Terminal, VS Code,
  Apple_Terminal. Auto-disabled on Git Bash (`MSYSTEM`) and Cygwin where
  rendering is inconsistent. User override: `HYDRA_STRIKETHROUGH=0|1`.
- 15-second in-memory cache on token math so statusline refreshes don't
  re-parse the full session JSONL on every tick.

### Fixed
- Statusline hides the savings field at session start when no delegations
  have happened yet (avoids `$0.00 ↓$0.00`).

### Notes
- Strikethrough is purely additive — terminals without support get a
  clean `Baseline / Actual cost` labeled fallback.
- Statusline savings match `/hydra:stats` exactly (shared codepath).

## [2.3.0] - 2026-05-06

### Added
- **`/hydra:stats`** — Real token tracking command. Reads Claude Code session
  JSONL directly to show actual token usage by model, delegation rate,
  actual cost, hypothetical all-Opus cost, and real savings in USD.
  No AI estimation. Cross-platform Node.js implementation works on Windows,
  macOS, and Linux. Respects `CLAUDE_CONFIG_DIR` env override.
- **Internal Compression Protocol** — two-tier compression strategy:
  - **Tier 1 (Orchestrator)**: Light compression of Opus responses. Drops
    filler, pleasantries, and hedging while keeping natural prose. Average
    user won't notice the difference.
  - **Tier 2 (Sub-Agents)**: Aggressive compression of subagent output.
    Structured terse output (tables, key:value, JSON). Sub-agent output
    goes to Opus, not the user, so this can be aggressive without UX impact.
- **Auto-Clarity rule** — orchestrator drops compression for security
  warnings, destructive operations, multi-step instructions, and
  onboarding/learning contexts. Safety-critical output stays full prose.

### Changed
- Slash commands increased from 10 to 11.
- Every subagent now has an "Output Format — Compressed (MANDATORY)" section
  in its system prompt with role-specific format hints.
- SKILL.md includes a new Response Compression Protocol — Orchestrator
  section near the top of the framework spec.

### Improved
- Subagent output ~60-70% smaller, allowing Opus's context to last longer
  in extended sessions.
- Orchestrator responses ~30-40% shorter without losing readability.
- Real token tracking lets users verify Hydra's savings claims with their
  own session data — no marketing fluff, just the numbers from Anthropic's
  API responses.

## [2.2.0] - 2026-04-11

### Added
- **`/hydra:preflight`** — Two-phase environment and compatibility validation
  command for new projects. Solves the "15-hour debugging session caused by a
  2-minute pre-flight check that never happened" problem.
  - **Phase 1 — `hydra-preflight` (Haiku 4.5):** Detects runtime versions, runs
    GPU/CUDA probe scripts (`torch.cuda.is_available()`, etc.), inventories
    installed packages, diffs `.env.example` against `.env`, verifies build
    tools, and checks service connectivity. Returns a structured
    `PREFLIGHT_INVENTORY` JSON.
  - **Phase 2 — `hydra-analyst` (Sonnet 4.6):** Cross-references the inventory
    against known compatibility matrices (PyTorch/CUDA, React/Next, Python/TF,
    Node/native addons). Produces three-state verdicts: ✅ COMPATIBLE,
    ⚠️ KNOWN RISK, ❌ CONFIRMED BREAK. Probe output is treated as ground truth
    over matrix knowledge.
  - Auto-suggests pinned-version fixes for ❌ verdicts. Flags unknown
    combinations as UNVERIFIED rather than silently passing.
- **`hydra-preflight`** agent (10th head) — Haiku 4.5; tools: Read, Bash, Glob.
- **Preflight rate** metric added to the Measuring Impact section in SKILL.md
  (target: 100% of new project sessions).

### Changed
- Agent count increased from 9 to 10. "The Nine Heads" → "The Ten Heads"
  throughout SKILL.md and README.md.
- Slash command count increased from 9 to 10.
- `npm-package/files/SKILL.md` resynced with top-level `SKILL.md` — this closes
  a pre-existing v2.1.1 drift where the "Blocking vs Non-Blocking Dispatch"
  → "Sequential vs Parallel Dispatch" rename had not been propagated to the
  npm-published copy.

## [2.1.1] — Bug Fix

### Fixed
- **Ghost message bug** (#2): Background agent dispatch (fire-and-forget) caused an
  empty user turn to appear in Claude Code after agent completion, triggering Claude
  to respond to nothing. All agents are now dispatched in parallel foreground mode —
  Opus waits for every dispatched agent before presenting results. Same speed benefit
  (agents still run simultaneously), no ghost messages.

### Changed
- `SKILL.md`: "Blocking vs Non-Blocking Dispatch" section renamed to
  "Sequential vs Parallel Dispatch". All fire-and-forget language removed.
  Parallel dispatch is now the model for independent agents running simultaneously.

## [2.1.0] - 2026-03-26

### Added
- **Codebase Map** — persistent JSON dependency map built by hydra-scout
  - File-level import/export tracking with automatic reverse indexing
  - Risk scores per file (low/medium/high/critical based on dependent count)
  - Environment variable index (tracks every env var reference across the codebase)
  - Test coverage mapping (covered/partial/untested per file)
  - Git hash staleness detection — incremental updates, only re-maps changed files
  - Stored at `.claude/hydra/codebase-map.json`, no external dependencies
- `/hydra:map` slash command — view summary, query blast radius, force rebuild
- Map-aware sentinel scanning — instant blast-radius lookups instead of grep
- Risk-based sentinel triggering — critical files always get deep analysis,
  low-risk files get fast-track acceptance
- Map-aware orchestration — Opus uses risk scores for smarter routing decisions

### Changed
- hydra-scout now builds and maintains the codebase map alongside exploration
- hydra-sentinel-scan uses map for dependency checks (falls back to grep if no map)
- hydra-sentinel reads map for blast radius context during deep analysis
- SKILL.md updated with Map-Aware Orchestration protocol
- Routing guide updated with map-aware examples
- Slash commands increased from 8 to 9

### Improved
- Sentinel scanning ~3-5x faster with map (JSON lookup vs grep)
- Sentinel scanning ~3-5x fewer tokens with map (reads only blast radius files)
- Scout exploration dramatically faster on repeat sessions (reads map, skips full scan)
- Risk-proportional verification reduces unnecessary sentinel runs on low-risk changes

## [2.0.3] - 2026-03-16

### Changed
- Replaced soft delegation guidelines with mandatory hard rules in SKILL.md
- Routing guide rewritten with agent-based examples and 7 mandatory delegation patterns
- Added Plan Mode behavior: built-in Explore ok for planning, Hydra agents for execution
- Added parallel dispatch enforcement for multi-file tasks
- Added delegation overhead budget (max 2-3 self-handled tasks per session)
- Added dispatch log accountability showing delegation vs direct ratio

## [2.0.2] - 2026-03-15

### Fixed
- Enforce sentinel execution with 3-layer trigger system
- Sentinel pipeline now fires reliably on all code changes

## [2.0.1] - 2026-03-11

### Fixed
- Skip overwrite prompt in non-interactive mode (`--global`/`--local`/`--both`)

## [2.0.0] - 2026-03-11

### Added
- hydra-sentinel-scan (Haiku 4.5) — fast integration sweep after code changes
- hydra-sentinel (Sonnet 4.6) — deep integration analysis when issues found
- Persistent agent memory (`memory: project`) across all 9 agents
- Orchestrator memory via CLAUDE.md Hydra Notes
- Sentinel Protocol in SKILL.md — two-tier verification pipeline
- Post-Code-Change Pipeline — code changes held until sentinel + guard complete
- Fix decision tree: auto-fix trivial, offer medium, report complex
- Compaction warning in statusline at 70%+ context usage

### Changed
- Agent count increased from 7 to 9
- All agent frontmatter updated with `memory: project`
- SKILL.md substantially rewritten with Sentinel Protocol and Orchestrator Memory
- README overhauled with Sentinel section, Memory section, updated features, new FAQ

### Breaking
- Code changes now block until sentinel + guard verification completes

## [1.2.3] - 2026-03-08

### Changed
- CI: Publish to both npm and GitHub Packages on release
- CI: Gracefully skip publish if version already exists

### Added
- npm lifetime downloads badge in README

## [1.2.2] - 2026-03-05

### Fixed
- Remove model annotations from agent name fields (was causing display issues)
- Target npmjs.com registry instead of GitHub Packages

## [1.2.1] - 2026-02-24

### Fixed
- Move skill to `skills/hydra/`, update frontmatter description
- Add hydra-guard & hydra-git agents, dynamic version, fix head count display

### Added
- GitHub Packages publish workflow

### Changed
- npm package README corrected to show `skills/hydra/` install tree

## [1.1.0] - 2026-02-23

### Added
- npx installer package (`npx hail-hydra-cc`)
- 7 specialized agents (scout, runner, scribe, guard, git, coder, analyst)
- Auto-guard system
- Configuration system (`hydra.config.md`)
- "Why I Built This" section in README

### Changed
- Corrected pricing information

## [1.0.0] - 2026-02-18

### Added
- Initial release
- SKILL.md orchestrator instructions
- Reference documents (routing guide, model capabilities)
- Wave execution, verification reports, handoff protocol
- 4 orchestrator-level speed optimizations

[2.6.1]: https://github.com/AR6420/Hail_Hydra/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/AR6420/Hail_Hydra/compare/v2.5.3...v2.6.0
[2.2.0]: https://github.com/AR6420/Hail_Hydra/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/AR6420/Hail_Hydra/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/AR6420/Hail_Hydra/compare/v2.0.3...v2.1.0
[2.0.3]: https://github.com/AR6420/Hail_Hydra/compare/v2.0.0...v2.0.3
[2.0.2]: https://github.com/AR6420/Hail_Hydra/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/AR6420/Hail_Hydra/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/AR6420/Hail_Hydra/compare/v1.2.3...v2.0.0
[1.2.3]: https://github.com/AR6420/Hail_Hydra/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/AR6420/Hail_Hydra/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/AR6420/Hail_Hydra/compare/v1.1.0...v1.2.1
[1.1.0]: https://github.com/AR6420/Hail_Hydra/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/AR6420/Hail_Hydra/releases/tag/v1.0.0
