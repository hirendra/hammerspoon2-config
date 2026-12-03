'use strict';

// Shared helpers for grids whose cards come from config/user.js. Importing is inert.
//
// A card is `{ key, name, icon, <one kind> }` or `{ key, empty: true }`. The kinds
// each grid understands are listed beside its card list in config/user.example.js.
//
// An icon is one of:
//   'phosphor:<name>'   a bundled Phosphor icon; a -fill, -duotone, -bold, -thin or
//                       -light suffix picks that weight, otherwise regular
//   'image:<path>'      a PNG, JPEG or SVG file
//   'bundle:<id>'       the icon of the app with that bundle ID
//   '/path/To.app'      the icon of that app
const WEIGHTS = ['fill', 'duotone', 'bold', 'thin', 'light'];
const IMAGE_TYPES = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

function iconFor(GridCraft, spec) {
  if (typeof spec !== 'string' || !spec) return undefined;
  if (spec.startsWith('phosphor:')) {
    const name = spec.slice('phosphor:'.length);
    const weight = WEIGHTS.find(w => name.endsWith(`-${w}`)) || 'regular';
    return GridCraft.Icon.phosphor(name, weight);
  }
  if (spec.startsWith('image:')) {
    const path = spec.slice('image:'.length);
    const extension = (path.match(/\.([a-z]+)$/i) || [])[1] || 'png';
    return GridCraft.Icon.fileContents(path, IMAGE_TYPES[extension.toLowerCase()] || 'image/png');
  }
  if (spec.startsWith('bundle:')) return GridCraft.Icon.forApplication(spec.slice('bundle:'.length), true);
  return GridCraft.Icon.fromMacIcon(spec);
}

// The one kind a card names, or null for an empty card. Throws when a card names
// none of `kinds` or more than one, so a typo in config/user.js is caught at load.
function kindOf(card, kinds, gridName) {
  if (!card || typeof card !== 'object') throw new TypeError(`${gridName}: every card must be an object`);
  if (card.empty) return null;
  const found = kinds.filter(kind => card[kind] !== undefined);
  if (found.length !== 1) {
    throw new TypeError(`${gridName}: card '${card.key}' must have exactly one of ${kinds.join(', ')}` +
      (found.length ? ` (has ${found.join(', ')})` : ''));
  }
  return found[0];
}

// 'cmd+shift+ctrl+n' -> { mods: ['cmd', 'shift', 'ctrl'], key: 'n' }
function parseKeys(chord) {
  const parts = String(chord).split('+').map(part => part.trim()).filter(Boolean);
  return { mods: parts.slice(0, -1), key: parts[parts.length - 1] };
}

// Throws unless GridCraft has every function named, e.g. ['Grid.new', 'Icon.phosphor'].
function requireGridCraft(GridCraft, apis) {
  const missing = apis.filter(name => {
    const [group, fn] = name.split('.');
    return !GridCraft || !GridCraft[group] || typeof GridCraft[group][fn] !== 'function';
  });
  if (missing.length) throw new TypeError(`GridCraft API missing: ${missing.join(', ')}`);
}

// [a, b, c, d, e] with size 2 -> [[a, b], [c, d], [e]]
function chunkRows(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

// True for a built GridCraft Action (what Action.new returns).
function isGridAction(value) {
  return !!value && typeof value === 'object' &&
    Array.isArray(value.classes) && typeof value.handler === 'function';
}

module.exports = { iconFor, kindOf, parseKeys, requireGridCraft, chunkRows, isGridAction };
