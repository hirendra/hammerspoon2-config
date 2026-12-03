'use strict';

// Squeezebox at work runs squeezebox.py directly, with no Keyboard Maestro macro.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMusicProviders } = require('../modules/music-providers.js');

const SCRIPT = '/mock/scripts/squeezebox.py';

function fake(answers = {}) {
  const log = { runs: [], notes: [], copied: [], shown: [], urls: [] };
  const hs = {
    task: {
      runAsync: (exe, args) => {
        log.runs.push([exe, ...args]);
        const answer = answers[args[0]] || { exitCode: 0, stdout: '', stderr: '' };
        return Promise.resolve(answer);
      },
    },
    urlevent: { openURL: url => { log.urls.push(url); return true; } },
    pasteboard: { writeString: text => log.copied.push(text) },
    notify: { show: (title, body) => log.shown.push(`${title}: ${body}`) },
    http: { get: () => Promise.resolve({ status: 200, body: '{"results":[]}' }) },
  };
  const providers = createMusicProviders({ hs, squeezeboxScript: SCRIPT, notify: m => log.notes.push(m) });
  return { providers, log };
}

test('work controls run squeezebox.py with the matching flag', async () => {
  const { providers, log } = fake();
  assert.equal(await providers.work.PlayOrPause(), true);
  assert.equal(await providers.work.SkipForward(), true);
  assert.equal(await providers.work.ThumbsUp(), true);
  assert.equal(await providers.work.ThumbsDown(), true);
  assert.deepEqual(log.runs, [
    [SCRIPT, '--playorpause'], [SCRIPT, '--skip_forward'], [SCRIPT, '--thumbs_up'], [SCRIPT, '--thumbs_down'],
  ]);
  assert.deepEqual(log.urls, [], 'no kmtrigger URL');
  assert.deepEqual(log.notes, ['Thumbs up on the Squeezebox', 'Thumbs down on the Squeezebox']);
});

test('a failing script is reported with its last error line', async () => {
  const { providers, log } = fake({ '--skip_forward': { exitCode: 1, stdout: '', stderr: 'Traceback\nConnectionRefusedError: refused\n' } });
  assert.equal(await providers.work.SkipForward(), false);
  assert.deepEqual(log.notes, ['Squeezebox skip forward failed: ConnectionRefusedError: refused']);
});

test('Squeezebox Now Playing reads --track and --album, and shows and copies the track', async () => {
  const { providers, log } = fake({
    '--track': { exitCode: 0, stdout: 'Song: Live:The Band\n', stderr: '' },
    '--album': { exitCode: 0, stdout: 'Greatest\n', stderr: '' },
  });
  assert.equal(await providers.work.NowPlaying(), true);
  assert.deepEqual(log.copied, ['Song: Live — The Band (Greatest)'], 'splits at the last colon');
  assert.deepEqual(log.shown, ['Now Playing: Song: Live — The Band\nGreatest']);
});

test('Squeezebox Now Playing says when nothing is playing', async () => {
  const { providers, log } = fake({ '--track': { exitCode: 0, stdout: 'None:None\n', stderr: '' } });
  assert.equal(await providers.work.NowPlaying(), false);
  assert.deepEqual(log.notes, ['Nothing is playing on the Squeezebox']);
});

test('without paths.squeezebox the work controls say how to fix it', async () => {
  const log = [];
  const providers = createMusicProviders({ hs: { task: { runAsync: () => { throw new Error('must not run'); } } }, notify: m => log.push(m) });
  assert.equal(await providers.work.PlayOrPause(), false);
  assert.deepEqual(log, ['Squeezebox play/pause: set paths.squeezebox in config/user.js']);
});
