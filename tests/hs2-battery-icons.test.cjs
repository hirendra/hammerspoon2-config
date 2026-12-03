'use strict';

// modules/battery-icons.js: the ring gauge drawn for each card of the Super+B grid.
const test = require('node:test');
const assert = require('node:assert/strict');
const { renderGauge, levelColor, symbolImage, SYMBOLS, SIZE } = require('../modules/battery-icons.js');

/** A fake hs.canvas that records every canvas, its elements, and whether it was destroyed. */
function fakes({ symbols = ['laptopcomputer', 'magicmouse.fill', 'iphone'], snapshot = () => ({ snapshotOf: 'canvas' }) } = {}) {
  const canvases = [];
  const hs = { canvas: { create: frame => {
    const canvas = { frame, elements: [], destroyed: false,
      appendElements(list) { this.elements.push(...list); },
      imageFromCanvas() { return snapshot(this); },
      destroy() { this.destroyed = true; } };
    canvases.push(canvas);
    return canvas;
  } } };
  const HSImage = { fromSymbol: name => (symbols.includes(name) ? { symbol: name } : null) };
  return { hs, HSImage, canvases };
}

const mainCanvas = canvases => canvases.find(canvas => canvas.frame.w === SIZE);
const arcs = canvas => canvas.elements.filter(element => element.type === 'arc');

test('levelColor: green above 40, amber at or under 40, red at or under the threshold', () => {
  assert.equal(levelColor(100).green > levelColor(100).red, true, 'green');
  assert.deepEqual(levelColor(41), levelColor(100));
  assert.deepEqual(levelColor(40), levelColor(21));
  assert.notDeepEqual(levelColor(40), levelColor(41));
  assert.deepEqual(levelColor(20), levelColor(0));
  assert.notDeepEqual(levelColor(20), levelColor(21));
  assert.deepEqual(levelColor(30, 35), levelColor(0), 'the red threshold is configurable');
});

test('the progress arc starts at 12 o\'clock (-90°) and sweeps the level, running the way the canvas expects', () => {
  const f = fakes();
  renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level: 80 });
  const [track, progress] = arcs(mainCanvas(f.canvases));
  assert.deepEqual([track.startAngle, track.endAngle], [0, 360], 'the track is the full ring');
  assert.deepEqual([progress.startAngle, progress.endAngle], [-90, -90 + 288]);
  assert.equal(progress.arcClockwise, undefined, 'arcClockwise would draw the complement on this canvas');
});

test('a level of 0 draws no progress arc, 100 a full one; levels are clamped', () => {
  const sweepOf = level => {
    const f = fakes();
    renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level });
    const [, progress] = arcs(mainCanvas(f.canvases));
    return progress ? progress.endAngle - progress.startAngle : 0;
  };
  assert.equal(sweepOf(0), 0);
  assert.equal(sweepOf(100), 360);
  assert.equal(sweepOf(150), 360);
});

test('the text is the rounded percentage; no reading gives an empty ring and a dash', () => {
  const textOf = options => {
    const f = fakes();
    renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', ...options });
    return { text: mainCanvas(f.canvases).elements.find(element => element.type === 'text'), arcs: arcs(mainCanvas(f.canvases)).length };
  };
  assert.equal(textOf({ level: 87.6 }).text.text, '88%');
  assert.ok(textOf({ level: 100 }).text.textSize < textOf({ level: 99 }).text.textSize, 'three digits are set smaller to fit the ring');
  const none = textOf({ level: null });
  assert.equal(none.text.text, '—');
  assert.equal(none.arcs, 1, 'only the track');
});

test('a device not connected now is drawn dimmer', () => {
  const alphaOf = dim => {
    const f = fakes();
    renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level: 60, dim });
    const [, progress] = arcs(mainCanvas(f.canvases));
    return progress.strokeColor.alpha;
  };
  assert.equal(alphaOf(false), 1);
  assert.ok(alphaOf(true) < 0.6);
});

test('the glyph is the first SF Symbol that exists, drawn white through a template-tinting canvas', () => {
  const f = fakes({ symbols: ['magicmouse'] });
  assert.deepEqual(symbolImage(f.HSImage, 'mouse'), { symbol: 'magicmouse' }, 'falls through to the second candidate');
  renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level: 50 });
  const glyphCanvas = f.canvases.find(canvas => canvas.frame.w !== SIZE);
  assert.ok(glyphCanvas, 'a small canvas tints the glyph');
  assert.deepEqual(glyphCanvas.elements.map(element => element.type), ['image', 'rectangle']);
  assert.equal(glyphCanvas.elements[1].compositeRule, 'sourceAtop');
  assert.equal(glyphCanvas.destroyed, true);
  assert.ok(mainCanvas(f.canvases).elements.some(element => element.type === 'image'), 'and the main ring shows it');
});

test('no symbol installed for a kind still draws the ring; an unknown kind uses the generic glyph list', () => {
  const f = fakes({ symbols: [] });
  const image = renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level: 50 });
  assert.ok(image);
  assert.ok(!mainCanvas(f.canvases).elements.some(element => element.type === 'image'));
  assert.equal(symbolImage(fakes({ symbols: ['wave.3.right'] }).HSImage, 'no-such-kind').symbol, 'wave.3.right');
  assert.ok(Object.keys(SYMBOLS).includes('case') && Object.keys(SYMBOLS).includes('mac'));
});

test('every canvas is destroyed, even when drawing throws; without hs.canvas nothing is drawn', () => {
  const f = fakes({ snapshot: () => { throw new Error('render failed'); } });
  assert.throws(() => renderGauge({ hs: f.hs, HSImage: f.HSImage, kind: 'mouse', level: 50 }), /render failed/);
  assert.ok(f.canvases.length > 0 && f.canvases.every(canvas => canvas.destroyed));
  assert.equal(renderGauge({ hs: {}, HSImage: {}, kind: 'mouse', level: 50 }), null);
});
