const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const modulePath = '../modules/music-url.js';

function loadMusicURLWith(hs) {
  globalThis.hs = hs;
  delete require.cache[require.resolve(modulePath)];
  for (const m of ['system', 'location', 'vpn', 'firewall']) delete require.cache[require.resolve(`../modules/${m}.js`)];
  return require(modulePath);
}

test('music URL handler is bound once at startup and preserves primary-to-Pandora fallback', async () => {
  const handlers = new Map();
  let bindCalls = 0;
  const hs = {
    urlevent: {
      bind(name, callback) { bindCalls++; handlers.set(name, callback); },
    },
    wifi: { currentNetwork: () => 'HomeNet' },
  };
  const musicURL = loadMusicURLWith(hs);
  let fallbackCalls = 0;
  musicURL.configureMusic({
    home: { PlayOrPause() { throw new Error('simulated primary failure'); } },
    other: { PlayOrPause() { fallbackCalls++; return true; } },
  });

  assert.equal(musicURL.bindProviderURLs(), true);
  assert.ok(handlers.has('soco'));
  assert.ok(handlers.has('pandora'), 'Pandora fallback URL must be bound even at home');
  assert.equal(musicURL.bindMusicURL(), true);
  assert.equal(musicURL.bindMusicURL(), true);
  assert.equal(bindCalls, 3, 'provider routes and the generic music route bind once each');
  assert.ok(handlers.has('music'));
  assert.equal(await handlers.get('music')('music', { action: 'PlayOrPause' }), true);
  assert.equal(fallbackCalls, 1);

  const initSource = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(initSource, /musicURLModule\.bindMusicURL\(\)/,
    'startup must register the generic music URL handler');
  delete globalThis.hs;
});

test('music grid writes usage entries through the v2 tracker module', () => {
  const appended = [];
  const launched = [];
  const hs = {
    fs: {
      homeDirectory: () => '/mock-home',
      mkdir: () => true,
      append(file, contents) { appended.push({ file, contents }); return true; },
    },
  };
  globalThis.hs = hs;
  delete require.cache[require.resolve('../grids/music.js')];
  delete require.cache[require.resolve('../modules/usage-tracker.js')];
  const musicGrid = require('../grids/music.js');
  const GridCraft = {
    Action: { new: spec => spec },
    Icon: { phosphor: () => ({}) },
  };
  const rows = musicGrid.createMusicActions({
    GridCraft,
    musicApp: {
      PlayOrPause() { launched.push('play-pause'); },
      SkipForward() {},
      ThumbsUp() {},
      ThumbsDown() {},
    },
  });

  rows[0][0].handler();
  assert.deepEqual(launched, ['play-pause']);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].file, '/mock-home/Library/Application Support/Hammerspoon 2/usage.jsonl');
  assert.deepEqual(JSON.parse(appended[0].contents), {
    ts: JSON.parse(appended[0].contents).ts,
    grid: 'music',
    key: 'p',
    desc: 'Music PlayOrPause',
  });
  delete globalThis.hs;
});

test('music action diagnostics identify the provider captured by the grid and the action route', async () => {
  const messages = [];
  const originalLog = console.log;
  console.log = (...args) => messages.push(args.join(' '));
  try {
    const musicURL = loadMusicURLWith({ urlevent: {} });
    musicURL.configureMusic({
      work: { PlayOrPause() { return true; } },
      other: { PlayOrPause() { return true; } },
    });

    const app = musicURL.getMusicApp('work');
    await app.PlayOrPause();

    assert.ok(messages.some(message => message.includes('Provider captured for location=work: Squeezebox')));
    assert.ok(messages.some(message => message.includes('Dispatching Squeezebox.PlayOrPause')));
  } finally {
    console.log = originalLog;
    delete globalThis.hs;
  }
});

test('Keyboard Maestro URL diagnostics report accepted and rejected handoffs without launching a real macro', () => {
  const messages = [];
  const originalLog = console.log;
  console.log = (...args) => messages.push(args.join(' '));
  try {
    const results = [true, false];
    const urls = [];
    const providers = require('../modules/music-providers.js').createMusicProviders({
      hs: { urlevent: { openURL(url) { urls.push(url); return results.shift(); } } },
      notify() {},
    });

    // Sonos thumbs are the music actions still run by Keyboard Maestro.
    assert.equal(providers.home.ThumbsUp(), true);
    assert.equal(providers.home.ThumbsUp(), false);
    assert.deepEqual(urls, [
      'kmtrigger://macro=Sonos%20Pandora%20Thumbs%20Up',
      'kmtrigger://macro=Sonos%20Pandora%20Thumbs%20Up',
    ]);
    assert.ok(messages.some(message => message.includes('Sonos thumbs up: dispatching kmtrigger URL')));
    assert.ok(messages.some(message => message.includes('Sonos thumbs up: kmtrigger result=accepted')));
    assert.ok(messages.some(message => message.includes('Sonos thumbs up: kmtrigger result=rejected')));
  } finally {
    console.log = originalLog;
  }
});

test('grid music controls follow a location change without a reload', async () => {
  let network = 'HomeNet';
  const hs = { wifi: { currentNetwork: () => network }, notify: { show() {} } };
  const musicURL = loadMusicURLWith(hs);
  const system = require('../modules/system.js');
  const played = [];
  musicURL.configureMusic({
    home: { PlayOrPause() { played.push('sonos'); return true; } },
    work: { PlayOrPause() { played.push('squeezebox'); return true; } },
    other: { PlayOrPause() { played.push('pandora'); return true; } },
  });
  const controls = musicURL.liveMusicApp();
  await controls.PlayOrPause();
  network = 'OfficeNet';
  system.clearLocationCache(); // what every Wi-Fi change does
  await controls.PlayOrPause();
  assert.deepEqual(played, ['sonos', 'squeezebox']);
  delete globalThis.hs;
});

test('Hyper+9 and the Actions grid Music card both get the live music controls', () => {
  const initSource = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  const actions = initSource.indexOf('gridFactories.actions(');
  const musicGrid = initSource.indexOf('gridFactories.music(');
  const configured = initSource.indexOf('musicURLModule.configureMusic(');
  assert.ok(configured > 0 && configured < actions && configured < musicGrid,
    'music providers must be configured before either grid is built');
  assert.match(initSource.slice(actions, actions + 300), /musicApp: globalThis\.musicURLModule\.liveMusicApp\(\)/);
  assert.match(initSource.slice(musicGrid, musicGrid + 300), /musicApp: globalThis\.musicURLModule\.liveMusicApp\(\)/);
  assert.doesNotMatch(initSource, /musicApp: globalThis\.musicURLModule\.getMusicApp\(\)/,
    'a captured player would not follow location changes');
});
