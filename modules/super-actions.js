'use strict';

// Staged handlers for active v1 Super-key actions. This module installs no
// bindings and launches nothing on import; bind only during a controlled switch.
function launchEspansoSearch({ hs = globalThis.hs } = {}) {
  if (!hs || !hs.task || typeof hs.task.runAsync !== 'function') {
    throw new Error('Documented hs.task.runAsync() is required for Espanso Search');
  }
  require('../modules/usage-tracker.js').record('super', '/', 'Espanso Search');
  return hs.task.runAsync('/opt/homebrew/bin/espanso', ['cmd', 'search'], {}).then(result => {
    if (!result || result.exitCode !== 0) {
      notify(hs, `Espanso Search failed${result && result.stderr ? `: ${result.stderr}` : ''}`);
      return false;
    }
    return true;
  }).catch(error => {
    notify(hs, `Espanso Search failed: ${String(error)}`);
    return false;
  });
}

function showAppActions({
  hs = globalThis.hs,
  gridConfig = globalThis.gridConfig,
  GridCraft = globalThis.GridCraft,
  adapters = {},
  onUnavailable,
} = {}) {
  const appActions = require('./app-actions.js');
  const usageTracker = require('./usage-tracker.js');
  return appActions.create({ hs, gridConfig, GridCraft, adapters, usageTracker, onUnavailable }).show();
}

function notify(hs, message) {
  require('./notify.js').notifier(hs, 'Super Actions')(message);
}

module.exports = { showAppActions, launchEspansoSearch };
