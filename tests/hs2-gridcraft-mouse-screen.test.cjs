// GridCraft displayScreen="mouse": the grid opens on the screen under the pointer,
// via hs.mouse.getCurrentScreen(), and falls back to the main screen (silently)
// when that lookup is missing or returns nothing.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const GridCraft = require(path.join(__dirname, '..', 'Spoons', 'GridCraft.spoon2', 'init.js'));

const MAIN = { name: 'main' };
const PRIMARY = { name: 'primary' };
const POINTER = { name: 'pointer' };

function makeHs(mouse) {
  const hs = {
    screen: { main: () => MAIN, primary: () => PRIMARY },
    hotkey: {
      createModal: () => ({ bind() {}, enter() {}, exit() {}, destroy() {}, onEnter: null, onExit: null }),
      bind: () => { throw new Error('the test grid must not bind a trigger'); },
    },
  };
  if (mouse !== undefined) hs.mouse = mouse;
  return hs;
}

function screenFor(displayScreen, mouse) {
  const prior = globalThis.hs;
  const priorWarn = console.warn;
  const warnings = [];
  globalThis.hs = makeHs(mouse);
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const config = GridCraft.Configuration.new();
    config.displayScreen = displayScreen;
    const grid = GridCraft.Grid.new([], null, [[{ key: 'a', description: 'A', classes: [], submenu: null }]], 'T', config);
    return { screen: grid._screen(), again: grid._screen(), warnings };
  } finally {
    globalThis.hs = prior;
    console.warn = priorWarn;
  }
}

test('mouse: uses the screen under the pointer', () => {
  const { screen, warnings } = screenFor('mouse', { getCurrentScreen: () => POINTER });
  assert.equal(screen, POINTER);
  assert.deepEqual(warnings, []);
});

test('mouse: falls back to the main screen when the lookup is unavailable or empty', () => {
  for (const mouse of [undefined, {}, { getCurrentScreen: () => null }, { getCurrentScreen: () => { throw new Error('x'); } }]) {
    const { screen, again, warnings } = screenFor('mouse', mouse);
    assert.equal(screen, MAIN);
    assert.equal(again, MAIN);
    assert.deepEqual(warnings, [], 'the fallback must not spam the console');
  }
});

test('main and primary are unaffected by the pointer', () => {
  const mouse = { getCurrentScreen: () => POINTER };
  assert.equal(screenFor('main', mouse).screen, MAIN);
  assert.equal(screenFor('primary', mouse).screen, PRIMARY);
});
