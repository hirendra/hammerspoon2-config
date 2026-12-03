const test = require('node:test');
const assert = require('node:assert/strict');

test('Music Controls grid constructs Hyper+9 without invoking provider actions', () => {
  const gridCalls = [];
  const registrations = [];
  const providerCalls = [];
  const musicApp = Object.fromEntries(
    ['PlayOrPause', 'SkipForward', 'ThumbsUp', 'ThumbsDown'].map(name => [name, () => providerCalls.push(name)]),
  );
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: { phosphor: name => ({ name }) },
    Grid: { new(...args) { gridCalls.push(args); return { args }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keybindings: { registerGrid(...args) { registrations.push(args); } },
    createGridConfig: () => ({ test: true }),
  };

  const { createMusicGrid } = require('../grids/music.js');
  const grid = createMusicGrid({ GridCraft, gridConfig, musicApp });

  assert.equal(gridCalls.length, 1);
  assert.equal(grid.args, gridCalls[0]);
  assert.deepEqual(gridCalls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
  assert.equal(gridCalls[0][1], '9');
  assert.equal(gridCalls[0][3], 'Music Controls');
  assert.deepEqual(gridCalls[0][2].map(row => row.map(action => action.key)), [['p', 'f'], ['u', 'd']]);
  assert.deepEqual(registrations, [['hyper', '9', 'Music Controls', 'Play, pause, skip, thumbs up/down, now playing']]);
  assert.deepEqual(providerCalls, []);
});

test('Music Controls adds Previous Track and Now Playing when the player has them', () => {
  const calls = [];
  const musicApp = Object.fromEntries(
    ['PlayOrPause', 'SkipForward', 'SkipBackward', 'ThumbsUp', 'ThumbsDown', 'NowPlaying'].map(name => [name, () => calls.push(name)]),
  );
  const GridCraft = { Action: { new: spec => ({ ...spec }) }, Icon: { phosphor: name => ({ name }) } };
  const { createMusicActions } = require('../grids/music.js');
  const rows = createMusicActions({ GridCraft, musicApp });
  assert.deepEqual(rows.map(row => row.map(action => action.key)), [['p', 'b', 'f'], ['u', 'd', 'i']]);
  rows[1][2].handler();
  rows[0][1].handler();
  assert.deepEqual(calls, ['NowPlaying', 'SkipBackward']);
});
