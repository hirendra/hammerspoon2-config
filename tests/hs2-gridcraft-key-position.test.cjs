'use strict';

// GridCraft's keyPosition option: "bottom" draws a card's key as a badge along its
// bottom edge, apart from the description. The default keeps the key inline.
const test = require('node:test');
const assert = require('node:assert/strict');

function elementsFor(keyPosition) {
  const GC = require('../Spoons/GridCraft.spoon2/init.js');
  const prior = globalThis.hs;
  globalThis.hs = { hotkey: { createModal: () => ({ bind() {}, destroy() {} }) } };
  try {
    const config = GC.Configuration.new();
    if (keyPosition) config.keyPosition = keyPosition;
    const grid = GC.Grid.new([], null, [[GC.Action.new({ key: 'a', description: 'copied text', icon: {}, handler() {} })]], 'Clipboard', config);
    return grid._elements(600, 400);
  } finally { globalThis.hs = prior; }
}

const texts = elements => elements.filter(e => e.type === 'text').map(e => e.text);

test('by default the key runs inline, before the description', () => {
  assert.deepEqual(texts(elementsFor()), ['Clipboard', 'a   copied text']);
});

test('keyPosition "bottom" draws the description alone and the key in a badge below it', () => {
  const elements = elementsFor('bottom');
  assert.deepEqual(texts(elements), ['Clipboard', 'copied text', 'a']);
  const description = elements.find(e => e.text === 'copied text').frame;
  const key = elements.find(e => e.text === 'a').frame;
  const card = elements.filter(e => e.type === 'rectangle')[1].frame;
  assert.ok(key.y >= description.y + description.h, 'the key is below the description');
  assert.ok(key.y + key.h <= card.y + card.h, 'the key is inside the card');
});

test('the clipboard grid asks for keys at the bottom', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'Spoons/Clipboard.spoon2/lib/clipboard.js'), 'utf8');
  assert.match(source, /config\.keyPosition = 'bottom'/);
});
