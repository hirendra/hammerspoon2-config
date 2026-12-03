'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { create, helpers } = require('../modules/spark-mail.js');
const appActions = require('../modules/app-actions.js');

const LINK = 'https://sparkmailapp.com/dpl/bl?token=abc123';
const NOW = Date.parse('2026-11-12T23:00:00Z');

function makeThread(overrides = {}) {
  return {
    link: LINK,
    subject: 'Invoice Nov 2026',
    messages: [
      { id: 1, subject: 'older', date: '2026-11-10T10:00:00Z', from: [], to: [], cc: [], body: 'old', attachments: [] },
      {
        id: 42,
        subject: 'Invoice Nov 2026',
        date: '2026-11-12T22:00:00Z',
        from: [{ email: 'billing@acme.test', name: 'Acme Billing' }],
        to: [{ email: 'me@example.test', name: 'Me' }],
        cc: [],
        body: 'Thanks for your order.\nTotal: $10',
        attachments: [],
        ...overrides,
      },
    ],
  };
}

// keyResponses maps "cmd+l" style keys to the text Spark writes, or null for "nothing copied".
function makeHarness({ clipboard = 'user clipboard', keyResponses = {}, thread = makeThread(), existing = [], clock } = {}) {
  const effects = [];
  const files = {};
  const pb = { text: clipboard, count: 7 };
  const hs = {
    pasteboard: {
      get changeCount() { return pb.count; },
      readString() { return pb.text; },
      writeString(text) { pb.text = text; pb.count += 1; effects.push(['pb.write', text]); return true; },
      types() { return pb.text == null ? [] : ['public.utf8-plain-text']; },
      clear() { pb.text = null; pb.count += 1; effects.push(['pb.clear']); },
    },
    eventtap: {
      keyStroke(mods, key) {
        const id = [...mods, key].join('+');
        effects.push(['key', id]);
        const response = keyResponses[id];
        if (typeof response === 'string') { pb.text = response; pb.count += 1; }
      },
    },
    timer: { doAfter(seconds, fn) { setImmediate(fn); return {}; } },
    task: {
      runAsync(path, args) {
        effects.push(['task', path, args]);
        if (path === '/usr/local/bin/spark') {
          return Promise.resolve({ exitCode: 0, stdout: JSON.stringify(thread), stderr: '' });
        }
        return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' });
      },
    },
    fs: {
      tempDirectory: () => '/tmp/T/',
      isDirectory: () => true,
      mkdir: () => true,
      write(path, content) { files[path] = content; return true; },
      exists: path => existing.includes(path) || Object.prototype.hasOwnProperty.call(files, path),
      deletePath(path) { effects.push(['rm', path]); delete files[path]; return true; },
    },
    urlevent: { openURL(url) { effects.push(['openURL', url]); return true; } },
    notify: { show(title, message) { effects.push(['notify', title, message]); } },
  };
  const spark = create({ hs, now: clock || (() => NOW) });
  return { spark, hs, effects, files, pb };
}

const keys = effects => effects.filter(e => e[0] === 'key').map(e => e[1]);
const tasks = effects => effects.filter(e => e[0] === 'task');

test('t: copies the deep link only, restores the clipboard and opens Things Quick Entry', async () => {
  const h = makeHarness({ keyResponses: { 'cmd+l': LINK } });
  assert.equal(await h.spark.toThings(), true);

  assert.deepEqual(keys(h.effects), ['cmd+l']);
  assert.equal(h.pb.text, 'user clipboard');
  assert.deepEqual(tasks(h.effects), [['task', '/usr/local/bin/spark', ['thread', LINK, '--json']]]);

  const url = h.effects.find(e => e[0] === 'openURL')[1];
  assert.match(url, /^things:\/\/\/add\?/);
  const params = new URLSearchParams(url.slice('things:///add?'.length));
  assert.equal(params.get('title'), 'Invoice Nov 2026');
  assert.equal(params.get('show-quick-entry'), 'true');
  assert.equal(params.get('notes'), [
    LINK, '', 'From: Acme Billing <billing@acme.test>', 'Subject: Invoice Nov 2026', '',
    'Thanks for your order.\nTotal: $10',
  ].join('\n'));
});

