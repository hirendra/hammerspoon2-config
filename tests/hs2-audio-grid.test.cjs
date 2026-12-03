'use strict';

// Audio grid (Hyper+Q): volume steps, mute, device cycling and the picker, against a
// fake hs.audiodevice; plus GridCraft's live labels, which the grid relies on to
// show the level while a key is held.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAudioControls, createAudioActions, createAudioGrid, STEP } = require('../grids/audio.js');

function device(name, { uid = name, transportType = 'usb', volume = 0.5, inputVolume = null, out = true } = {}) {
  return {
    name, uid, transportType, volume: out ? volume : null, inputVolume, muted: false, inputMuted: false,
    setDefaultOutputDevice() { world.output = this; return true; },
    setDefaultInputDevice() { world.input = this; return true; },
  };
}
const world = { output: null, input: null };

function fakeHs({ outputs, inputs }) {
  world.output = outputs[0] || null;
  world.input = inputs[0] || null;
  const chooser = { shown: false };
  return {
    chooser,
    hs: {
      audiodevice: {
        defaultOutputDevice: () => world.output,
        defaultInputDevice: () => world.input,
        allOutputDevices: () => outputs,
        allInputDevices: () => inputs,
      },
      chooser: { create: () => Object.assign(chooser, { setChoices(c) { this.choices = c; }, show() { this.shown = true; } }) },
      notify: { show: () => {} },
    },
  };
}

const GridCraft = {
  Action: { new: spec => spec },
  Icon: { phosphor: (name, weight) => ({ name, weight }) },
};

test('volume steps by 1/16 on the media-key grid, clamps at 0 and 1, and volume up unmutes', () => {
  const speaker = device('Speakers', { volume: 0.53 });
  const { hs } = fakeHs({ outputs: [speaker], inputs: [] });
  const controls = createAudioControls({ hs, notify: () => {} });
  controls.adjust('output', 1);
  assert.equal(speaker.volume, 9 * STEP, '0.53 snaps up to the next step, 9/16');
  speaker.volume = 1;
  controls.adjust('output', 1);
  assert.equal(speaker.volume, 1);
  speaker.volume = 0.02;
  controls.adjust('output', -1);
  assert.equal(speaker.volume, 0);
  speaker.muted = true;
  controls.adjust('output', 1);
  assert.equal(speaker.muted, false);
});

test('the mic side uses inputVolume and inputMuted; a fixed-volume device is left alone', () => {
  const mic = device('Yeti', { out: false, inputVolume: 0.25 });
  const hdmi = device('Monitor', { transportType: 'hdmi', volume: null });
  const { hs } = fakeHs({ outputs: [hdmi], inputs: [mic] });
  const controls = createAudioControls({ hs, notify: () => {} });
  controls.adjust('input', -1);
  assert.equal(mic.inputVolume, 3 * STEP);
  controls.toggleMute('input');
  assert.equal(mic.inputMuted, true);
  assert.equal(controls.adjust('output', 1), false);
  assert.equal(controls.level('output'), null);
});

test('Next cycles through real devices only, wrapping round', () => {
  const a = device('MacBook Pro Speakers', { transportType: 'built-in' });
  const teams = device('Microsoft Teams Audio', { transportType: 'virtual' });
  const b = device('Yeti', { transportType: 'usb' });
  const { hs } = fakeHs({ outputs: [a, teams, b], inputs: [] });
  const controls = createAudioControls({ hs, notify: () => {} });
  controls.next('output');
  assert.equal(world.output, b, 'the virtual Teams device is skipped');
  controls.next('output');
  assert.equal(world.output, a);
});

