'use strict';

// Inert factory module: requiring this file creates no actions, grids, or hotkeys.
const { requireGridCraft } = require('../modules/grid-cards.js');

// Phosphor has no rewind icon bundled, so Previous Track uses the SF Symbol drawn white.
function backIcon(GridCraft) {
  try {
    const { whiteGlyph } = require('../modules/battery-icons.js');
    const image = globalThis.hs && globalThis.HSImage && typeof GridCraft.Icon.fromImage === 'function'
      ? whiteGlyph(globalThis.hs, globalThis.HSImage, ['backward.circle', 'backward.end.circle'], 128) : null;
    if (image) return GridCraft.Icon.fromImage(image);
  } catch (error) { /* the Phosphor fallback below */ }
  return GridCraft.Icon.phosphor('arrow-counter-clockwise', 'regular');
}

function createMusicActions({ GridCraft, musicApp }) {
  requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor']);
  if (!musicApp || ['PlayOrPause', 'SkipForward', 'ThumbsUp', 'ThumbsDown'].some(
    method => typeof musicApp[method] !== 'function'
  )) {
    throw new Error('musicApp must provide PlayOrPause, SkipForward, ThumbsUp, and ThumbsDown methods');
  }

  const tracker = require('../modules/usage-tracker.js');
  const card = (key, method, description, icon) => (typeof musicApp[method] === 'function'
    ? GridCraft.Action.new({
      key, description, icon,
      handler: () => { tracker.record('music', key, description); return musicApp[method](); },
    })
    : null);
  // Previous Track and Now Playing appear when the player offers them.
  const rows = [
    [
      card('p', 'PlayOrPause', 'Music PlayOrPause', GridCraft.Icon.phosphor('play-pause-bold', 'bold')),
      card('b', 'SkipBackward', 'Previous Track', backIcon(GridCraft)),
      card('f', 'SkipForward', 'Next Track', GridCraft.Icon.phosphor('fast-forward-circle', 'regular')),
    ],
    [
      card('u', 'ThumbsUp', 'Thumbs Up', GridCraft.Icon.phosphor('thumbs-up-duotone', 'duotone')),
      card('d', 'ThumbsDown', 'Thumbs Down', GridCraft.Icon.phosphor('thumbs-down-duotone', 'duotone')),
      card('i', 'NowPlaying', 'Now Playing', GridCraft.Icon.phosphor('music-note-fill', 'fill')),
    ],
  ];
  return rows.map(row => row.filter(Boolean));
}

function createMusicGrid({ GridCraft, gridConfig, musicApp }) {
  requireGridCraft(GridCraft, ['Grid.new']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new Error('gridConfig.hotkeys.hyper and createGridConfig are required');
  }
  gridConfig.keybindings.registerGrid('hyper', '9', 'Music Controls', 'Play, pause, skip, thumbs up/down, now playing');
  return GridCraft.Grid.new(
    gridConfig.hotkeys.hyper,
    '9',
    createMusicActions({ GridCraft, musicApp }),
    'Music Controls',
    gridConfig.createGridConfig(GridCraft),
  );
}

module.exports = { createMusicActions, createMusicGrid };
