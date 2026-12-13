#!/usr/bin/env node

// Shared helper: parse Claude Code session JSONL, compute per-tier usage,
// actual cost, and savings vs all-Opus baseline.
//
// Used by:
//   - hydra-statusline.js (installed sibling; cached, every refresh)
//   - commands/hydra/stats.md (fresh, on /hydra:stats invocation)
//
// Counts the main transcript plus <session>/subagents/agent-*.jsonl, deduped
// by message.id (one API message spans several lines).
//
// This is the CLAUDE CODE host assembly: Anthropic pricing + tier map +
// ~/.claude session-log discovery, on top of the host-agnostic math in
// lib/token-math-core. The exported API is stable — do not rename fields.

const fs = require('fs');
const path = require('path');
const os = require('os');

const { tierCost, emptyStats, makeSummary } = require('../../lib/token-math-core');

// Keyed by GENERATION (current prices, verified 2026-12): point releases of
// one generation share a price, but generations within a family differ.
// getGeneration() owns the model→generation mapping via GENERATIONS below;
// only add an entry when Anthropic publishes a new price.
// USD per 1M tokens. cacheWrite = 5-min TTL write, cacheWrite1h = 1-hour TTL
// write, cacheRead = cache hit.
const PRICING = {
  'haiku-4.5':      { input: 1,    output: 5,    cacheWrite: 1.25,  cacheWrite1h: 2,    cacheRead: 0.10 },
  // Haiku 5.5 bills by request size: prompts over 100k tokens use the long band.
  'haiku-5.5':      { input: 0.10, output: 0.50, cacheWrite: 0.125, cacheWrite1h: 0.20, cacheRead: 0.01 },
  'haiku-5.5-long': { input: 0.50, output: 2.50, cacheWrite: 0.625, cacheWrite1h: 1.00, cacheRead: 0.05 },
  'sonnet-4':       { input: 3,    output: 15,   cacheWrite: 3.75,  cacheWrite1h: 6,    cacheRead: 0.30 },
  'sonnet-5':       { input: 2,    output: 10,   cacheWrite: 2.50,  cacheWrite1h: 4,    cacheRead: 0.20 },
  'sonnet-5.5':     { input: 2,    output: 10,   cacheWrite: 2.50,  cacheWrite1h: 4,    cacheRead: 0.10 },
  'opus-4':         { input: 15,   output: 75,   cacheWrite: 18.75, cacheWrite1h: 30,   cacheRead: 1.50 },
  'opus-4.5':       { input: 5,    output: 25,   cacheWrite: 6.25,  cacheWrite1h: 10,   cacheRead: 0.50 },
  'opus-5.5':       { input: 4,    output: 20,   cacheWrite: 5,     cacheWrite1h: 8,    cacheRead: 0.20 },
  'fable-5':        { input: 10,   output: 50,   cacheWrite: 12.5,  cacheWrite1h: 20,   cacheRead: 1.00 },
  'fable-5.1':      { input: 10,   output: 50,   cacheWrite: 12.5,  cacheWrite1h: 20,   cacheRead: 0.25 },
  'fable-5.2':      { input: 8,    output: 40,   cacheWrite: 10,    cacheWrite1h: 16,   cacheRead: 0.20 }
};

// Per family, [minVersionCode, generation] newest first; version code is
// major*100+minor. The first threshold the model reaches wins, so newer
// unknown point releases fall to the newest known generation; anything below
// the lowest threshold (e.g. claude-haiku-3-5) is an unknown model.
const GENERATIONS = {
  haiku:  [[505, 'haiku-5.5'], [405, 'haiku-4.5']],
  sonnet: [[505, 'sonnet-5.5'], [500, 'sonnet-5'], [400, 'sonnet-4']],
  opus:   [[505, 'opus-5.5'], [405, 'opus-4.5'], [400, 'opus-4']],
  fable:  [[502, 'fable-5.2'], [501, 'fable-5.1'], [500, 'fable-5']]
};
// (?![0-9]) keeps a date suffix (claude-opus-4-20250514) from reading as a minor.
const MODEL_RE = /^claude-(haiku|sonnet|opus|fable|mythos)-(\d+)(?:-(\d{1,2})(?![0-9]))?/;
const HAIKU_LONG_PROMPT = 100000;

