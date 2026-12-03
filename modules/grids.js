'use strict';

// Inert factory registry for migrated and staged Hammerspoon 2 grids.
// Requiring this module installs no hotkeys, creates no grids, and invokes no integrations.
// Call a named factory only during an explicitly approved activation step; some
// factories return Promises, some return inert controllers, and some create a Grid.
// A Grid.new with a root key binds immediately; the Thaw controller binds only on start().
const create = (modulePath, exportName) => (...args) => require(modulePath)[exportName](...args);

module.exports = Object.freeze({
  extraApps: create('../grids/apps-launchers.js', 'createExtraApps'),
  thawItems: create('../grids/thaw.js', 'createThawGridController'),
  music: create('../grids/music.js', 'createMusicGrid'),
  actions: create('../grids/actions.js', 'createActionsGrid'),
  jump: create('../grids/jump.js', 'createJumpGrid'),
  folders: create('../grids/folders.js', 'createFoldersGrid'),
  notes: create('../grids/notes.js', 'createNotesGrid'),
  markdown: create('../grids/markdown.js', 'createMarkdownUtility'),
  toggle: create('../grids/toggle.js', 'createToggleGrid'),
  helpCheatsheet: create('../grids/apps-launchers.js', 'createHelpCheatsheet'),
  layouts: create('../grids/layouts.js', 'createLayoutsGrid'),
  resize: create('../grids/resize.js', 'createResizeGrid'),
  audio: create('../grids/audio.js', 'createAudioGrid'),
});
