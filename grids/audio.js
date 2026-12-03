'use strict';

// Audio grid (Hyper+Q): speaker and mic volume, mute, and default device.
//
//   s  Mute speaker     d  Volume down    u  Volume up    f  Next speaker    g  Choose speaker…
//   m  Mute mic         x  Mic down       c  Mic up       v  Next mic        b  Choose mic…
//
// Like Hyper+R, the grid stays open: hold s/d (or x/c) to keep stepping the volume,
// and the cards show the live level and device. "Next" cycles through real devices
// (virtual ones such as Microsoft Teams Audio are skipped); "Choose…" closes the
// grid, opens a type-to-filter list of every device, and reopens the grid after a
// pick. Hyper+0 (System Toggles) keeps its own speaker/mic mute.
//
// Inert on import. createAudioGrid() binds Hyper+Q; createAudioActions() binds nothing.
const { requireGridCraft } = require('../modules/grid-cards.js');

// One step is 1/16, the same as the volume keys on a Mac keyboard.
const STEP = 1 / 16;

const SIDES = {
  output: {
    noun: 'speaker', current: 'defaultOutputDevice', all: 'allOutputDevices', makeDefault: 'setDefaultOutputDevice',
    volume: 'volume', muted: 'muted',
  },
  input: {
    noun: 'mic', current: 'defaultInputDevice', all: 'allInputDevices', makeDefault: 'setDefaultInputDevice',
    volume: 'inputVolume', muted: 'inputMuted',
  },
};

const percent = value => `${Math.round(value * 100)}%`;
const clamp = value => Math.min(1, Math.max(0, value));
// Snap to the step grid so repeated presses land on the same levels as the media keys.
const stepped = (value, direction) => clamp(Math.round(value / STEP + direction) * STEP);

/**
 * The audio operations behind the grid, independent of GridCraft so they can be
 * tested directly. Every call reads the current default device afresh, because the
 * default changes underneath us (AirPods connect, a dock is plugged in).
 */
