const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function loadJumpTo(hs) {
  globalThis.hs = hs;
  const modules = ['../modules/jumpto.js', '../modules/music-url.js', '../modules/system.js', '../modules/location.js', '../modules/vpn.js', '../modules/firewall.js'];
  for (const m of modules) delete require.cache[require.resolve(m)];
  return require('../modules/jumpto.js');
}

function mockHs() {
  const calls = { bind: [], applescript: [], notify: [], openURL: [] };
  const hs = {
    urlevent: {
      bind: (name, fn) => calls.bind.push([name, fn]),
      openURL: url => { calls.openURL.push(url); return true; },
    },
    osascript: { applescript: script => { calls.applescript.push(script); return Promise.resolve({ success: true }); } },
    notify: { show: (...args) => calls.notify.push(args) },
    timer: { doAfter: () => {} },
    eventtap: { keyStroke: () => {} },
  };
  return { hs, calls };
}

test('jumpto.js is inert on import and bindURL registers only the jumpto event', () => {
  const { hs, calls } = mockHs();
  const jump = loadJumpTo(hs);
  assert.equal(calls.bind.length, 0);
  assert.deepEqual(Object.keys(jump).sort(), ['bindURL', 'jumpTo', 'listTargets']);
  jump.bindURL();
  assert.deepEqual(calls.bind.map(([name]) => name), ['jumpto']);
});

test('keys 1-3 switch to Safari tabs 1-3 (Reddit, GPT Researcher, Mac Power Users)', async () => {
  const { hs, calls } = mockHs();
  const jump = loadJumpTo(hs);
  for (const [target, tab] of [['reddit', 1], ['gpt-researcher', 2], ['mac-power-users', 3]]) {
    await jump.jumpTo(target);
    assert.match(calls.applescript.at(-1), new RegExp(`tab ${tab} of front window`));
  }
  for (const old of ['fang-mac', 'fang-linux', 'fang-dnimac', 'hermit-mac', 'kermit-linux']) {
    assert.ok(!jump.listTargets().includes(old), `${old} should be gone`);
  }
});

function chromeHs({ tabTitle = '', success = true, windows = [] } = {}) {
  const { hs, calls } = mockHs();
  calls.focused = [];
  hs.osascript.applescript = script => {
    calls.applescript.push(script);
    return Promise.resolve(success ? { success: true, result: tabTitle } : { success: false });
  };
  hs.application = {
    matchingBundleID: id => (id === 'com.google.Chrome'
      ? { allWindows: windows.map(title => ({ title, focus: () => calls.focused.push(title) })) } : null),
  };
  hs.eventtap.keyStroke = () => { throw new Error('no keystrokes: Jump To no longer presses Return'); };
  return { hs, calls };
}

test('notebooklm switches to the Chrome tab at notebook.google.com without Alfred', async () => {
  const { hs, calls } = chromeHs({ tabTitle: 'Gemini Notebook', windows: ['Inbox - Google Chrome - Me', 'Gemini Notebook - Google Chrome - Me (work)'] });
  const jump = loadJumpTo(hs);
  assert.equal(await jump.jumpTo('notebooklm'), true);
  const script = calls.applescript.at(-1);
  assert.match(script, /set needle to "notebook\.google\.com"/);
  assert.match(script, /if \(URL of t\) contains needle then/, 'matches the web address only');
  assert.doesNotMatch(script, /title of t\) contains/);
  assert.match(script, /exists process "Google Chrome"/, 'never launches Chrome');
  assert.doesNotMatch(script, /Alfred/);
  assert.deepEqual(calls.focused, ['Gemini Notebook - Google Chrome - Me (work)'], 'the window showing the tab is focused');
  assert.deepEqual(calls.openURL, []);
});

test('google-meet opens its fallback page when no Chrome tab is at meet.google.com', async () => {
  const { hs, calls } = chromeHs({ tabTitle: '' });
  const jump = loadJumpTo(hs);
  assert.equal(await jump.jumpTo('google-meet'), true);
  assert.match(calls.applescript.at(-1), /set needle to "meet\.google\.com"/);
  assert.deepEqual(calls.openURL, ['https://meet.google.com']);
});

test('a Chrome tab target with no match and no fallback says so', async () => {
  const { hs, calls } = chromeHs({ tabTitle: '' });
  const jump = loadJumpTo(hs);
  assert.equal(await jump.jumpTo('google-drive'), false);
  assert.deepEqual(calls.notify.map(n => n[1]), ['No Chrome tab at drive.google.com']);
});

test('the Jump To module and docs no longer mention Alfred', () => {
  for (const file of ['modules/jumpto.js', 'docs/CONFIGURE.md', 'docs/INSTALL.md', 'config/user.example.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /Alfred|chrome_tab|browser-tabs/, file);
  }
});


test('music-url.js no longer carries Jump To, and callers point at jumpto.js', () => {
  const { hs } = mockHs();
  loadJumpTo(hs);
  const musicURL = require('../modules/music-url.js');
  assert.equal(musicURL.jumpTo, undefined);
  assert.equal(musicURL.init, undefined);
  const init = fs.readFileSync(path.join(root, 'init.js'), 'utf8');
  assert.match(init, /require\("\.\/modules\/jumpto\.js"\)\.bindURL\(\)/);
  const callers = ['grids/jump.js'];
  for (const file of callers) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(src, /modules\/jumpto\.js'\)\.jumpTo/, file);
    assert.doesNotMatch(src, /music-url\.js'\)\.jumpTo/, file);
  }
});

test('drag-to-downloads is removed: no module, no URL handler, no smoke controller', () => {
  assert.ok(!fs.existsSync(path.join(root, 'modules/drag-to-downloads.js')));
  const init = fs.readFileSync(path.join(root, 'init.js'), 'utf8');
  assert.doesNotMatch(init, /drag-?to-?downloads|dragToDownloads/i);
  const { CONTROLLER_CHECKS } = require('../scripts/smoke.cjs');
  assert.equal(CONTROLLER_CHECKS.dragToDownloadsController, undefined);
});

