'use strict';

// Icons for the Help grid: a rounded colour badge with a white SF Symbol on it, drawn
// with hs.canvas and turned into an image. The colour says what kind of shortcut a
// card is (system, windows, media, ...), so the grid can be scanned by colour.
//
// Importing is inert: nothing is drawn until renderBadge() is called.

const { whiteGlyph } = require('./battery-icons.js');

const SIZE = 256;
const RADIUS = 58;
const GLYPH = 142;

// Badge colours, one per kind of shortcut.
const COLORS = {
  system: { red: 0.36, green: 0.42, blue: 0.56 },
  window: { red: 0.20, green: 0.60, blue: 0.62 },
  media: { red: 0.88, green: 0.32, blue: 0.52 },
  alert: { red: 0.90, green: 0.33, blue: 0.30 },
  action: { red: 0.95, green: 0.60, blue: 0.20 },
  web: { red: 0.25, green: 0.52, blue: 0.95 },
  notes: { red: 0.90, green: 0.74, blue: 0.20 },
  apps: { red: 0.58, green: 0.40, blue: 0.88 },
  files: { red: 0.30, green: 0.62, blue: 0.95 },
  super: { red: 0.40, green: 0.40, blue: 0.85 },
  alt: { red: 0.30, green: 0.70, blue: 0.45 },
  hyper: { red: 0.50, green: 0.52, blue: 0.58 },
};

/** Lightens a colour toward white by `amount` (0 to 1), for the top of the badge. */
const lighten = (color, amount) => ({
  red: color.red + (1 - color.red) * amount,
  green: color.green + (1 - color.green) * amount,
  blue: color.blue + (1 - color.blue) * amount,
});

/**
 * Draws one badge and returns it as an image, or null if it could not be drawn.
 * @param {object} options
 * @param {string} options.kind       A key of COLORS.
 * @param {string[]} options.symbols  SF Symbol names, the first that exists is drawn.
 */
function renderBadge({ hs = globalThis.hs, HSImage = globalThis.HSImage, kind = 'system', symbols = [] } = {}) {
  if (!hs || !hs.canvas || typeof hs.canvas.create !== 'function' || !HSImage) return null;
  const color = COLORS[kind] || COLORS.system;
  const canvas = hs.canvas.create({ x: 0, y: 0, w: SIZE, h: SIZE });
  try {
    const body = { x: 8, y: 8, w: SIZE - 16, h: SIZE - 16 };
    const elements = [
      { type: 'rectangle', action: 'fill', frame: body, roundedRectRadii: { xRadius: RADIUS, yRadius: RADIUS }, fillColor: { ...color, alpha: 1 } },
      // A lighter top half gives the badge a little depth.
      { type: 'rectangle', action: 'fill', frame: { x: body.x, y: body.y, w: body.w, h: body.h / 2 }, roundedRectRadii: { xRadius: RADIUS, yRadius: RADIUS }, fillColor: { ...lighten(color, 0.18), alpha: 0.55 } },
      { type: 'rectangle', action: 'stroke', frame: body, roundedRectRadii: { xRadius: RADIUS, yRadius: RADIUS }, strokeColor: { red: 1, green: 1, blue: 1, alpha: 0.22 }, strokeWidth: 3 },
    ];
    const glyph = whiteGlyph(hs, HSImage, symbols, GLYPH * 2);
    if (glyph) {
      elements.push({
        type: 'image', image: glyph, imageScaling: 'scaleProportionally', imageAlignment: 'center',
        frame: { x: (SIZE - GLYPH) / 2, y: (SIZE - GLYPH) / 2, w: GLYPH, h: GLYPH },
      });
    }
    canvas.appendElements(elements);
    return canvas.imageFromCanvas();
  } finally {
    canvas.destroy();
  }
}

module.exports = { renderBadge, COLORS, SIZE };
