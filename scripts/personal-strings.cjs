'use strict';

// The personal values that must not leave this machine: Wi-Fi names, IP prefixes,
// Jump To URLs, the home folder, the git email and the git remote hosts. They are
// read from config/user.js and git when this runs, so no file has to list them.
// Returns [] when there is no config/user.js (a public copy).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function git(root, args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (_) { return ''; }
}

// /^10\.1\./ -> '10.1.'
function regexLiteral(regex) {
  return String(regex.source).replace(/^\^/, '').replace(/\\(.)/g, '$1').replace(/[$]$/, '');
}

function personalStrings(root, { userFile = path.join(root, 'config', 'user.js') } = {}) {
  if (!fs.existsSync(userFile)) return [];
  const home = os.homedir();
  delete require.cache[require.resolve(userFile)];
  const settings = require(userFile)({ home });
  const found = new Set();
  const add = value => { if (typeof value === 'string' && value.trim().length >= 4) found.add(value.trim()); };

  const location = settings.location || {};
  for (const list of Object.values(location.wifiSSIDs || {})) for (const ssid of list) add(ssid);
  for (const regex of Object.values(location.ipRanges || {})) if (regex instanceof RegExp) add(regexLiteral(regex));
  for (const entry of settings.jumpTo || []) {
    add(entry.url);
    try { const { hostname } = new URL(entry.url); if (hostname !== 'localhost') add(hostname); } catch (_) { /* not a URL */ }
  }
  add(home);
  const email = git(root, ['config', 'user.email']);
  add(email);
  // The part before @ also catches tagged variants such as name+github@example.com.
  const local = email.split('@')[0].split('+')[0];
  if (local.length >= 6) add(`${local}@`), add(`${local}+`);
  for (const line of git(root, ['remote', '-v']).split('\n')) {
    const url = line.split(/\s+/)[1] || '';
    const host = (url.match(/^[a-z+]+:\/\/(?:[^@/]+@)?([^/:]+(?::\d+)?)/) || url.match(/^[^@]+@([^:]+):/) || [])[1];
    if (host && !/^(github\.com|gitlab\.com|bitbucket\.org)$/.test(host)) add(host);
  }
  return [...found].sort();
}

// config/user.js `publicExport`: `exclude`, more files the public copy leaves out, and
// `privateWords`, words no published file may contain (any letter case). Both empty
// when there is no config/user.js or no such setting.
function publicExportSettings(root, { userFile = path.join(root, 'config', 'user.js') } = {}) {
  const none = { exclude: [], privateWords: [] };
  if (!fs.existsSync(userFile)) return none;
  delete require.cache[require.resolve(userFile)];
  const settings = require(userFile)({ home: os.homedir() }).publicExport || {};
  const list = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()) : []);
  return { exclude: list(settings.exclude), privateWords: list(settings.privateWords) };
}

module.exports = { personalStrings, publicExportSettings, regexLiteral };