test('d: imports the thread as Markdown into DEVONthink with the deep link and message date', async () => {
  const thread = makeThread();
  thread.subject = 'Invoice "Nov" \\ 2026';
  const h = makeHarness({ keyResponses: { 'cmd+l': LINK }, thread });
  let written;
  const write = h.hs.fs.write;
  h.hs.fs.write = (path, content, inPlace) => { written = content; return write(path, content, inPlace); };
  assert.equal(await h.spark.toDevonthink(), true);

  assert.deepEqual(keys(h.effects), ['cmd+l'], 'only Copy Deep Link is sent');
  assert.ok(written.startsWith(`[Open in Spark](${LINK})\n\n## Email thread: Invoice "Nov" \\ 2026\n`));
  assert.match(written, /\*\*From:\*\* Acme Billing <billing@acme\.test>/);
  assert.match(written, /Thanks for your order\.\nTotal: \$10\n$/);
  assert.equal(h.pb.text, 'user clipboard');

  const [, , args] = tasks(h.effects).find(t => t[1] === '/usr/bin/osascript');
  const [flag, script, path, name, url, age] = args;
  assert.equal(flag, '-e');
  assert.match(script, /tell application id "DNtp"/);
  assert.equal(name, 'Invoice "Nov" \\ 2026', 'quotes and backslashes travel as argv, unescaped');
  assert.equal(path, '/tmp/T/spark-mail/Invoice "Nov" - 2026.md');
  assert.equal(url, LINK);
  assert.equal(age, '3600');
  assert.ok(h.effects.some(e => e[0] === 'rm' && e[1] === path), 'temporary Markdown file is removed');
  assert.deepEqual(h.effects.at(-1), ['notify', 'Spark Mail', 'Added "Invoice "Nov" \\ 2026" to DEVONthink']);
});

test('threadMarkdown reproduces the layout of Spark\'s Copy as Markdown', () => {
  const date = new Date(2026, 10, 12, 13, 23).toISOString();
  const md = helpers.threadMarkdown({
    subject: 'Keynote',
    messages: [
      { from: [{ email: 'a@x.test', name: 'Alerts' }], to: [{ email: 'me@x.test' }], cc: [], date, body: '[Register](https://x.test)\n\n' },
      { from: [{ email: 'b@x.test' }], to: [], cc: [{ email: 'c@x.test', name: 'C' }], date: 'not a date', body: 'Reply' },
    ],
  });
  assert.equal(md, [
    '## Email thread: Keynote', '',
    '---', '', '**From:** Alerts <a@x.test>', '**To:** me@x.test', '**Date:** November 12, 2026 at 1:23 PM', '',
    '[Register](https://x.test)', '',
    '---', '', '**From:** b@x.test', '**Cc:** C <c@x.test>', '',
    'Reply', '',
  ].join('\n'));
  assert.equal(helpers.formatDate(new Date(2026, 0, 3, 0, 5).toISOString()), 'January 3, 2026 at 12:05 AM');
  assert.equal(
    helpers.devonthinkMarkdown('## Email thread: X\n\nbody\n\n', LINK),
    `[Open in Spark](${LINK})\n\n## Email thread: X\n\nbody\n`,
  );
});

test('no selection: nothing is fetched, the clipboard is untouched and the user is told', async () => {
  let t = NOW;
  const h = makeHarness({ keyResponses: {}, clock: () => (t += 100) });
  assert.equal(await h.spark.toThings(), false);

  assert.deepEqual(tasks(h.effects), []);
  assert.equal(h.pb.text, 'user clipboard');
  assert.ok(!h.effects.some(e => e[0] === 'openURL'));
  assert.match(h.effects.at(-1)[2], /No email selected in Spark/);
});

test('a non-link clipboard after ⌘L is rejected rather than passed to the CLI', async () => {
  const h = makeHarness({ keyResponses: { 'cmd+l': 'just some text' } });
  assert.equal(await h.spark.toReceipts(), false);
  assert.deepEqual(tasks(h.effects), []);
  assert.equal(h.pb.text, 'user clipboard');
});

test('an empty clipboard is cleared again instead of keeping the deep link', async () => {
  const h = makeHarness({ clipboard: null, keyResponses: { 'cmd+l': LINK } });
  await h.spark.toThings();
  assert.equal(h.pb.text, null);
  assert.ok(h.effects.some(e => e[0] === 'pb.clear'));
});

test('r: opens a downloaded PDF attachment in Receipts when the email has one', async () => {
  const pdf = '/Users/me/Downloads/invoice.pdf';
  const thread = makeThread({ attachments: [
    { name: 'logo.png', mime_type: 'image/png', path: '/x/logo.png' },
    { name: 'invoice.pdf', mime_type: 'application/pdf', path: pdf },
  ] });
  const h = makeHarness({ keyResponses: { 'cmd+l': LINK }, thread, existing: [pdf] });
  assert.equal(await h.spark.toReceipts(), true);

  assert.deepEqual(tasks(h.effects), [
    ['task', '/usr/local/bin/spark', ['thread', LINK, '--json', '--download-attachments']],
    ['task', '/usr/bin/open', ['-b', 'de.holtwick.mac.receipts-setapp', pdf]],
  ]);
  assert.deepEqual(Object.keys(h.files), []);
});

