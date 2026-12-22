#!/usr/bin/env node
'use strict';

// Copies a committed version of this config into a separate public repository,
// without personal files, and commits it there as "Sync <version>". The public repo
// is generated: edit this one and export again, never the other way round.
//
//   npm run export -- --to ~/work/code/hammerspoon2-public           # commit only
//   npm run export -- --to ~/work/code/hammerspoon2-public --push    # and push
//   npm run export -- --dry-run                                       # check only
//
// Options: --to <dir> (default $HS2_PUBLIC_REPO, else ../hammerspoon2-public),
// --ref <git ref> (default HEAD), --push, --dry-run.
//
// It refuses to commit when an exported file still contains one of your personal
// values (scripts/personal-strings.cjs), when a public doc mentions a file that
// isn't exported, or when the test suite fails in the exported copy.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { personalStrings, publicExportSettings } = require('./personal-strings.cjs');

const ROOT = path.join(__dirname, '..');

// Never exported: your settings, notes for your own agent, and your working logs.
const EXCLUDE = ['config/user.js', 'CLAUDE.md', 'docs/TODO.md', 'docs/MIGRATION.md'];

// Private blocks are removed from the export:
//   Markdown: `<!-- private -->…<!-- /private -->`, whole lines or inside a line. Both
//             comments render as nothing, so the private copy reads normally.
//   Code:     whole lines from one starting `// <private>` to one starting `// </private>`.
// A marker inside backticks (`<!-- private -->`) is text about markers and is kept.
const OPEN = '(?<!`)<!-- private -->(?!`)';
const CLOSE = '(?<!`)<!-- \\/private -->(?!`)';
const WHOLE_LINES = new RegExp(`^[ \\t]*${OPEN}[\\s\\S]*?${CLOSE}[ \\t]*\\n`, 'gm');
const IN_LINE = new RegExp(` ?${OPEN}[\\s\\S]*?${CLOSE}`, 'g');

function stripPrivate(text) {
  return text
    .replace(WHOLE_LINES, '')
    .replace(IN_LINE, '')
    .replace(/\n{3,}/g, '\n\n');
}

function stripPrivateCode(text) {
  return text.replace(/^[ \t]*\/\/ <private>.*\n[\s\S]*?^[ \t]*\/\/ <\/private>.*(?:\n|$)/gm, '');
}

// Lines in exported Markdown that still name a file that isn't exported.
function excludedReferences(files, excluded = EXCLUDE) {
  const names = excluded.filter(file => file !== 'config/user.js').map(file => path.basename(file));
  const found = [];
  for (const [file, text] of files) {
    if (!file.endsWith('.md')) continue;
    text.split('\n').forEach((line, index) => {
      for (const name of names) if (line.includes(name)) found.push(`${file}:${index + 1} mentions ${name}`);
    });
  }
  return found;
}

// Lines in any exported text file that contain one of `words`, in any letter case.
function wordLeaks(files, words) {
  const lower = words.filter(Boolean).map(word => [word, word.toLowerCase()]);
  const found = [];
  for (const [file, text] of files) {
    text.toLowerCase().split('\n').forEach((line, index) => {
      for (const [word, low] of lower) if (line.includes(low)) found.push(`${file}:${index + 1} contains "${word}"`);
    });
  }
  return found;
}

// Lines in any exported text file that contain a personal value.
function leaks(files, values) {
  const found = [];
  for (const [file, text] of files) {
    text.split('\n').forEach((line, index) => {
      for (const value of values) if (line.includes(value)) found.push(`${file}:${index + 1} contains "${value}"`);
    });
  }
  return found;
}

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
}

function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

// [path, text] for every exported file that is text (no NUL byte).
function readText(dir) {
  return listFiles(dir).flatMap(file => {
    const data = fs.readFileSync(path.join(dir, file));
    return data.includes(0) ? [] : [[file, data.toString('utf8')]];
  });
}

function parseArgs(argv) {
  const options = { ref: 'HEAD', push: false, dryRun: false,
    to: process.env.HS2_PUBLIC_REPO || path.join(ROOT, '..', 'hammerspoon2-public') };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--push') options.push = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--to') options.to = argv[++i];
    else if (arg === '--ref') options.ref = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  options.to = path.resolve(options.to.replace(/^~(?=\/|$)/, os.homedir()));
  return options;
}

