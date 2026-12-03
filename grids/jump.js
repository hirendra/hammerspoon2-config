'use strict';

// Jump To grid (Hyper+J). Its entries come from config/user.js (`jumpTo`), five
// per row in list order; picking one calls modules/jumpto.js.
const { requireGridCraft, isGridAction, chunkRows } = require('../modules/grid-cards.js');

const JUMP_ROWS = chunkRows(require('../config/index.js').jumpTo
  .map(entry => entry.empty ? { key: entry.key, empty: true }
    : { key: entry.key, description: entry.name, target: entry.target, icon: entry.icon || 'globe' }), 5);

function createJumpActions({ GridCraft, integrations = {} } = {}) {
  requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor']);
  if (!integrations || typeof integrations !== 'object' || Array.isArray(integrations)) {
    throw new TypeError('integrations must be an object when provided');
  }
  const jumpTo = require('../modules/jumpto.js').jumpTo;
  const tracker = require('../modules/usage-tracker.js');
  return JUMP_ROWS.map(row => row.map(item => {
    if (item.empty) return GridCraft.Action.new({ key: item.key, empty: true });
    return GridCraft.Action.new({
      key: item.key,
      description: item.description,
      icon: GridCraft.Icon.phosphor(item.icon, 'bold'),
      handler: () => {
        tracker.record('jumpto', item.key, item.description);
        return jumpTo(item.target, integrations);
      },
    });
  }));
}

function createJumpGrid({ GridCraft, gridConfig, jumpActions, integrations } = {}) {
  requireGridCraft(GridCraft, ['Grid.new']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('createJumpGrid requires gridConfig.hotkeys.hyper and gridConfig.createGridConfig');
  }
  const builtInActions = jumpActions === undefined
    ? createJumpActions({ GridCraft, integrations })
    : jumpActions;
  if (!Array.isArray(builtInActions) ||
      !builtInActions.every(row => Array.isArray(row) && row.every(isGridAction))) {
    throw new TypeError('jumpActions must be rows of GridCraft Action objects');
  }
  const rows = jumpActions === undefined
    ? builtInActions
    : require('../modules/usage-tracker.js').instrumentRows('jumpto', builtInActions);
  gridConfig.keybindings.registerGrid('hyper', 'j', 'Jump To Sites', 'Quick navigation to bookmarked sites');
  return GridCraft.Grid.new(
    gridConfig.hotkeys.hyper,
    'j',
    rows,
    'Jump To Sites',
    gridConfig.createGridConfig(GridCraft)
  );
}

module.exports = { createJumpActions, createJumpGrid };
