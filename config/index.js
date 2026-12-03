'use strict';

// Loads the personal settings: config/user.js, or config/user.example.js when there
// is no user.js. Only a missing user.js falls back; a user.js that throws (a typo,
// or a file it needs that is missing) fails loudly instead of quietly running on
// the example values.
//
// Under Node (the test suite) it loads tests/fixtures/user.js instead, or the file
// named by HS2_USER_CONFIG, so tests never depend on your own settings. Hammerspoon 2
// has no `process`, so this never applies inside the app.
const env = (typeof hs !== 'undefined' && hs.appinfo && hs.appinfo.environment) || {};
const home = env.HOME || (typeof hs !== 'undefined' && hs.fs && hs.fs.homeDirectory()) ||
  (typeof process !== 'undefined' && process.env && process.env.HOME) || '';

function isMissingUserFile(error) {
  const firstLine = String(error && error.message || '').split('\n')[0];
  return /Cannot find module/.test(firstLine) && /[/.]user\.js'/.test(firstLine);
}

const underNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);

function loadSettings() {
  let factory;
  let source = 'config/user.js';
  if (underNode) {
    const override = process.env.HS2_USER_CONFIG;
    source = override || 'tests/fixtures/user.js';
    factory = require(override ? require('path').resolve(override) : '../tests/fixtures/user.js');
  } else {
    try {
      factory = require('./user.js');
    } catch (error) {
      if (!isMissingUserFile(error)) throw error;
      factory = require('./user.example.js');
      source = 'config/user.example.js';
    }
  }
  if (typeof factory !== 'function') throw new TypeError(`${source} must export a function ({ home }) => settings`);
  const settings = factory({ home });
  Object.defineProperty(settings, 'source', { value: source, enumerable: false });
  return settings;
}

module.exports = loadSettings();
Object.defineProperty(module.exports, 'isMissingUserFile', { value: isMissingUserFile, enumerable: false });