test('the grid rows: volume keys repeat, mute and next stay open, Choose closes and reopens after a pick', () => {
  const speaker = device('Speakers', { volume: 0.5 });
  const other = device('Yeti');
  const mic = device('Mic', { out: false, inputVolume: 0.5 });
  const { hs, chooser } = fakeHs({ outputs: [speaker, other], inputs: [mic] });
  let reopened = 0;
  const rows = createAudioActions({ GridCraft, hs, reopen: () => { reopened += 1; } });
  assert.deepEqual(rows.map(r => r.map(a => a.key)), [['s', 'd', 'u', 'f', 'g'], ['m', 'x', 'c', 'v', 'b']]);
  const byKey = Object.fromEntries(rows.flat().map(a => [a.key, a]));
  for (const key of ['d', 'u', 'x', 'c']) assert.equal(byKey[key].repeatable, true, `${key} repeats`);
  for (const key of ['s', 'f', 'm', 'v']) assert.equal(byKey[key].persistent, true, `${key} keeps the grid open`);
  assert.ok(!byKey.g.persistent && !byKey.g.repeatable, 'Choose closes the grid so typing reaches the picker');

  assert.equal(byKey.u.description(), 'Volume up · 50%');
  byKey.u.handler();
  assert.equal(byKey.u.description(), 'Volume up · 56%');
  byKey.s.handler();
  assert.equal(byKey.s.description(), 'Unmute speaker');
  assert.equal(byKey.d.description(), 'Volume down · 56% (muted)');
  assert.equal(byKey.f.description(), 'Next speaker · Speakers');

  byKey.g.handler();
  assert.equal(chooser.shown, true);
  assert.deepEqual(chooser.choices.map(c => c.subText), ['usb · current', 'usb']);
  chooser.onSelect(null);
  assert.equal(reopened, 0, 'dismissing the picker does not reopen the grid');
  chooser.onSelect(chooser.choices[1]);
  assert.equal(world.output, other);
  assert.equal(reopened, 1);
});

test('createAudioGrid binds Hyper+Q and registers it for the cheatsheet; init.js wires it', () => {
  const calls = [];
  const registrations = [];
  const grid = createAudioGrid({
    GridCraft: { ...GridCraft, Grid: { new: (...args) => { calls.push(args); return { args }; } } },
    gridConfig: {
      hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
      keybindings: { registerGrid: (...args) => registrations.push(args) },
      createGridConfig: () => ({}),
    },
    hs: fakeHs({ outputs: [], inputs: [] }).hs,
  });
  assert.equal(grid.args, calls[0]);
  assert.deepEqual([calls[0][1], calls[0][3]], ['q', 'Audio']);
  assert.deepEqual(registrations, [['hyper', 'q', 'Audio', 'Volume, mute, speaker and mic']]);
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /globalThis\.audioGrid = startGrid\("Audio grid", "Hyper\+Q", HYPER, "q", \(\) =>\s*globalThis\.gridFactories\.audio\(/);
});

test('GridCraft re-reads a function description after a persistent action, and leaves static grids alone', () => {
  const GC = require('../Spoons/GridCraft.spoon2/init.js');
  const bound = {};
  const replaced = [];
  const prior = globalThis.hs;
  globalThis.hs = {
    canvas: { create: () => ({ appendElements() {}, show() {}, hide() {}, destroy() {}, setElementAttribute() {}, replaceElements(e) { replaced.push(e); } }) },
    screen: { main: () => ({ frame: { x: 0, y: 0, w: 1200, h: 800 } }) },
    hotkey: { createModal: () => { const m = { isActive: false, bind(mods, key, fn) { bound[key] = fn; }, enter() { m.isActive = true; m.onEnter(); }, exit() { m.isActive = false; }, destroy() {} }; return m; } },
    timer: { doAfter: (s, fn) => { fn(); return { stop() {} }; } },
  };
  try {
    let n = 0;
    const config = GC.Configuration.new();
    config.animationMs = 0;
    const grid = GC.Grid.new([], null, [[GC.Action.new({ key: 'd', description: () => `level ${n}`, handler: () => { n += 1; }, repeatable: true })]], 'T', config);
    grid.start();
    assert.equal(grid.renderData().rows[0][0].description, 'level 0');
    bound.d();
    assert.equal(replaced.length, 1, 'the open canvas is redrawn');
    assert.ok(replaced[0].some(e => e.text && e.text.includes('level 1')));
    const still = GC.Grid.new([], null, [[GC.Action.new({ key: 'a', description: 'Static', handler() {}, persistent: true })]], 'S', config);
    still.start();
    bound.a();
    assert.equal(replaced.length, 1, 'a grid with only static labels is not redrawn');
  } finally {
    globalThis.hs = prior;
  }
});