// Report families. Fable is deliberately excluded from delegation — it costs
// more than Opus, so routing to it is an escalation, not a delegation.
const TIERS = ['haiku', 'sonnet', 'opus', 'fable'];
const DELEGATED_TIERS = ['haiku', 'sonnet'];
// Baseline generation when the session used no Opus at all.
const DEFAULT_BASELINE_GEN = 'opus-5.5';

const pricingConfig = { PRICING, TIERS, DELEGATED_TIERS, baselineTier: DEFAULT_BASELINE_GEN };

// → { family, gen }, or null for unknown models. mythos-preview has no
// published price, so it stays unknown rather than borrowing Fable's.
function getGeneration(model) {
  const m = MODEL_RE.exec(model || '');
  if (!m) return null;
  const family = m[1] === 'mythos' ? 'fable' : m[1];
  const code = Number(m[2]) * 100 + Number(m[3] || 0);
  const hit = GENERATIONS[family].find(([min]) => code >= min);
  return hit ? { family, gen: hit[1] } : null;
}

// Haiku 5.5's band is decided per request from the full prompt size.
function lineGen(gen, u) {
  if (gen !== 'haiku-5.5') return gen;
  const prompt = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  return prompt > HAIKU_LONG_PROMPT ? 'haiku-5.5-long' : gen;
}

// Generation price for a model (Haiku 5.5: the <=100k band).
function getPrice(model) {
  const g = getGeneration(model);
  return g ? PRICING[g.gen] : null;
}

function getTier(model) {
  const g = getGeneration(model);
  return g ? g.family : null;
}

function findActiveSessionFile() {
  try {
    const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const projectsDir = path.join(configDir, 'projects');
    if (!fs.existsSync(projectsDir)) return null;

    const cwd = process.cwd();
    // Claude Code names project dirs by replacing every non-alphanumeric char
    // (including the leading separator) with '-'. Match that exactly — do NOT
    // strip the leading dash, or exact matches fail for underscore/special paths.
    const slug = cwd.replace(/[^a-zA-Z0-9-]/g, '-');

    let sessionDir = path.join(projectsDir, slug);
    if (!fs.existsSync(sessionDir)) {
      const all = fs.readdirSync(projectsDir);
      // Normalize basename the same way (underscores/specials → dashes) so the
      // endsWith fallback compares like-for-like.
      const baseSlug = path.basename(cwd).replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
      const match = all.find(d => d === slug)
                 || all.find(d => d.toLowerCase() === slug.toLowerCase())
                 || all.find(d => d.toLowerCase().endsWith(baseSlug));
      if (!match) {
        if (process.env.HYDRA_DEBUG === '1') {
          console.error('[hydra-token-math] No session dir matched.');
          console.error('  cwd:', cwd);
          console.error('  computed slug:', slug);
          console.error('  projects dir contents:',
            fs.existsSync(projectsDir) ? fs.readdirSync(projectsDir).slice(0, 10) : '(none)');
        }
        return null;
      }
      sessionDir = path.join(projectsDir, match);
    }

    const files = fs.readdirSync(sessionDir)
      .filter(f => f.endsWith('.jsonl'))
      .map(f => ({ p: path.join(sessionDir, f), m: fs.statSync(path.join(sessionDir, f)).mtimeMs }))
      .sort((a, b) => b.m - a.m);

    return files.length > 0 ? files[0].p : null;
  } catch (e) {
    return null;
  }
}

// <session>.jsonl -> <session>/subagents/agent-*.jsonl. Flat dir; nested
// spawns (spawnDepth>1) are assumed to land in the same dir. ponytail: not recursive.
function subagentFiles(sessionFile) {
  const dir = path.join(sessionFile.replace(/\.jsonl$/, ''), 'subagents');
  try {
    return fs.readdirSync(dir).filter(f => /^agent-.+\.jsonl$/.test(f)).sort().map(f => path.join(dir, f));
  } catch (e) { return []; }   // no dir = no subagents
}

// 'hydra' when the sibling meta.json agentType starts with hydra-; else 'other'.
function agentKind(file) {
  try {
    const t = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')).agentType || '';
    return /^hydra-/.test(t) ? 'hydra' : 'other';
  } catch (e) { return 'other'; }
}

