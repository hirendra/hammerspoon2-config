'use strict';

// Apple Music as the away-from-home-and-office player, beside Pandora.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMusicProviders, parseNowPlaying, pickAlbumURL, MUSIC_BUNDLE_ID } = require('../modules/music-providers.js');

function fakeHs({ running = [], state = 'paused', nowPlaying = '', http = null } = {}) {
  const log = { scripts: [], keys: [], notes: [], copied: [], urls: [] };
  const hs = {
    application: { matchingBundleID: id => (running.includes(id) ? { id } : null) },
    eventtap: { keyStroke: (mods, key) => log.keys.push([mods, key]) },
    osascript: {
      applescript: script => {
        log.scripts.push(script);
        if (/player state as text/.test(script)) return Promise.resolve({ success: true, result: state });
        if (/current track\n  return/.test(script) || /player state is stopped/.test(script)) {
          return Promise.resolve({ success: true, result: nowPlaying });
        }
        return Promise.resolve({ success: true, result: null });
      },
    },
    pasteboard: { writeString: text => log.copied.push(text) },
    notify: { show: (title, body) => log.notes.push(`${title}: ${body}`) },
    http: { get: url => { log.urls.push(url); return Promise.resolve(http || { status: 500, body: '' }); } },
  };
  const notify = message => log.notes.push(message);
  return { hs, log, providers: createMusicProviders({ hs, notify }) };
}

test('away, Apple Music plays when it is running and Pandora is not', async () => {
  const { providers, log } = fakeHs({ running: [MUSIC_BUNDLE_ID] });
  await providers.other.PlayOrPause();
  await providers.other.SkipForward();
  await providers.other.SkipBackward();
  assert.deepEqual(log.scripts, [
    `tell application id "${MUSIC_BUNDLE_ID}" to playpause`,
    `tell application id "${MUSIC_BUNDLE_ID}" to next track`,
    `tell application id "${MUSIC_BUNDLE_ID}" to previous track`,
  ]);
  assert.deepEqual(log.keys, []);
});

test('away, Pandora plays when Apple Music is not running, and Music is never launched', async () => {
  const { providers, log } = fakeHs({ running: ['com.pandora.desktop'] });
  await providers.other.PlayOrPause();
  assert.deepEqual(log.keys, [[[], 'space']]);
  assert.deepEqual(log.scripts, [], 'no AppleScript, which would launch Music');
});

test('with both running, the one Apple Music says is playing wins, otherwise Pandora', async () => {
  const both = ['com.pandora.desktop', MUSIC_BUNDLE_ID];
  const playing = fakeHs({ running: both, state: 'playing' });
  await playing.providers.other.SkipForward();
  assert.match(playing.log.scripts.at(-1), /next track/);
  assert.deepEqual(playing.log.keys, []);

  const paused = fakeHs({ running: both, state: 'paused' });
  await paused.providers.other.SkipForward();
  assert.deepEqual(paused.log.keys, [[['cmd'], 'right']]);
});

test('thumbs up favourites the track (loved on older macOS) and thumbs down dislikes it', async () => {
  const { providers, log } = fakeHs({ running: [MUSIC_BUNDLE_ID] });
  await providers.other.ThumbsUp();
  await providers.other.ThumbsDown();
  assert.match(log.scripts[0], /set favorited of current track to true/);
  assert.match(log.scripts[0], /set loved of current track to true/);
  assert.match(log.scripts[1], /set disliked of current track to true/);
  assert.deepEqual(log.notes, ['Favourited in Apple Music', 'Disliked in Apple Music']);
});

