const test = require('node:test');
const assert = require('node:assert/strict');
const { renderBadge, COLORS } = require('../modules/help-icons.js');

function mocks(existing) {
  const canvases = [];
  const hs = { canvas: { create: () => { const c = { elements: [], appendElements(e) { c.elements.push(...e); }, imageFromCanvas: () => ({ image: c.elements.length }), destroy() { c.destroyed = true; } }; canvases.push(c); return c; } } };
  const HSImage = { fromSymbol: name => (existing.includes(name) ? { symbol: name } : null) };
  return { hs, HSImage, canvases };
}

test('renderBadge draws the first symbol that exists, on a rounded colour badge', () => {
  const { hs, HSImage, canvases } = mocks(['switch.2']);
  const image = renderBadge({ hs, HSImage, kind: 'alert', symbols: ['nope.1', 'switch.2'] });
  assert.ok(image);
  const badge = canvases[0];
  assert.equal(badge.elements[0].type, 'rectangle');
  assert.equal(badge.elements[0].fillColor.red, COLORS.alert.red);
  assert.ok(badge.elements.some(e => e.type === 'image'), 'the glyph is on the badge');
  assert.ok(canvases.every(c => c.destroyed), 'every canvas is destroyed');
});

test('renderBadge still returns a plain badge when no symbol exists, and null without hs.canvas', () => {
  const { hs, HSImage, canvases } = mocks([]);
  assert.ok(renderBadge({ hs, HSImage, kind: 'alt', symbols: ['nope'] }));
  assert.equal(canvases[0].elements.some(e => e.type === 'image'), false);
  assert.equal(renderBadge({ hs: {}, HSImage, kind: 'alt', symbols: [] }), null);
});