function createAudioControls({ hs = globalThis.hs, notify } = {}) {
  if (!hs || !hs.audiodevice || ['defaultOutputDevice', 'defaultInputDevice', 'allOutputDevices', 'allInputDevices']
    .some(name => typeof hs.audiodevice[name] !== 'function')) {
    throw new Error('hs.audiodevice default/all device APIs are required');
  }
  const tell = notify || ((message) => {
    if (hs.notify && typeof hs.notify.show === 'function') hs.notify.show('Audio', String(message));
    else console.warn(`[Audio] ${String(message)}`);
  });
  const device = side => hs.audiodevice[SIDES[side].current]() || null;

  function level(side) {
    const d = device(side);
    if (!d) return null;
    const value = d[SIDES[side].volume];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  function adjust(side, direction) {
    const d = device(side);
    if (!d) { tell(`No default ${SIDES[side].noun}`); return false; }
    const value = d[SIDES[side].volume];
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;   // fixed-volume device (HDMI)
    d[SIDES[side].volume] = stepped(value, direction);
    // Turning the volume up unmutes, as the volume keys do.
    if (direction > 0 && d[SIDES[side].muted]) d[SIDES[side].muted] = false;
    return true;
  }

  function toggleMute(side) {
    const d = device(side);
    if (!d) { tell(`No default ${SIDES[side].noun}`); return false; }
    d[SIDES[side].muted] = !d[SIDES[side].muted];
    return true;
  }

  // Real devices only: virtual ones (Teams, NoMachine, aggregate devices) are noise
  // in a cycle. The chooser still lists everything.
  const real = side => hs.audiodevice[SIDES[side].all]().filter(d => d && !['virtual', 'aggregate'].includes(d.transportType));

  function makeDefault(side, target) {
    if (!target || typeof target[SIDES[side].makeDefault] !== 'function' || !target[SIDES[side].makeDefault]()) {
      tell(`Could not switch the ${SIDES[side].noun} to ${target && target.name}`);
      return false;
    }
    return true;
  }

  function next(side) {
    const devices = real(side);
    if (!devices.length) { tell(`No ${SIDES[side].noun}s found`); return false; }
    const current = device(side);
    const index = current ? devices.findIndex(d => d.uid === current.uid) : -1;
    return makeDefault(side, devices[(index + 1) % devices.length]);
  }

  function describe(side) {
    const d = device(side);
    return d ? d.name : 'none';
  }

  return {
    level, adjust, toggleMute, next, makeDefault, describe,
    muted: side => { const d = device(side); return !!(d && d[SIDES[side].muted]); },
    devices: side => hs.audiodevice[SIDES[side].all](),
    current: device,
    notify: tell,
  };
}

function createAudioActions({ GridCraft, hs = globalThis.hs, controls = createAudioControls({ hs }), reopen = () => {} } = {}) {
  requireGridCraft(GridCraft, ['Action.new', 'Icon.phosphor']);
  const tracker = require('../modules/usage-tracker.js');
  const action = (key, description, icon, handler, mode = {}) => GridCraft.Action.new({
    // Only icons bundled in GridCraft.spoon2/assets/phosphor; a missing one draws as text.
    key, description, icon: GridCraft.Icon.phosphor(...icon),
    handler: () => { tracker.record('audio', key, typeof description === 'function' ? key : description); return handler(); },
    ...mode,
  });

  const levelLabel = (side, verb) => () => {
    const value = controls.level(side);
    const state = value === null ? 'fixed' : percent(value);
    return `${verb} · ${state}${controls.muted(side) ? ' (muted)' : ''}`;
  };

  function choose(side) {
    if (!hs.chooser || typeof hs.chooser.create !== 'function') {
      controls.notify('Device picker unavailable');
      return false;
    }
    const current = controls.current(side);
    const chooser = hs.chooser.create();
    chooser.placeholder = `Choose the default ${SIDES[side].noun}`;
    chooser.setChoices(controls.devices(side).map(d => ({
      text: d.name,
      subText: `${d.transportType || 'unknown'}${current && d.uid === current.uid ? ' · current' : ''}`,
      uid: d.uid,
    })));
    chooser.onSelect = choice => {
      if (!choice) return;
      const target = controls.devices(side).find(d => d.uid === choice.uid);
      if (controls.makeDefault(side, target)) reopen();
    };
    chooser.show();
    return true;
  }

  const row = side => {
    const noun = SIDES[side].noun;
    const Noun = noun[0].toUpperCase() + noun.slice(1);
    const keys = side === 'output' ? ['s', 'd', 'u', 'f', 'g'] : ['m', 'x', 'c', 'v', 'b'];
    const icons = [
      side === 'output' ? ['speaker-x', 'bold'] : ['microphone-slash', 'bold'],
      ['arrow-down', 'regular'], ['arrow-up', 'regular'],
      side === 'output' ? ['arrow-clockwise', 'regular'] : ['microphone', 'bold'],
      ['magnifying-glass', 'regular'],
    ];
    return [
      action(keys[0], () => (controls.muted(side) ? `Unmute ${noun}` : `Mute ${noun}`), icons[0],
        () => controls.toggleMute(side), { persistent: true }),
      action(keys[1], levelLabel(side, side === 'output' ? 'Volume down' : 'Mic down'), icons[1],
        () => controls.adjust(side, -1), { repeatable: true }),
      action(keys[2], levelLabel(side, side === 'output' ? 'Volume up' : 'Mic up'), icons[2],
        () => controls.adjust(side, 1), { repeatable: true }),
      action(keys[3], () => `Next ${noun} · ${controls.describe(side)}`, icons[3],
        () => controls.next(side), { persistent: true }),
      action(keys[4], `Choose ${Noun}…`, icons[4], () => choose(side)),
    ];
  };

  return [row('output'), row('input')];
}

function createAudioGrid({ GridCraft, gridConfig, hs = globalThis.hs } = {}) {
  requireGridCraft(GridCraft, ['Grid.new']);
  if (!gridConfig || !gridConfig.hotkeys || !gridConfig.hotkeys.hyper || typeof gridConfig.createGridConfig !== 'function') {
    throw new TypeError('gridConfig hotkeys.hyper and createGridConfig are required');
  }
  gridConfig.keybindings.registerGrid('hyper', 'q', 'Audio', 'Volume, mute, speaker and mic');
  let grid = null;
  const rows = createAudioActions({ GridCraft, hs, reopen: () => { if (grid) grid.start(); } });
  grid = GridCraft.Grid.new(gridConfig.hotkeys.hyper, 'q', rows, 'Audio', gridConfig.createGridConfig(GridCraft));
  return grid;
}

module.exports = { createAudioControls, createAudioActions, createAudioGrid, STEP };
