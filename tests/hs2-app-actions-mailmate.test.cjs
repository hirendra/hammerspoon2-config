'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Super+A in MailMate: the mailbox and screen cards run Keyboard Maestro macros
// set in config/user.js under keyboardMaestro.mailmate.
const { create, registry } = require('../modules/app-actions.js');

function run(key, mailmate, { opens = true } = {}) {
  const opened = [];
  const warnings = [];
  const hs = {
    application: { frontmost: () => ({ name: 'MailMate', activate: () => true }) },
    eventtap: { keyStroke() {} },
    timer: { doAfter() {} },
    urlevent: { openURL: url => { opened.push(url); return opens; } },
  };
  const GridCraft = { Action: { new: spec => spec }, Icon: { phosphor: () => ({}) },
    Grid: { new: (m, k, rows) => ({ rows, start() { return this; }, destroy() {} }) } };
  const gridConfig = { hotkeys: { super: ['ctrl', 'cmd', 'alt'] }, createGridConfig: () => ({}), keyboardMaestro: { mailmate } };
  const actions = create({ hs, usageTracker: { record() {} }, gridConfig, GridCraft, onUnavailable: m => { warnings.push(m); return false; } });
  const result = actions.show().rows.flat().find(a => a.key === key).handler();
  return { opened, warnings, result };
}

const macros = require(path.join(__dirname, 'fixtures', 'user.js'))({ home: '/Users/test' }).keyboardMaestro.mailmate;

test('each MailMate mailbox and screen card runs its configured macro', () => {
  const expected = { a: 'asUnread', n: 'dnUnread', g: 'gmailUnread', 1: 'dnNewsletter', 2: 'listNewsletter',
    3: 'nlUnread', s: 'selectScreen', x: 'deleteScreen' };
  for (const [key, setting] of Object.entries(expected)) {
    const r = run(key, macros);
    assert.deepEqual(r.opened, [macros[setting]], key);
    assert.equal(r.result, true, key);
  }
});

test('a missing macro setting runs nothing and names the setting', () => {
  const r = run('a', { ...macros, asUnread: undefined });
  assert.deepEqual(r.opened, []);
  assert.match(r.warnings[0], /keyboardMaestro\.mailmate\.asUnread/);
});

test('every MailMate macro card has a setting in the example and the fixture', () => {
  const settings = ['asUnread', 'dnUnread', 'gmailUnread', 'dnNewsletter', 'listNewsletter', 'nlUnread', 'selectScreen', 'deleteScreen'];
  const example = require('../config/user.example.js')({ home: '/Users/test' }).keyboardMaestro.mailmate;
  for (const s of settings) {
    assert.match(example[s], /^kmtrigger:\/\//, `example ${s}`);
    assert.match(macros[s], /^kmtrigger:\/\//, `fixture ${s}`);
  }
  assert.equal(registry.MailMate.filter(([, , kind]) => kind.startsWith('adapter:mailmate')).length, settings.length);
});