test('Now Playing shows the track and copies it with its album link', async () => {
  const body = JSON.stringify({ results: [
    { collectionName: 'Other', artistName: 'Someone', collectionViewUrl: 'https://music.apple.com/us/album/other/1' },
    { collectionName: 'Kind of Blue', artistName: 'Miles Davis', collectionViewUrl: 'https://music.apple.com/us/album/kind-of-blue/2' },
  ] });
  const { providers, log } = fakeHs({
    running: [MUSIC_BUNDLE_ID], nowPlaying: 'So What\tMiles Davis\tKind of Blue\n', http: { status: 200, body },
  });
  assert.equal(await providers.other.NowPlaying(), true);
  assert.match(log.urls[0], /^https:\/\/itunes\.apple\.com\/search\?term=Miles%20Davis%20Kind%20of%20Blue&entity=album/);
  assert.deepEqual(log.copied, ['So What — Miles Davis (Kind of Blue)\nhttps://music.apple.com/us/album/kind-of-blue/2']);
  assert.deepEqual(log.notes, ['Now Playing: So What — Miles Davis\nKind of Blue']);
});

test('Now Playing tries a song search when the album search finds no match', async () => {
  const songs = JSON.stringify({ results: [{ collectionName: 'Album', artistName: 'Band', collectionViewUrl: 'https://music.apple.com/x' }] });
  const { providers, log, hs } = fakeHs({ running: [MUSIC_BUNDLE_ID], nowPlaying: 'Song\tBand\tAlbum' });
  hs.http.get = url => { log.urls.push(url); return Promise.resolve(/entity=song/.test(url) ? { status: 200, body: songs } : { status: 200, body: '{"results":[]}' }); };
  await providers.other.NowPlaying();
  assert.equal(log.urls.length, 2);
  assert.match(log.urls[1], /term=Band%20Song&entity=song/);
  assert.deepEqual(log.copied, ['Song — Band (Album)\nhttps://music.apple.com/x']);
});

test('Now Playing still copies the names when the lookup fails, and says when nothing plays', async () => {
  const failed = fakeHs({ running: [MUSIC_BUNDLE_ID], nowPlaying: 'Song\tBand\tAlbum' });
  await failed.providers.other.NowPlaying();
  assert.deepEqual(failed.log.copied, ['Song — Band (Album)']);

  const idle = fakeHs({ running: [MUSIC_BUNDLE_ID], nowPlaying: '' });
  assert.equal(await idle.providers.other.NowPlaying(), false);
  assert.deepEqual(idle.log.notes, ['Nothing is playing in Apple Music']);
  assert.deepEqual(idle.log.copied, []);
});

test('Pandora and the home and work players say Now Playing needs Apple Music', async () => {
  const { providers, log } = fakeHs({ running: ['com.pandora.desktop'] });
  assert.equal(await providers.other.NowPlaying(), false);
  assert.equal(providers.home.NowPlaying(), false);
  assert.equal(log.notes.length, 2);
  assert.ok(log.notes.every(note => /Apple Music/.test(note)));
});

test('parseNowPlaying and pickAlbumURL', () => {
  assert.equal(parseNowPlaying(''), null);
  assert.deepEqual(parseNowPlaying('A\tB\tC\r\n'), { name: 'A', artist: 'B', album: 'C' });
  assert.equal(pickAlbumURL([], { album: 'X', artist: 'Y' }), null);
  assert.equal(pickAlbumURL([{ collectionName: 'Z', collectionViewUrl: 'u1' }], { album: 'X', artist: 'Y' }), null, 'no match, no link');
  assert.equal(pickAlbumURL([{ collectionName: 'Mozart: The Complete Piano Sonatas', artistName: 'Carmen Piazzini', collectionViewUrl: 'wrong' }],
    { album: 'Mozart: Sonatas in C Major, K. 330', artist: 'Noriko Ogawa' }), null, 'a different album is not linked');
  assert.equal(pickAlbumURL([{ collectionName: 'Kind of Blue (Legacy Edition)', artistName: 'Miles Davis', collectionViewUrl: 'u3' }],
    { album: 'Kind of Blue', artist: 'Miles Davis' }), 'u3', 'edition suffixes are ignored');
  assert.equal(pickAlbumURL([{ collectionName: 'Z', collectionViewUrl: 'u1' }, { collectionName: 'x', artistName: 'y', collectionViewUrl: 'u2' }], { album: 'X', artist: 'Y' }), 'u2');
});
