'use strict';

// Inert on require. Calling createFolderActions starts a read-only async zoxide query;
// calling createFoldersGrid awaits that query, then binds Hyper+backslash.
const { requireGridCraft } = require('../modules/grid-cards.js');

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const cache = { paths: null, timestamp: 0, executable: null, inFlight: null, inFlightExecutable: null, generation: 0 };

function validate({ GridCraft, gridConfig, hs }) {
  requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor']);
  const requiredPaths = ['comics', 'downloads', 'code', 'desktop'];
  if (!gridConfig || !gridConfig.folders || requiredPaths.some(
    key => typeof gridConfig.folders[key] !== 'string' || !gridConfig.folders[key]
  ) || !gridConfig.dependencies || typeof gridConfig.dependencies.zoxide !== 'string') {
    throw new Error('gridConfig must provide folder favorites and dependencies.zoxide');
  }
  if (!hs || !hs.fs || typeof hs.fs.attributes !== 'function' || !hs.task || typeof hs.task.runAsync !== 'function') {
    throw new Error('Documented Hammerspoon 2 filesystem and task APIs are required');
  }
}

function cacheTTL(gridConfig) {
  const configured = gridConfig.folderRefreshSeconds;
  return Number.isFinite(configured) && configured > 0 ? configured : 300;
}

function shortPath(path, home) {
  return home && (path === home || path.startsWith(`${home}/`))
    ? `~${path.slice(home.length)}`
    : path;
}

function queryZoxide({ gridConfig, hs }) {
  const executable = gridConfig.dependencies.zoxide;
  const now = Date.now();
  if (cache.paths && cache.executable === executable &&
      now - cache.timestamp < cacheTTL(gridConfig) * 1000) {
    return Promise.resolve(cache.paths);
  }
  if (cache.inFlight && cache.inFlightExecutable === executable) return cache.inFlight;

  const requestGeneration = ++cache.generation;
  cache.inFlightExecutable = executable;
  let pending;
  pending = hs.task.runAsync(executable, ['query', '--list'], {}).then(result => {
    if (!result || result.exitCode !== 0) {
      throw new Error(`zoxide query exited ${result ? result.exitCode : 'without a result'}`);
    }
    const home = typeof hs.fs.homeDirectory === 'function' ? hs.fs.homeDirectory() : '';
    // v1 ran `zoxide query --list | head -10` before filtering stale paths.
    const paths = String(result.stdout || '').split(/\r?\n/).map(path => path.trimEnd())
      .filter(Boolean).slice(0, 10)
      .filter(path => {
        const attrs = hs.fs.attributes(path);
        return !!attrs && attrs.type === 'directory';
      })
      .map(path => {
        const name = path.split('/').filter(Boolean).pop() || path;
        return { path, name, shortPath: shortPath(path, home) };
      });
    if (cache.generation === requestGeneration) {
      cache.paths = paths;
      cache.timestamp = Date.now();
      cache.executable = executable;
    }
    return paths;
  }).catch(error => {
    console.warn(`[Folders] zoxide query failed; showing favorites only: ${String(error)}`);
    if (cache.generation === requestGeneration) {
      cache.paths = [];
      cache.timestamp = Date.now();
      cache.executable = executable;
    }
    return [];
  }).finally(() => {
    if (cache.generation === requestGeneration && cache.inFlight === pending) {
      cache.inFlight = null;
      cache.inFlightExecutable = null;
    }
  });
  cache.inFlight = pending;
  return pending;
}

function dynamicFolderAction({ GridCraft, gridConfig, hs, folder, key }) {
  const description = `${folder.name} (${folder.shortPath})`;
  const openFolder = () => hs.task.runAsync('/usr/bin/open', [folder.path], {}).then(result => {
    if (!result || result.exitCode !== 0) {
      console.warn(`[Folders] Could not open ${folder.path}: ${result ? result.stderr : 'no task result'}`);
    }
  }).catch(error => console.warn(`[Folders] Could not open ${folder.path}: ${String(error)}`));

  return GridCraft.Action.new({
    key,
    description,
    icon: GridCraft.Icon.phosphor('folder-bold', 'bold'),
    handler: () => hs.task.runAsync(gridConfig.dependencies.zoxide, ['add', folder.path], {}).then(result => {
      if (result && result.exitCode !== 0) console.warn(`[Folders] zoxide add failed for ${folder.path}: ${result.stderr}`);
      return openFolder();
    }).catch(error => {
      // Match v1's best-effort add: an add failure must not prevent opening the folder.
      console.warn(`[Folders] zoxide add failed for ${folder.path}: ${String(error)}`);
      return openFolder();
    }),
  });
}

function buildActions({ GridCraft, gridConfig, hs, folders }) {
  const dynamic = folders.slice(0, KEYS.length).map((folder, index) =>
    dynamicFolderAction({ GridCraft, gridConfig, hs, folder, key: KEYS[index] }));
  while (dynamic.length < KEYS.length) {
    dynamic.push(GridCraft.Action.new({ key: KEYS[dynamic.length], empty: true }));
  }
  const favorites = [
    GridCraft.Action.new({ key: 'c', description: 'Comics (~/tmp/pod)', file: gridConfig.folders.comics, icon: GridCraft.Icon.phosphor('books', 'bold') }),
    GridCraft.Action.new({ key: 'd', description: 'Downloads', file: gridConfig.folders.downloads, icon: GridCraft.Icon.phosphor('download', 'bold') }),
    GridCraft.Action.new({ key: 'o', description: 'Code (~/work/code)', file: gridConfig.folders.code, icon: GridCraft.Icon.phosphor('code', 'bold') }),
    GridCraft.Action.new({ key: 'p', description: 'Desktop', file: gridConfig.folders.desktop, icon: GridCraft.Icon.phosphor('desktop', 'bold') }),
  ];
  return [dynamic.slice(0, 5), dynamic.slice(5, 10), favorites];
}

function createFolderActions({ GridCraft, gridConfig, hs = globalThis.hs }) {
  validate({ GridCraft, gridConfig, hs });
  return queryZoxide({ gridConfig, hs }).then(folders => buildActions({ GridCraft, gridConfig, hs, folders }));
}

function createFoldersGrid({ GridCraft, gridConfig, hs = globalThis.hs }) {
  if (!GridCraft || !GridCraft.Grid || typeof GridCraft.Grid.new !== 'function' ||
      !gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper ||
      typeof gridConfig.createGridConfig !== 'function') {
    throw new Error('GridCraft.Grid.new and gridConfig hotkeys.hyper/createGridConfig are required');
  }
  gridConfig.keybindings.registerGrid('hyper', '\\', 'Folders', 'Quick folder navigation via zoxide');
  return createFolderActions({ GridCraft, gridConfig, hs }).then(rows => GridCraft.Grid.new(
    gridConfig.hotkeys.hyper,
    '\\',
    rows,
    'Folders',
    gridConfig.createGridConfig(GridCraft),
  ));
}

function clearCache() {
  ++cache.generation;
  cache.paths = null;
  cache.timestamp = 0;
  cache.executable = null;
  cache.inFlight = null;
  cache.inFlightExecutable = null;
}

module.exports = { createFolderActions, createFoldersGrid, clearCache };
