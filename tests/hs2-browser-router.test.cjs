const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// modules/browser-router.js: Google links in Chrome, everything else in Safari.
const { hostOf, chooseBrowser, createBrowserRouter, HAMMERSPOON } = require('../modules/browser-router.js');

const CHROME = 'com.google.Chrome';
const SAFARI = 'com.apple.Safari';
const browsers = {
  fallback: SAFARI,
  rules: [{ name: 'Google', bundle: CHROME, hosts: ['google.com', 'googleusercontent.com', 'goo.gl', 'g.co'] }],
};

test('Google hosts and their subdomains go to Chrome', () => {
  for (const url of ['https://google.com', 'https://www.google.com/search?q=x', 'https://docs.google.com/document/d/1',
    'https://mail.google.com/mail/u/0', 'https://meet.google.com/abc', 'http://Accounts.Google.COM./signin',
    'https://lh3.googleusercontent.com/a.png', 'https://goo.gl/maps/x', 'https://g.co/kgs/x',
    'https://user@drive.google.com:443/drive']) {
    assert.equal(chooseBrowser(url, browsers), CHROME, url);
  }
});

test('everything else goes to Safari, including look-alikes', () => {
  for (const url of ['https://example.com', 'https://notgoogle.com', 'https://google.com.evil.example/x',
    'https://www.youtube.com/watch?v=x', 'https://example.com/?next=https://google.com', 'not a url']) {
    assert.equal(chooseBrowser(url, browsers), SAFARI, url);
  }
  assert.equal(hostOf('https://Docs.Google.com:443/x'), 'docs.google.com');
});

function mockHs({ fails = [] } = {}) {
  const opened = [];
  const notices = [];
  const hs = {
    urlevent: {
      httpCallback: null,
      openURLWithBundle: (url, bundle) => { opened.push([url, bundle]); return !fails.includes(bundle); },
      getDefaultHandler: () => HAMMERSPOON,
    },
    notify: { show: (_t, m) => notices.push(m) },
  };
  return { hs, opened, notices };
}

test('start() installs the link callback; stop() removes it', () => {
  const { hs, opened } = mockHs();
  const router = createBrowserRouter({ hs, browsers }).start();
  assert.deepEqual(router.getState(), { active: true, isDefault: true, defaultHandler: HAMMERSPOON });
  hs.urlevent.httpCallback('https', 'docs.google.com', {}, 'https://docs.google.com/d/1', 0);
  hs.urlevent.httpCallback('https', 'example.com', {}, 'https://example.com/', 0);
  assert.deepEqual(opened, [['https://docs.google.com/d/1', CHROME], ['https://example.com/', SAFARI]]);
  router.stop();
  assert.equal(hs.urlevent.httpCallback, null);
});

test('a browser that cannot open the link falls back to Safari, and says so', () => {
  const { hs, opened, notices } = mockHs({ fails: [CHROME] });
  createBrowserRouter({ hs, browsers }).start();
  assert.equal(hs.urlevent.httpCallback('https', 'meet.google.com', {}, 'https://meet.google.com/x', 0), true);
  assert.deepEqual(opened.map(o => o[1]), [CHROME, SAFARI]);
  assert.equal(notices.length, 1);
});

test('links are never sent back through the default browser', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'modules', 'browser-router.js'), 'utf8');
  assert.doesNotMatch(source, /urlevent\.openURL\(/, 'openURL would loop back to Hammerspoon 2');
});

test('init.js starts the router at load', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /globalThis\.browserRouter = startController\("browser router",/);
  assert.match(source, /createBrowserRouter\(\{ hs \}\)/);
});
