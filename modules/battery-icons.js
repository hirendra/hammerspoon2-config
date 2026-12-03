'use strict';

// Icons for the Super+B battery grid: a ring gauge per device, drawn with hs.canvas and
// turned into an image. The ring is filled to the battery level and coloured by it
// (green, amber at or under 40%, red at or under the low-battery threshold); the device's
// glyph and the percentage sit inside. A device that is not connected now is drawn dim;
// one with no battery reading gets an empty ring and a dash.
//
// Importing is inert: nothing is drawn until renderGauge() is called.

const SIZE = 256;
const CENTER = SIZE / 2;
const RING_RADIUS = 108;
const RING_WIDTH = 18;
const GLYPH_SIZE = 76;

const GREEN = { red: 0.30, green: 0.85, blue: 0.45 };
const AMBER = { red: 1.00, green: 0.76, blue: 0.25 };
const RED = { red: 1.00, green: 0.35, blue: 0.33 };
const WHITE = { red: 1, green: 1, blue: 1 };

/** SF Symbol per kind of device, tried in order (the first that exists on this macOS is used). */
const SYMBOLS = {
  mac: ['laptopcomputer', 'macbook'],
  earbuds: ['airpods.gen4', 'airpods.gen3', 'airpods', 'earbuds'],
  case: ['earbuds.case', 'airpods.gen3', 'airpods'],
  headphones: ['headphones', 'airpodsmax'],
  mouse: ['magicmouse.fill', 'magicmouse', 'computermouse.fill', 'computermouse'],
  trackpad: ['rectangle.and.hand.point.up.left.filled', 'rectangle.and.hand.point.up.left', 'hand.point.up.left.fill', 'computermouse'],
  keyboard: ['keyboard'],
  phone: ['iphone.gen3', 'iphone'],
  tablet: ['ipad'],
  watch: ['applewatch'],
  device: ['dot.radiowaves.left.and.right', 'wave.3.right'],
};

const withAlpha = (color, alpha) => ({ ...color, alpha });

/** The colour for a level: red at or under `low`, amber at or under 40%, otherwise green. */
function levelColor(level, low = 20) {
  if (level <= low) return RED;
  if (level <= 40) return AMBER;
  return GREEN;
}

/** The first SF Symbol that exists, as an image, or null. `kind` is a key of SYMBOLS or a list of symbol names. */
function symbolImage(HSImage, kind) {
  for (const name of Array.isArray(kind) ? kind : SYMBOLS[kind] || SYMBOLS.device) {
    const image = HSImage.fromSymbol(name);
    if (image) return image;
  }
  return null;
}

/** The symbol drawn white: it is a template image, so it is tinted by a fill that keeps its shape. */
function whiteGlyph(hs, HSImage, kind, size) {
  const symbol = symbolImage(HSImage, kind);
  if (!symbol) return null;
  const canvas = hs.canvas.create({ x: 0, y: 0, w: size, h: size });
  try {
    canvas.appendElements([
      { type: 'image', image: symbol, frame: { x: 0, y: 0, w: size, h: size }, imageScaling: 'scaleProportionally', imageAlignment: 'center' },
      { type: 'rectangle', action: 'fill', fillColor: { ...WHITE, alpha: 1 }, compositeRule: 'sourceAtop' },
    ]);
    return canvas.imageFromCanvas();
  } finally {
    canvas.destroy();
  }
}

/**
 * Draws the gauge for one device and returns it as an image, or null if it could not be drawn.
 * @param {object} options
 * @param {string} options.kind      A key of SYMBOLS.
 * @param {number|null} options.level 0 to 100, or null when there is no reading.
 * @param {boolean} [options.dim]    The device is not connected now.
 * @param {number} [options.low]     The level at or under which the ring is red.
 */
function renderGauge({ hs = globalThis.hs, HSImage = globalThis.HSImage, kind = 'device', level = null, dim = false, low = 20 } = {}) {
  if (!hs || !hs.canvas || typeof hs.canvas.create !== 'function' || !HSImage) return null;
  const known = typeof level === 'number' && Number.isFinite(level);
  const fade = dim ? 0.45 : 1;
  const color = known ? levelColor(level, low) : WHITE;
  const sweep = known ? Math.max(0, Math.min(100, level)) * 3.6 : 0;
  const canvas = hs.canvas.create({ x: 0, y: 0, w: SIZE, h: SIZE });
  try {
    const elements = [
      { type: 'circle', action: 'fill', center: { x: CENTER, y: CENTER }, radius: RING_RADIUS + RING_WIDTH / 2, fillColor: withAlpha(WHITE, 0.05 * fade) },
      { type: 'arc', action: 'stroke', center: { x: CENTER, y: CENTER }, radius: RING_RADIUS, startAngle: 0, endAngle: 360, strokeWidth: RING_WIDTH, strokeColor: withAlpha(WHITE, 0.16 * fade) },
    ];
    if (sweep > 0) {
      elements.push({
        type: 'arc', action: 'stroke', center: { x: CENTER, y: CENTER }, radius: RING_RADIUS, startAngle: -90, endAngle: -90 + sweep,
        strokeWidth: RING_WIDTH, strokeColor: withAlpha(color, fade),
      });
    }
    const glyph = whiteGlyph(hs, HSImage, kind, GLYPH_SIZE * 2);
    if (glyph) {
      elements.push({
        type: 'image', image: glyph, imageAlpha: 0.9 * fade, imageScaling: 'scaleProportionally', imageAlignment: 'center',
        frame: { x: CENTER - GLYPH_SIZE / 2, y: known ? 46 : CENTER - GLYPH_SIZE / 2 - 14, w: GLYPH_SIZE, h: GLYPH_SIZE },
      });
    }
    elements.push({
      type: 'text', text: known ? `${Math.round(level)}%` : '—', textSize: !known ? 50 : level >= 100 ? 52 : 62, textWeight: 'bold', textDesign: 'rounded',
      textAlignment: 'center', textColor: withAlpha(WHITE, fade), frame: { x: 0, y: known ? 128 : 152, w: SIZE, h: 80 },
    });
    canvas.appendElements(elements);
    return canvas.imageFromCanvas();
  } finally {
    canvas.destroy();
  }
}

module.exports = { renderGauge, levelColor, symbolImage, whiteGlyph, SYMBOLS, SIZE };