// One transcript -> additive tallies. One API message is logged once per
// content block (same message.id and usage on each line), so lines are deduped
// by message.id per file (last wins); lines without an id are always counted.
// Tiers come from message.model, not the agent name.
const OPUS_GENS = GENERATIONS.opus.map(([, g]) => g);

function parseFile(file, isMain) {
  const r = { stats: emptyStats(TIERS), baseline: {}, opusTurns: {}, unknown: [], turns: 0, kind: null };
  for (const tier of TIERS) {
    r.stats[tier].cost = 0;
    r.stats[tier].cache_create_1h = 0;
    r.baseline[tier] = {};
    for (const og of OPUS_GENS) r.baseline[tier][og] = 0;
  }
  const byId = new Map();
  let n = 0;
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes('"usage"')) continue;
      try {
        const obj = JSON.parse(line);
        if (obj.type !== 'assistant' || !obj.message || !obj.message.usage) continue;
        byId.set(obj.message.id || ('#' + n++), obj.message);
      } catch (e) { /* skip malformed line */ }
    }
  } catch (e) { /* file unreadable */ }

  for (const msg of byId.values()) {
    const model = msg.model || '';
    const g = getGeneration(model);
    if (!g) { if (model && !r.unknown.includes(model)) r.unknown.push(model); continue; }
    const st = r.stats[g.family];
    const u = msg.usage;
    const lineUsage = {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      cache_read: u.cache_read_input_tokens || 0,
      cache_create: u.cache_creation_input_tokens || 0,
      cache_create_1h: (u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0
    };
    st.cost += tierCost(lineUsage, PRICING[lineGen(g.gen, u)]);
    for (const og of OPUS_GENS) r.baseline[g.family][og] += tierCost(lineUsage, PRICING[og]);
    if (g.family === 'opus') r.opusTurns[g.gen] = (r.opusTurns[g.gen] || 0) + 1;
    st.input        += lineUsage.input;
    st.output       += lineUsage.output;
    st.cache_read   += lineUsage.cache_read;
    st.cache_create += lineUsage.cache_create;
    // Newer session logs break cache writes down by TTL; track the 1-hour
    // subset so tierCost can bill it at 2x instead of 1.25x. Legacy logs
    // without the breakdown bill the whole lump at 1.25x (5-min default).
    st.cache_create_1h += lineUsage.cache_create_1h;
    st.turns        += 1;
    r.turns         += 1;
  }
  if (!isMain && r.turns > 0) r.kind = agentKind(file);
  return r;
}

// Disk cache: the statusline spawns a fresh node per refresh, so finished
// transcripts are parsed once and reused while size+mtime match. Keyed by
// path; failure-silent (any error just means a reparse).
// Per-user name: /tmp is shared on Linux.
function cacheUser() {
  try { return typeof process.getuid === 'function' ? String(process.getuid()) : os.userInfo().username; }
  catch (e) { return 'u'; }
}
const CACHE_FILE = path.join(os.tmpdir(), 'hydra-token-cache-v1-' + cacheUser().replace(/[^\w.-]/g, '_') + '.json');
const CACHE_MAX = 400;
// Cached rows carry dollar costs, so a price change must invalidate them.
const CACHE_FP = require('crypto').createHash('sha1').update(JSON.stringify([PRICING, GENERATIONS])).digest('hex').slice(0, 12);
let _disk = null;
let _diskDirty = false;

function loadDisk() {
  if (_disk) return _disk;
  try { _disk = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (e) { _disk = null; }
  if (!_disk || typeof _disk !== 'object' || Array.isArray(_disk) || _disk._fp !== CACHE_FP ||
      Object.keys(_disk).length > CACHE_MAX + 1) _disk = { _fp: CACHE_FP };
  return _disk;
}

// A cache entry is reused only if every number is finite and non-negative.
const okNum = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function validResult(r) {
  if (!r || typeof r !== 'object' || !r.stats || !r.baseline || !r.opusTurns) return false;
  if (!Number.isSafeInteger(r.turns) || r.turns < 0) return false;
  if (!(r.kind === null || r.kind === 'hydra' || r.kind === 'other')) return false;
  if (!Array.isArray(r.unknown) || !r.unknown.every(m => typeof m === 'string')) return false;
  if (!Object.values(r.opusTurns).every(okNum)) return false;
  for (const tier of TIERS) {
    const st = r.stats[tier], b = r.baseline[tier];
    if (!st || typeof st !== 'object' || !Object.values(st).every(okNum)) return false;
    if (!b || !OPUS_GENS.every(og => okNum(b[og]))) return false;
  }
  return true;
}

function parseFileCached(file, isMain) {
  let st;
  try { st = fs.statSync(file); } catch (e) { return parseFile(file, isMain); }
  const disk = loadDisk();
  const hit = disk[file];
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs && hit.main === isMain && validResult(hit.r)) return hit.r;
  const r = parseFile(file, isMain);
  disk[file] = { size: st.size, mtimeMs: st.mtimeMs, main: isMain, r };
  _diskDirty = true;
  return r;
}

