'use strict';

// Records how the last config load went, for `npm run smoke` to read back over IPC.
//
// begin() runs first in init.js and sets `globalThis.configLoad`. While the config
// loads, every console.warn/console.error is also copied into the report (the
// guarded activation blocks in init.js log "... remains inactive: <reason>" this
// way). finish() runs on init.js's last line: it stamps `finishedAt` and puts the
// console back. If init.js throws partway, `finishedAt` stays null, which is how
// the smoke test tells "loaded" from "stopped partway".

const MAX_MESSAGES = 200;

function begin({ console: target = console, now = () => new Date() } = {}) {
  const report = { startedAt: now().toISOString(), finishedAt: null, warnings: [], errors: [] };
  const original = { warn: target.warn, error: target.error };
  const capture = (list, method) => (...args) => {
    if (list.length < MAX_MESSAGES) list.push(args.map(a => (a instanceof Error ? a.message : String(a))).join(' '));
    return method.apply(target, args);
  };
  target.warn = capture(report.warnings, original.warn);
  target.error = capture(report.errors, original.error);
  globalThis.configLoad = report;

  return {
    report,
    finish() {
      target.warn = original.warn;
      target.error = original.error;
      report.finishedAt = now().toISOString();
      return report;
    },
  };
}

module.exports = { begin, MAX_MESSAGES };
