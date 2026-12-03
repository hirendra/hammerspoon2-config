const assert = require('node:assert/strict');
const { test } = require('node:test');
const { notifyConfigReloaded } = require('../modules/reload-notification.js');

test('reload notification is shown after notification permission is granted', async () => {
  const calls = [];
  const hs = {
    permissions: { requestNotifications: () => Promise.resolve(true) },
    notify: { show: (...args) => calls.push(args) },
  };

  assert.equal(await notifyConfigReloaded(hs, { warn() {} }), true);
  assert.deepEqual(calls, [['Hammerspoon 2', 'Configuration reloaded and ready.']]);
});

test('reload notification is not shown when permission is denied', async () => {
  const calls = [];
  const warnings = [];
  const hs = {
    permissions: { requestNotifications: () => Promise.resolve(false) },
    notify: { show: (...args) => calls.push(args) },
  };

  assert.equal(await notifyConfigReloaded(hs, { warn: message => warnings.push(message) }), false);
  assert.deepEqual(calls, []);
  assert.equal(warnings.length, 1);
});

test('reload notification permission failures are logged and contained', async () => {
  const warnings = [];
  const hs = {
    permissions: { requestNotifications: () => Promise.reject(new Error('denied by test')) },
    notify: { show() { throw new Error('must not be called'); } },
  };

  assert.equal(await notifyConfigReloaded(hs, { warn: message => warnings.push(message) }), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Notification permission request failed/);
});
