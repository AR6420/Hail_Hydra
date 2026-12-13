'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { writeFileAtomic } = require('../fsutil');

const DIST = path.resolve(__dirname, '..', '..', '..', 'dist', 'copilot');
const SKILL = path.join('skills', 'hail-hydra');
const MANIFEST = '.hydra-manifest.json';
const OWNED_FILE = /^(?:SKILL\.md|VERSION|references\/(?:roles\.json|hydra-[a-z-]+\.md)|scripts\/hydra-(?:control|usage)\.js)$/;
const AGENT_FILE = /^hail-hydra-[a-z-]+\.agent\.md$/;
const AGENTS = 'agents';

function checkPath(base, relative) {
  let current = path.resolve(base);
  for (const part of relative.split(/[\\/]/)) {
    current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) {
        throw new Error(`Refusing to follow a symlink in the Copilot payload: ${current}`);
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
}

function configDir(override) {
  return override || process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
}

function localDir() {
  return path.join(process.cwd(), '.github');
}

function bases(scope, override) {
  const global = [configDir(override), 'Global Copilot'];
  const local = [localDir(), 'Local Copilot'];
  if (scope === 'global') return [global];
  if (scope === 'local') return [local];
  if (scope === 'both') {
    const normalize = (dir) => process.platform === 'win32'
      ? path.resolve(dir).toLowerCase() : path.resolve(dir);
    return normalize(global[0]) === normalize(local[0]) ? [global] : [global, local];
  }
  throw new Error(`Unsupported Copilot scope '${scope}'`);
}

function distFiles(dir = path.join(DIST, SKILL), prefix = '') {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return entries.flatMap((entry) => {
    const relative = prefix + entry.name;
    return entry.isDirectory()
      ? distFiles(path.join(dir, entry.name), relative + '/')
      : [relative];
  }).sort();
}

function distAgents() {
  try {
    return fs.readdirSync(path.join(DIST, AGENTS)).filter((name) => AGENT_FILE.test(name)).sort();
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

// Returns { files, agents } from the manifest, or null when none is installed.
function recordedFiles(base) {
  checkPath(base, path.join(SKILL, MANIFEST));
  const file = path.join(base, SKILL, MANIFEST);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Cannot parse Copilot Hydra manifest ${file}: ${err.message}`);
  }
  if (!manifest || manifest.host !== 'copilot' || !Array.isArray(manifest.files) ||
      manifest.files.some((name) => typeof name !== 'string' || !OWNED_FILE.test(name)) ||
      (manifest.agents !== undefined && (!Array.isArray(manifest.agents) ||
        manifest.agents.some((name) => typeof name !== 'string' || !AGENT_FILE.test(name))))) {
    throw new Error(`Invalid Copilot Hydra manifest ${file}; no files removed`);
  }
  return { files: manifest.files, agents: manifest.agents || [] };
}

function buildManifest(base, version) {
  const skillEntries = distFiles().map((file) => {
    if (!OWNED_FILE.test(file)) throw new Error(`Unexpected Copilot payload file '${file}'`);
    return {
      absPath: path.join(DIST, SKILL, file),
      dest: path.join(base, SKILL, file),
      display: path.join(SKILL, file),
      ...(file === 'VERSION' ? { content: version + '\n' } : {}),
    };
  });
  const agentEntries = distAgents().map((file) => ({
    absPath: path.join(DIST, AGENTS, file),
    dest: path.join(base, AGENTS, file),
    display: path.join(AGENTS, file),
    agent: file,
  }));
  return [...skillEntries, ...agentEntries];
}

function install({ scope, configDirOverride, version, log }) {
  for (const [base, label] of bases(scope, configDirOverride)) {
    const all = buildManifest(base, version);
    if (!all.length) throw new Error("Copilot payload missing; run 'npm run build' first");
    for (const entry of all) checkPath(base, path.relative(base, entry.dest));
    checkPath(base, path.join(SKILL, MANIFEST));
    // An unreadable old manifest grants no ownership: differing agent files are then preserved.
    let owned = [];
    try {
      owned = (recordedFiles(base) || { agents: [] }).agents;
    } catch (err) {
      owned = [];
    }
    const skipped = new Set();
    for (const entry of all) {
      if (!entry.agent || owned.includes(entry.agent) || !fs.existsSync(entry.dest)) continue;
      if (fs.readFileSync(entry.dest, 'utf8') !== fs.readFileSync(entry.absPath, 'utf8')) skipped.add(entry);
    }
    const entries = all.filter((entry) => !skipped.has(entry));
    log.header(`${label} (${base})`);
    for (const entry of skipped) {
      log.warn(`Kept existing ${entry.display}: not installed by Hail Hydra, so it was not overwritten.`);
    }
    // Record ownership first so uninstall also handles an interrupted install.
    fs.mkdirSync(path.join(base, SKILL), { recursive: true });
    writeFileAtomic(path.join(base, SKILL, MANIFEST), JSON.stringify({
      host: 'copilot',
      version,
      files: entries.filter((entry) => !entry.agent)
        .map((entry) => path.relative(path.join(base, SKILL), entry.dest).split(path.sep).join('/')),
      agents: entries.filter((entry) => entry.agent).map((entry) => entry.agent),
    }, null, 2) + '\n');
    for (const entry of entries) {
      fs.mkdirSync(path.dirname(entry.dest), { recursive: true });
      writeFileAtomic(entry.dest, entry.content === undefined
        ? fs.readFileSync(entry.absPath, 'utf8') : entry.content);
      log.file(entry.display, true);
    }
  }
  return { anyFailed: false, statusLineConfigured: false };
}

function uninstallTargets(override) {
  const targets = [];
  for (const [base, label] of bases('both', override)) {
    const manifest = recordedFiles(base);
    if (!manifest) continue;
    const files = new Set([...manifest.files, MANIFEST]);
    for (const file of files) {
      if (file !== MANIFEST && !OWNED_FILE.test(file)) {
        throw new Error(`Unexpected Copilot payload file '${file}'`);
      }
      checkPath(base, path.join(SKILL, file));
      const dest = path.join(base, SKILL, file);
      if (fs.existsSync(dest)) targets.push({ dest, display: dest, label });
    }
    for (const agent of manifest.agents) {
      checkPath(base, path.join(AGENTS, agent));
      const dest = path.join(base, AGENTS, agent);
      if (fs.existsSync(dest)) targets.push({ dest, display: dest, label });
    }
  }
  return targets;
}

function status(override) {
  const result = {};
  for (const [base, label] of bases('both', override)) {
    const manifest = recordedFiles(base) || { files: [], agents: [] };
    const files = [...new Set([...distFiles(), ...manifest.files])];
    const agents = [...new Set([...distAgents(), ...manifest.agents])];
    const versionFile = path.join(base, SKILL, 'VERSION');
    result[label] = {
      installed: files.filter((file) => fs.existsSync(path.join(base, SKILL, file))).length +
        agents.filter((file) => fs.existsSync(path.join(base, AGENTS, file))).length,
      total: files.length + agents.length,
      version: fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : null,
    };
  }
  return result;
}

module.exports = {
  id: 'copilot',
  label: 'GitHub Copilot CLI',
  distDir: DIST,
  payloadEntry: path.join(SKILL, 'SKILL.md'),
  automaticHooks: false,
  configDir,
  localDir,
  detect: () => fs.existsSync(configDir()),
  buildManifest,
  install,
  plan: (scope, override, version) => bases(scope, override).flatMap(([base]) =>
    [...buildManifest(base, version).map((entry) => entry.dest), path.join(base, SKILL, MANIFEST)]),
  hasAnyInstalled: (scope, override) => bases(scope, override).some(([base]) =>
    fs.existsSync(path.join(base, SKILL, 'SKILL.md'))),
  uninstallTargets,
  uninstallExtras() {},
  status,
  postInstallNotes: () => {
    const notes = [
      'Run /skills reload in the current Copilot session, then /skills get hail-hydra.',
      'Use /hail-hydra <task> for this request only; unprefixed messages use the normal agent.',
      'Task modes: --mode turbo, balanced (default), or economy; your main model stays selected.',
      'Worker roles default to a cheap model per tier (see roles.json); your main model keeps reasoning.',
      'Hail Hydra does not install Copilot hooks; quality gates and --notify run in-task or manually.',
      'Custom agents hail-hydra-* are installed in the agents directory next to the skill (see /agent or ' +
        '/subagents); they inherit the session model and only run when /hail-hydra dispatches them.',
      'Role model IDs in roles.json are defaults inferred from display names; check exact IDs with /model.',
    ];
    if (fs.existsSync(path.join(process.cwd(), '.claude', 'skills', 'hydra'))) {
      notes.push("Copilot also loads a project's .claude/skills/ and .claude/agents/. A repo-local Claude " +
        'Code Hydra install (.claude/skills/hydra/, auto-activating, and .claude/agents/hydra-*.md) will ' +
        'also be visible inside Copilot — install Claude Hydra globally, or remove the local copy, in ' +
        'repos where you use /hail-hydra. Copilot agents are named hail-hydra-*, so they do not collide with ' +
        'Claude hydra-* agents.');
    }
    return notes;
  },
};
