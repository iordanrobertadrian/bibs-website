#!/usr/bin/env node
// Claude project kit: the automation behind CLAUDE.md. No dependencies, Node 18+.
//
// Hooks (called by .claude/settings.json, JSON on stdin):
//   session-start  prints STATUS.md, the git state and which docs lag behind the code
//   stop           sends Claude back once when code changed but its docs did not
//   pre-tool       checks git commit / git push commands before they run
// By hand:
//   check                          full report: stale docs, unmapped code, missing or oversized files
//   ack <reason> -- <file...>      records that these changes need no documentation update
//
// This is a safety net for honest mistakes, not a security boundary: a command hidden in a script
// is not seen. State lives in <git dir>/claude-kit and is never committed.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTEXT_LIMIT = 9000; // Claude Code cuts hook output at 10,000 characters
const DAY = 24 * 60 * 60 * 1000;

// ---------- small helpers ----------

function git(root, args, { raw = false } = {}) {
  try {
    const out = execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return raw ? out : out.trim();
  } catch {
    return null;
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function globToRegExp(glob) {
  let out = '';
  let braces = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') {
      out += '(?:';
      braces++;
    } else if (c === '}' && braces) {
      out += ')';
      braces--;
    } else if (c === ',' && braces) out += '|';
    else out += c.replace(/[.+^$()|[\]\\}]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const globCache = new Map();
function matches(file, globs = []) {
  return globs.some((glob) => {
    if (!globCache.has(glob)) globCache.set(glob, globToRegExp(glob));
    return globCache.get(glob).test(file);
  });
}

// ---------- project ----------

function loadProject(root) {
  const config = readJson(join(root, '.claude', 'kit.json'), null);
  if (!config || config.repos) return null;
  return {
    root,
    name: config.project ?? root.split(/[\\/]/).pop(),
    docsDir: 'docs/claude',
    codeRoots: [],
    ignore: [],
    areas: [],
    commit: {},
    push: 'ask',
    secretAllow: [],
    staleAfterCommits: 5,
    maxDocKb: 15,
    ...config,
  };
}

/** The projects this session covers: this repo, or every child listed in a workspace's `repos`. */
function projects() {
  const config = readJson(join(HOME, '.claude', 'kit.json'), {});
  const roots = config.repos ? config.repos.map((repo) => join(HOME, repo)) : [HOME];
  return roots.map(loadProject).filter(Boolean);
}

function stateDir(project) {
  const gitDir = git(project.root, ['rev-parse', '--absolute-git-dir']);
  if (!gitDir) return null;
  const dir = join(gitDir, 'claude-kit');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function hashFile(root, file) {
  const path = join(root, file);
  if (!existsSync(path) || !statSync(path).isFile()) return 'deleted';
  return createHash('sha1').update(readFileSync(path)).digest('hex');
}

/** Every file that differs from HEAD, untracked ones included. */
function dirtyFiles(project) {
  const out = git(project.root, ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { raw: true });
  if (!out) return [];
  const parts = out.split('\0');
  const files = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    files.push(parts[i].slice(3));
    // A rename or copy is followed by the old path.
    if (/[RC]/.test(parts[i].slice(0, 2))) files.push(parts[++i]);
  }
  return files;
}

// ---------- which docs are missing ----------

const isCode = (project, file) =>
  !matches(file, project.ignore) &&
  (matches(file, project.codeRoots) || project.areas.some((area) => matches(file, area.code)));

/**
 * Code files whose docs did not change with them, grouped by area.
 * `changed` is the set being judged (working tree or index).
 */
function undocumented(project, changed) {
  const dir = stateDir(project);
  const acks = dir ? readJson(join(dir, 'acks.json'), {}) : {};
  const changedDocs = new Set(changed);
  const groups = new Map();
  for (const file of changed) {
    if (!isCode(project, file)) continue;
    if (acks[file] && acks[file].hash === hashFile(project.root, file)) continue;
    const areas = project.areas.filter((area) => matches(file, area.code));
    if (areas.some((area) => area.docs.some((doc) => changedDocs.has(doc)))) continue;
    const key = areas.length ? areas.map((area) => area.name).join(' / ') : '(no area)';
    if (!groups.has(key)) groups.set(key, { docs: [...new Set(areas.flatMap((area) => area.docs))], files: [] });
    groups.get(key).files.push(file);
  }
  return groups;
}

function describe(project, groups) {
  const lines = [];
  for (const [name, { docs, files }] of groups) {
    const shown = files.slice(0, 6).join(', ') + (files.length > 6 ? `, +${files.length - 6} more` : '');
    lines.push(
      docs.length
        ? `- [${project.name}] ${name}: ${shown}\n  docs: ${docs.join(' or ')}`
        : `- [${project.name}] not mapped to any area: ${shown}\n  add the path to an area in .claude/kit.json (and document it there)`,
    );
  }
  return lines.join('\n');
}

const ackHelp = (project) =>
  `node "${join(project.root, '.claude', 'hooks', 'kit.mjs').replace(/\\/g, '/')}" ack "<reason>" -- <files>`;

// ---------- session-start ----------

function staleAreas(project) {
  const stale = [];
  const commitsSince = new Map();
  for (const area of project.areas) {
    const last = git(project.root, ['log', '-1', '--format=%H', '--', ...area.docs]);
    if (!last) continue;
    // Matched here, not with git pathspecs: git reads [token] and {a,b} differently.
    if (!commitsSince.has(last)) {
      const log = git(project.root, ['log', '--format=%x01', '--name-only', `${last}..HEAD`]) ?? '';
      commitsSince.set(last, log.split('\x01').map((commit) => commit.split('\n').filter(Boolean)));
    }
    const count = commitsSince.get(last).filter((files) => files.some((file) => matches(file, area.code) && !matches(file, project.ignore))).length;
    if (count >= project.staleAfterCommits) stale.push(`${area.name} (${count} commits, ${area.docs.join(', ')})`);
  }
  return stale;
}

function sessionStart(input) {
  const blocks = [];
  const covered = projects();
  const statusLimit = Math.min(4000, Math.floor(CONTEXT_LIMIT / Math.max(1, covered.length)) - 700);
  for (const project of covered) {
    const dirty = dirtyFiles(project);
    saveBaseline(project, input.session_id, dirty);

    const lines = [`## ${project.name}`];
    const branch = git(project.root, ['branch', '--show-current']) || '(detached)';
    lines.push(`Branch ${branch}, ${dirty.length} uncommitted file(s).`);
    const stale = staleAreas(project);
    if (stale.length) {
      lines.push(`Docs that may lag behind the code: ${stale.join('; ')}. Trust the code there, and refresh the doc if you work in that area.`);
    }
    const statusFile = join(project.root, project.docsDir, 'STATUS.md');
    if (existsSync(statusFile)) {
      const status = readFileSync(statusFile, 'utf8').trim();
      lines.push(status.length > statusLimit ? `${status.slice(0, statusLimit)}\n[cut here: read ${project.name}/${project.docsDir}/STATUS.md for the rest]` : status);
    }
    blocks.push(lines.join('\n'));
  }
  if (blocks.length) process.stdout.write(`Project state (from .claude/hooks/kit.mjs)\n\n${blocks.join('\n\n')}\n`);
}

function sessionFile(project, sessionId) {
  const dir = stateDir(project);
  if (!dir) return null;
  const sessions = join(dir, 'sessions');
  mkdirSync(sessions, { recursive: true });
  return join(sessions, `${String(sessionId ?? 'unknown').replace(/[^\w-]/g, '')}.json`);
}

/** Remembers what was already dirty, so Claude is only asked about changes made in this session. */
function saveBaseline(project, sessionId, dirty) {
  const file = sessionFile(project, sessionId);
  if (!file) return;
  for (const name of readdirSync(dirname(file))) {
    const path = join(dirname(file), name);
    if (Date.now() - statSync(path).mtimeMs > 14 * DAY) unlinkSync(path);
  }
  if (existsSync(file)) return; // resume or compact: keep the first one
  const baseline = Object.fromEntries(dirty.map((path) => [path, hashFile(project.root, path)]));
  writeFileSync(file, JSON.stringify({ baseline, asked: '' }));
}

// ---------- stop ----------

function stop(input) {
  const reports = [];
  let help = '';
  for (const project of projects()) {
    const dirty = dirtyFiles(project);
    const file = sessionFile(project, input.session_id);
    if (!file) continue;
    if (!existsSync(file)) {
      saveBaseline(project, input.session_id, dirty);
      continue;
    }
    const session = readJson(file, { baseline: {}, asked: '' });
    const mine = dirty.filter((path) => session.baseline[path] !== hashFile(project.root, path));
    const groups = undocumented(project, mine);
    if (!groups.size) continue;

    // Ask once per state of the code: the same changes never block twice.
    const files = [...groups.values()].flatMap((group) => group.files).sort();
    const asked = createHash('sha1')
      .update(files.map((path) => `${path}:${hashFile(project.root, path)}`).join('\n'))
      .digest('hex');
    if (asked === session.asked) continue;
    writeFileSync(file, JSON.stringify({ ...session, asked }));
    reports.push(describe(project, groups));
    help ||= ackHelp(project);
  }
  if (!reports.length) return;
  const reason =
    `Code changed in this session but its documentation did not:\n${reports.join('\n')}\n\n` +
    `For each one, check the doc against the change. If it is now wrong or incomplete, update it (short, facts only). ` +
    `If nothing documented changed, record why:\n${help}\n` +
    `If the change is not yours or the work is unfinished, leave it and say so. Then finish your answer to the user.`;
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
}

// ---------- pre-tool: git commit / git push ----------

/** Splits a shell command into simple commands, each a list of tokens. Quotes and here-strings are respected. */
function parseCommands(command) {
  const commands = [];
  let tokens = [];
  let token = '';
  let started = false;
  const endToken = () => {
    if (started) tokens.push(token);
    token = '';
    started = false;
  };
  const endCommand = () => {
    endToken();
    if (tokens.length) commands.push(tokens);
    tokens = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    const hereString = c === '@' && /["']/.test(command[i + 1] ?? '') && /^\r?\n/.test(command.slice(i + 2));
    const heredoc = c === '<' && /^<<-?\s*(["']?)([A-Za-z_]\w*)\1/.exec(command.slice(i));
    if (hereString) {
      const end = command.indexOf(`\n${command[i + 1]}@`, i + 2);
      const stop = end < 0 ? command.length : end;
      token += command.slice(i + 2, stop).trim();
      started = true;
      i = stop + 2;
    } else if (heredoc) {
      // Keep the rest of the opening line, skip the body.
      const lineEnd = command.indexOf('\n', i);
      const close = lineEnd < 0 ? null : new RegExp(`\\n[\\t ]*${heredoc[2]}(?=\\s|\\)|$)`).exec(command.slice(lineEnd));
      if (!close) break;
      const rest = command.slice(i + heredoc[0].length, lineEnd);
      command = `${command.slice(0, i)} ${rest}${command.slice(lineEnd + close.index + close[0].length)}`;
      i--;
    } else if (c === "'" || c === '"') {
      started = true;
      for (i++; i < command.length && command[i] !== c; i++) {
        if (c === '"' && command[i] === '\\' && /["\\$`]/.test(command[i + 1] ?? '')) i++;
        token += command[i];
      }
    } else if (/[;&|\n(){}]/.test(c)) {
      if (c === '&' && /[<>]/.test(command[i - 1] ?? '')) continue; // 2>&1
      const separator = c === '&' || c === '|' ? c.repeat(command[i + 1] === c ? 2 : 1) : c;
      endCommand();
      i += separator.length - 1;
    } else if (/\s/.test(c)) {
      endToken();
    } else {
      token += c;
      started = true;
    }
  }
  endCommand();
  return commands;
}

function toPath(cwd, path) {
  const drive = /^\/([a-zA-Z])(\/.*)?$/.exec(path);
  const native = process.platform === 'win32' && drive ? `${drive[1]}:${drive[2] ?? '/'}` : path;
  return isAbsolute(native) ? native : resolve(cwd, native);
}

/** git commands in a shell line: [{ dir, verb, args }]. `dir` is null when it can't be known. */
function gitCommands(command, cwd) {
  const found = [];
  let dir = cwd;
  for (const tokens of parseCommands(command)) {
    while (tokens.length && (/^(do|then|else|time|command|env|!)$/.test(tokens[0]) || /^\w+=/.test(tokens[0]))) tokens.shift();
    const program = tokens.shift();
    if (!program) continue;
    if (/^(cd|pushd|sl|Set-Location|Push-Location)$/i.test(program)) {
      const target = tokens.filter((token) => !/^(-\w+|\/d)$/i.test(token))[0];
      dir = !target || /^~|[$`%]/.test(target) || dir === null ? null : toPath(dir, target);
      continue;
    }
    if (!/(^|[\\/])git(\.exe)?$/i.test(program)) continue;
    let gitDir = dir;
    while (tokens.length && tokens[0].startsWith('-')) {
      const option = tokens.shift();
      if (option === '-C') {
        const target = tokens.shift() ?? '';
        gitDir = /^~|[$`%]/.test(target) || (gitDir === null && !isAbsolute(toPath('/', target))) ? null : toPath(gitDir ?? cwd, target);
      } else if (/^(-c|--git-dir|--work-tree|--namespace)$/.test(option)) tokens.shift();
    }
    found.push({ dir: gitDir, verb: tokens.shift(), args: tokens });
  }
  return found;
}

const SECRET_FILES = ['**/.env', '**/.env.*', '**/*.{pem,key,p8,p12,pfx,jks,keystore}', '**/.credentials.json', '**/id_rsa', '**/id_ed25519'];
const SECRET_FILES_OK = ['**/.env.example', '**/.env.sample', '**/.env.template'];
const SECRETS = [
  ['private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['Anthropic or OpenAI key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['Stripe live key', /\b[rs]k_live_[A-Za-z0-9]{16,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['database URL with a password', /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^\s:/@<>${}]+:[^\s@<>${}*]{3,}@(?!localhost|127\.0\.0\.1)/],
];

function findSecrets(project, files, diffArgs) {
  const found = [];
  for (const file of files) {
    if (matches(file, project.secretAllow) || !existsSync(join(project.root, file))) continue;
    if (matches(file, SECRET_FILES) && !matches(file, SECRET_FILES_OK)) {
      found.push(`${file} (secret file)`);
      continue;
    }
    const diff = git(project.root, ['diff', ...diffArgs, '--no-color', '--no-ext-diff', '-U0', '--', file], { raw: true }) ?? '';
    const added = diff.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++'));
    // Names the kind only: the value must never reach the transcript.
    for (const [kind, pattern] of SECRETS) if (added.some((line) => pattern.test(line))) found.push(`${file} (${kind})`);
  }
  return found;
}

/** The -m subject, when the command states it literally. */
function commitSubject(args) {
  for (let i = 0; i < args.length; i++) {
    if (/^(-[a-zA-Z]*m|--message)$/.test(args[i])) return args[i + 1]?.trim().split('\n')[0];
    if (args[i].startsWith('--message=')) return args[i].slice(10).trim().split('\n')[0];
  }
  return undefined;
}

function checkCommit(project, args, command) {
  if (args.includes('--dry-run')) return null;
  if (args.includes('--no-verify') || args.some((arg) => /^-[a-z]*n[a-z]*$/.test(arg))) {
    return 'Do not skip git hooks (--no-verify). Fix what they report.';
  }
  const all = args.includes('--all') || args.some((arg) => /^-[a-z]*a[a-z]*$/.test(arg));
  const diffArgs = all ? ['HEAD'] : ['--cached'];
  const files = (git(project.root, ['diff', ...diffArgs, '--name-only', '--no-renames', '-z'], { raw: true }) ?? '').split('\0').filter(Boolean);

  const secrets = findSecrets(project, files, diffArgs);
  if (secrets.length) {
    return `Possible secrets in this commit: ${secrets.join('; ')}. Remove them. If it is a false alarm, ask the user before adding the path to secretAllow in .claude/kit.json.`;
  }
  if (project.commit.noDiacritics && /[ăâîșşțţ]/i.test(command)) {
    return 'Commit messages in this project are written without diacritics. Rewrite the message.';
  }
  const subject = commitSubject(args);
  if (project.commit.pattern && subject && !subject.startsWith('$(') && !new RegExp(project.commit.pattern).test(subject)) {
    return `The commit subject does not follow this project's format (${project.commit.pattern}). See .claude/rules/git.md.`;
  }
  const groups = undocumented(project, files);
  if (groups.size) {
    return (
      `This commit changes code without its documentation:\n${describe(project, groups)}\n` +
      `Update the doc and stage it with the code, or, if nothing documented changed, record why and commit again:\n${ackHelp(project)}`
    );
  }
  return null;
}

function preTool(input) {
  const command = input.tool_input?.command;
  if (typeof command !== 'string' || !/\bgit\b/i.test(command)) return;
  const calls = gitCommands(command, input.cwd ?? process.cwd());
  let ask = '';
  for (const [index, { dir, verb, args }] of calls.entries()) {
    if (verb !== 'commit' && verb !== 'push') continue;
    const top = dir && existsSync(dir) ? git(dir, ['rev-parse', '--show-toplevel']) : null;
    if (!top) return decide('deny', `Can't tell which repository this ${verb} targets. Use: git -C "<absolute path>" ${verb} ...`);
    const project = loadProject(resolve(top));
    if (!project) continue; // a repo without the kit

    if (verb === 'commit') {
      if (calls.slice(0, index).some((call) => call.verb === 'add' || call.verb === 'rm' || call.verb === 'mv')) {
        return decide('deny', 'Run git add in its own command first, then git commit, so the staged files can be checked.');
      }
      const problem = checkCommit(project, args, command);
      if (problem) return decide('deny', problem);
    } else {
      if (args.some((arg) => /^(--force|--force-with-lease(=.*)?|--mirror|-[a-z]*f[a-z]*)$/.test(arg) || /^\+/.test(arg))) {
        return decide('deny', 'Force push is not allowed in this project.');
      }
      if (project.push === 'deny') return decide('deny', 'Claude does not push in this project. Give the user the command.');
      if (project.push === 'ask') ask = `Push from ${project.name}, branch ${git(project.root, ['branch', '--show-current']) || '(detached)'}?`;
    }
  }
  if (ask) decide('ask', ask);
}

function decide(permissionDecision, permissionDecisionReason) {
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }),
  );
}

// ---------- by hand ----------

function ack(argv) {
  const split = argv.indexOf('--');
  const reason = argv.slice(0, split < 0 ? undefined : split).join(' ').trim();
  const files = split < 0 ? [] : argv.slice(split + 1);
  const project = loadProject(HOME);
  if (!project || reason.length < 8 || !files.length) {
    console.error('Usage: kit.mjs ack "<reason>" -- <file...>   (paths from the repo root, run the kit.mjs of that repo)');
    process.exit(1);
  }
  const changed = new Set(dirtyFiles(project));
  const store = join(stateDir(project), 'acks.json');
  const acks = readJson(store, {});
  for (const path of Object.keys(acks)) if (!changed.has(path)) delete acks[path];
  for (const raw of files) {
    const file = raw.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!changed.has(file)) {
      console.error(`Not a changed file: ${file}`);
      process.exitCode = 1;
      continue;
    }
    acks[file] = { hash: hashFile(project.root, file), reason };
    console.log(`Recorded: ${file}`);
  }
  writeFileSync(store, JSON.stringify(acks, null, 2));
}

function check() {
  let problems = 0;
  const report = (title, items) => {
    if (!items.length) return;
    problems += items.length;
    console.log(`\n${title}`);
    for (const item of items) console.log(`  - ${item}`);
  };
  for (const project of projects()) {
    console.log(`\n=== ${project.name} (template ${project.templateVersion ?? '?'}) ===`);
    const tracked = (git(project.root, ['ls-files', '-co', '--exclude-standard', '-z'], { raw: true }) ?? '').split('\0').filter(Boolean);
    const docs = [...new Set(project.areas.flatMap((area) => area.docs))];
    const areaDocs = tracked.filter((file) => file.startsWith(`${project.docsDir}/areas/`));
    const sizeKb = (file) => statSync(join(project.root, file)).size / 1024;

    report('Docs named in kit.json that do not exist', docs.filter((doc) => !existsSync(join(project.root, doc))));
    report('Docs ignored by git', docs.filter((doc) => existsSync(join(project.root, doc)) && !tracked.includes(doc)));
    report('Area docs not linked to any code in kit.json', areaDocs.filter((doc) => !docs.includes(doc)));
    report('Areas whose paths match no file', project.areas.filter((area) => !tracked.some((file) => matches(file, area.code))).map((area) => area.name));
    report('Code not covered by any area', tracked.filter((file) => isCode(project, file) && !project.areas.some((area) => matches(file, area.code))));
    report(`Area docs over ${project.maxDocKb} KB (split them)`, areaDocs.filter((doc) => existsSync(join(project.root, doc)) && sizeKb(doc) > project.maxDocKb).map((doc) => `${doc} (${sizeKb(doc).toFixed(1)} KB)`));
    report('Docs that may lag behind the code', staleAreas(project));

    const guide = join(project.root, 'CLAUDE.md');
    const guideText = existsSync(guide) ? readFileSync(guide, 'utf8') : '';
    report('CLAUDE.md', [
      ...(guideText ? [] : ['missing']),
      ...(guideText.split('\n').length > 150 ? [`${guideText.split('\n').length} lines, keep it under 150`] : []),
      ...areaDocs.filter((doc) => guideText && !guideText.includes(doc.split('/').pop())).map((doc) => `does not mention ${doc}`),
    ]);
    const unfilled = ['CLAUDE.md', ...tracked.filter((file) => file.startsWith(`${project.docsDir}/`) || file.startsWith('.claude/rules/'))]
      .filter((file, index, list) => list.indexOf(file) === index && existsSync(join(project.root, file)))
      .filter((file) => readFileSync(join(project.root, file), 'utf8').includes('{{'));
    report('Template placeholders left', unfilled);
  }
  console.log(problems ? `\n${problems} problem(s).` : '\nAll good.');
  process.exitCode = problems ? 1 : 0;
}

// ---------- main ----------

const [, , mode, ...rest] = process.argv;
if (mode === 'ack') ack(rest);
else if (mode === 'check') check();
else {
  const handler = { 'session-start': sessionStart, stop, 'pre-tool': preTool }[mode];
  if (!handler) {
    console.error('Usage: kit.mjs check | ack "<reason>" -- <file...>');
    process.exit(1);
  }
  try {
    handler(JSON.parse(readFileSync(0, 'utf8') || '{}'));
  } catch (error) {
    // A broken hook must be visible, but must not lock the user out of their own project.
    console.error(`claude kit (${mode}) failed: ${error.message}`);
    process.exitCode = 1;
  }
}