function fail(title, lines) {
  console.error(`✗ ${title}`);
  for (const line of lines) console.error(`  ${line}`);
  process.exit(1);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const sha = run('git', ['rev-parse', '--short', `${options.ref}^{commit}`], { cwd: ROOT });
  const version = run('git', ['describe', '--tags', '--always', options.ref], { cwd: ROOT });
  const exactTag = spawnSync('git', ['describe', '--tags', '--exact-match', options.ref], { cwd: ROOT, encoding: 'utf8' });
  const tag = exactTag.status === 0 ? exactTag.stdout.trim() : null;
  if (options.ref === 'HEAD' && run('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT })) {
    console.log('ℹ Uncommitted changes are not exported; this exports the last commit.');
  }

  // 1. The committed tree, minus personal files.
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'hs2-export-'));
  const tar = spawnSync('git', ['archive', '--format=tar', options.ref], { cwd: ROOT, maxBuffer: 512 * 1024 * 1024 });
  if (tar.status !== 0) fail('git archive failed', [String(tar.stderr)]);
  const untar = spawnSync('tar', ['-x', '-C', stage], { input: tar.stdout });
  if (untar.status !== 0) fail('tar failed', [String(untar.stderr)]);
  // config/user.js `publicExport`: more files to leave out, and words that must not
  // appear in anything published.
  const privateExport = publicExportSettings(ROOT);
  const excluded = [...EXCLUDE, ...privateExport.exclude];
  for (const file of excluded) fs.rmSync(path.join(stage, file), { force: true, recursive: true });
  for (const [file, text] of readText(stage)) {
    const strip = file.endsWith('.md') ? stripPrivate : /\.(js|cjs|mjs)$/.test(file) ? stripPrivateCode : null;
    if (strip) {
      const stripped = strip(text);
      if (stripped !== text) fs.writeFileSync(path.join(stage, file), stripped);
    }
  }

  // 2. Checks: references to unexported files, personal values, private words, tests.
  const files = readText(stage);
  const refs = excludedReferences(files, excluded);
  if (refs.length) fail('Public docs mention files that are not exported (wrap them in <!-- private -->):', refs);
  const found = leaks(files, personalStrings(ROOT));
  if (found.length) fail('Personal values found in the export:', found);
  const words = wordLeaks(files, privateExport.privateWords);
  if (words.length) fail('Private words found in the export (wrap them in a private block):', words);
  const env = { ...process.env };
  delete env.HS2_USER_CONFIG;
  const tests = spawnSync(process.execPath, ['--test', ...listFiles(path.join(stage, 'tests'))
    .filter(file => file.endsWith('.test.cjs')).map(file => `tests/${file}`)], { cwd: stage, env, encoding: 'utf8' });
  const summary = (tests.stdout.match(/^# (pass|fail) \d+$/gm) || []).join(', ');
  if (tests.status !== 0) fail(`Tests fail in the exported copy (${summary}):`,
    tests.stdout.split('\n').filter(line => line.startsWith('not ok')));
  console.log(`✓ ${version} (${sha}): ${files.length} text files, no personal values, tests pass (${summary})`);

  if (options.dryRun) {
    console.log(`  Dry run: nothing written. Staged copy: ${stage}`);
    return;
  }

  // 3. Mirror into the public clone and commit.
  if (!fs.existsSync(path.join(options.to, '.git'))) {
    fail(`${options.to} is not a git clone of the public repository.`, [
      'Create the GitHub repository, clone it there, then run the export again.']);
  }
  for (const entry of fs.readdirSync(options.to)) {
    if (entry !== '.git') fs.rmSync(path.join(options.to, entry), { recursive: true, force: true });
  }
  fs.cpSync(stage, options.to, { recursive: true });
  fs.rmSync(stage, { recursive: true, force: true });
  run('git', ['add', '-A'], { cwd: options.to });
  if (!run('git', ['status', '--porcelain'], { cwd: options.to })) {
    console.log(`✓ ${options.to} is already in sync with ${version}`);
  } else {
    run('git', ['commit', '-q', '-m', `Sync ${version}`, '-m', `Exported from ${version} (${sha}).`], { cwd: options.to });
    console.log(`✓ Committed "Sync ${version}" in ${options.to}`);
  }
  if (tag && !run('git', ['tag', '--list', tag], { cwd: options.to })) {
    run('git', ['tag', tag], { cwd: options.to });
    console.log(`✓ Tagged ${tag}`);
  }
  if (options.push) {
    run('git', ['push', '-q', 'origin', 'HEAD'], { cwd: options.to });
    if (tag) run('git', ['push', '-q', 'origin', tag], { cwd: options.to });
    console.log(`✓ Pushed${tag ? ` with ${tag}` : ''}`);
  } else {
    console.log('  Not pushed. Review it, then run again with --push or `git push` there.');
  }
}

if (require.main === module) {
  try { main(); } catch (error) { fail(String(error.message || error), [error.stderr ? String(error.stderr).trim() : ''].filter(Boolean)); }
}

module.exports = { EXCLUDE, stripPrivate, stripPrivateCode, excludedReferences, leaks, wordLeaks, parseArgs };