test('r: without a PDF, writes a stand-in .eml of the latest message and opens that', async () => {
  const h = makeHarness({ keyResponses: { 'cmd+l': LINK } });
  assert.equal(await h.spark.toReceipts(), true);

  const path = '/tmp/T/spark-mail/Spark-42.eml';
  assert.ok(h.files[path]);
  assert.deepEqual(tasks(h.effects).at(-1), ['task', '/usr/bin/open', ['-b', 'de.holtwick.mac.receipts-setapp', path]]);
});

test('.eml has RFC 5322 headers, encoded non-ASCII subject and a base64 UTF-8 body', () => {
  const eml = helpers.buildEml({
    subject: 'Rechnung für November',
    date: '2026-11-12T22:00:00Z',
    from: [{ email: 'a@b.test', name: 'Zoë' }],
    to: [{ email: 'me@example.test' }],
    cc: [],
    body: 'Total: 10 €',
  }, LINK);
  const [head, body] = eml.split('\r\n\r\n');
  const lines = head.split('\r\n');
  assert.ok(lines.includes(`Subject: =?UTF-8?B?${Buffer.from('Rechnung für November').toString('base64')}?=`));
  assert.ok(lines.includes(`From: =?UTF-8?B?${Buffer.from('Zoë').toString('base64')}?= <a@b.test>`));
  assert.ok(lines.includes('To: me@example.test'));
  assert.ok(lines.includes('Date: Thu, 12 Nov 2026 22:00:00 +0000'));
  assert.ok(lines.includes(`X-Spark-Link: ${LINK}`));
  assert.ok(!lines.some(l => l.startsWith('Cc:')), 'empty headers are omitted');
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Total: 10 €');
});

test('base64 matches Node for ASCII, multi-byte and padding cases', () => {
  for (const s of ['', 'a', 'ab', 'abc', 'héllo wörld', '日本語 🎥', 'x'.repeat(100)]) {
    assert.equal(helpers.base64(s), Buffer.from(s, 'utf8').toString('base64'), s);
  }
});

test('Things notes are trimmed to the limit with an ellipsis', () => {
  const thread = makeThread({ body: 'y'.repeat(10000) });
  const url = helpers.thingsURL(thread, helpers.latestMessage(thread), LINK);
  const notes = new URLSearchParams(url.split('?')[1]).get('notes');
  assert.equal(notes.length, 4000);
  assert.ok(notes.endsWith('…'));
});

test('Super+A in Spark Mail shows d, t and r and routes them to the Spark actions', () => {
  assert.deepEqual(appActions.registry['Spark Mail'].map(r => [r[0], r[1], r[2]]), [
    ['d', 'Send to DEVONthink', 'adapter:sparkDevonthink'],
    ['t', 'Send to Things', 'adapter:sparkThings'],
    ['r', 'Send to Receipts', 'adapter:sparkReceipts'],
  ]);

  const grids = [];
  const GridCraft = {
    Action: { new: spec => spec },
    Icon: {
      phosphor: () => ({ kind: 'phosphor' }),
      fromMacIcon: path => ({ kind: 'app', path }),
      forApplication: (id, isBundleID) => ({ kind: 'bundle', id, isBundleID }),
    },
    Grid: { new(mods, key, rows, title) { const g = { rows, title, start() { return this; }, destroy() {} }; grids.push(g); return g; } },
  };
  const effects = [];
  const hs = {
    application: { frontmost: () => ({ name: 'Spark Mail', activate: () => { effects.push('activate'); return true; } }) },
    eventtap: { keyStroke: (...a) => effects.push(['key', ...a]) },
    timer: { doAfter: () => ({}) },
  };
  const unavailable = [];
  const grid = appActions.create({
    hs, GridCraft, gridConfig: { hotkeys: { super: [] }, createGridConfig: () => ({}) },
    onUnavailable: message => { unavailable.push(message); return false; },
  }).show();
  assert.equal(grid.title, 'Spark Mail Actions');
  assert.deepEqual(grid.rows.flat().map(a => a.key), ['d', 't', 'r']);
  assert.deepEqual(grid.rows.flat().map(a => a.icon), [
    { kind: 'bundle', id: 'com.devon-technologies.think', isBundleID: true },
    { kind: 'bundle', id: 'com.culturedcode.ThingsMac', isBundleID: true },
    { kind: 'bundle', id: 'de.holtwick.mac.receipts-setapp', isBundleID: true },
  ], 'each action shows the app it sends the email to');

  // The mock hs lacks pasteboard/task/fs, so the action reports that instead of throwing.
  grid.rows[0][1].handler();
  assert.deepEqual(effects, ['activate']);
  assert.match(unavailable[0], /Could not load Spark Mail actions/);
});