function saveDisk() {
  if (!_diskDirty) return;
  _diskDirty = false;
  try {
    try { if (fs.lstatSync(CACHE_FILE).isSymbolicLink()) return; } catch (e) { /* absent is fine */ }
    const tmp = CACHE_FILE + '.' + process.pid + '.' + require('crypto').randomBytes(6).toString('hex');
    fs.writeFileSync(tmp, JSON.stringify(_disk), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, CACHE_FILE);
  } catch (e) { /* cache is best-effort */ }
}

// Counts the main transcript plus every subagent transcript.
function parseSession(sessionFile) {
  const stats = emptyStats(TIERS);
  const unknownModels = new Set();
  const subagents = { count: 0, hydra: 0, other: 0 };
  const opusTurns = {};
  const baseline = {};
  let totalTurns = 0;
  for (const tier of TIERS) {
    stats[tier].cost = 0;
    stats[tier].cache_create_1h = 0;
    baseline[tier] = {};
    for (const og of OPUS_GENS) baseline[tier][og] = 0;
  }

  for (const file of [sessionFile, ...subagentFiles(sessionFile)]) {
    const isMain = file === sessionFile;
    const r = parseFileCached(file, isMain);
    for (const tier of TIERS) {
      for (const k of Object.keys(r.stats[tier])) stats[tier][k] = (stats[tier][k] || 0) + r.stats[tier][k];
      for (const og of OPUS_GENS) baseline[tier][og] += r.baseline[tier][og];
    }
    for (const og of Object.keys(r.opusTurns)) opusTurns[og] = (opusTurns[og] || 0) + r.opusTurns[og];
    for (const m of r.unknown) unknownModels.add(m);
    totalTurns += r.turns;
    if (r.kind) { subagents.count++; subagents[r.kind]++; }
  }
  saveDisk();

  // Baseline = the session's most-used Opus generation (by turns).
  let baselineGen = DEFAULT_BASELINE_GEN;
  for (const og of OPUS_GENS) {
    if ((opusTurns[og] || 0) > (opusTurns[baselineGen] || 0)) baselineGen = og;
  }
  for (const tier of TIERS) stats[tier].baselineCost = baseline[tier][baselineGen];

  return { stats, totalTurns, unknownModels, baselineGen, subagents };
}

// Aggregated stats carry no per-line generation, so this prices them at the
// default baseline (Opus 5.5); parseSession's baselineCost is the exact figure.
function asOpusCost(s) {
  return tierCost(s, PRICING[DEFAULT_BASELINE_GEN]);
}

function computeSummary() {
  const sessionFile = findActiveSessionFile();
  if (!sessionFile) return { available: false };

  const { stats, totalTurns, unknownModels, subagents } = parseSession(sessionFile);
  if (totalTurns === 0) return { available: false };

  const summary = makeSummary({ stats, totalTurns, unknownModels, sessionFile, pricing: pricingConfig });
  summary.subagents = subagents;
  return summary;
}

let _cache = null;
let _cacheExpiry = 0;
const CACHE_TTL_MS = 15000;

function computeSummaryCached() {
  const now = Date.now();
  if (_cache && now < _cacheExpiry) return _cache;
  _cache = computeSummary();
  _cacheExpiry = now + CACHE_TTL_MS;
  return _cache;
}

module.exports = {
  computeSummary,
  computeSummaryCached,
  parseSession,
  subagentFiles,
  CACHE_FILE,
  findActiveSessionFile,
  tierCost,
  asOpusCost,
  getTier,
  getPrice,
  getGeneration,
  PRICING,
  TIERS,
  DELEGATED_TIERS
};
