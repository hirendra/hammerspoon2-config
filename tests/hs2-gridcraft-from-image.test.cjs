'use strict';

// GridCraft's Icon.fromImage: an in-memory HSImage (drawn on a canvas, say) as a card icon.
const test = require('node:test');
const assert = require('node:assert/strict');

function withGridCraft(fn) {
  const GC = require('../Spoons/GridCraft.spoon2/init.js');
  const prior = globalThis.hs;
  globalThis.hs = { hotkey: { createModal: () => ({ bind() {}, destroy() {} }) } };
  try { return fn(GC); } finally { globalThis.hs = prior; }
}

test('fromImage wraps an image so a card draws it; no image gives null', () => {
  withGridCraft(GC => {
    const image = { fake: 'hsimage' };
    const icon = GC.Icon.fromImage(image);
    assert.equal(icon.kind, 'image');
    assert.equal(icon.image, image);
    assert.equal(GC.Icon.fromImage(null), null);
    const grid = GC.Grid.new([], null, [[GC.Action.new({ description: 'Magic Mouse', icon, handler() {} })]], 'Bluetooth battery', GC.Configuration.new());
    const drawn = grid._elements(600, 400).filter(element => element.type === 'image');
    assert.equal(drawn.length, 1);
    assert.equal(drawn[0].image, image);
  });
});

test('a card without a key is not padded for one, so a multi-line label stays centred', () => {
  withGridCraft(GC => {
    const grid = GC.Grid.new([], null, [[
      GC.Action.new({ description: 'This Mac\nplugged in', icon: {}, handler() {} }),
      GC.Action.new({ key: 'a', description: 'Clipboard', icon: {}, handler() {} }),
    ]], 'Test', GC.Configuration.new());
    const texts = grid._elements(800, 400).filter(element => element.type === 'text').map(element => element.text);
    assert.deepEqual(texts, ['Test', 'This Mac\nplugged in', 'a   Clipboard'], 'a keyed card keeps its inline key');
  });
});
