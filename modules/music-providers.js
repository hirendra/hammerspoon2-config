'use strict';

// The music players: Sonos at home (sonos.py, with Keyboard Maestro for its thumbs),
// Squeezebox at work (squeezebox.py), and Apple Music or Pandora elsewhere.
// Construction is inert: nothing plays, rates or runs until an action is called.
const SONOS_DEVICE = 'Sonos Move';
const SONOS_SCRIPT = '$HOME/scripts/sonos.py';
const PANDORA_BUNDLE_ID = 'com.pandora.desktop';
const MUSIC_BUNDLE_ID = 'com.apple.Music';
// Music's scripting: a tab between fields, so names with dashes or commas survive.
const NOW_PLAYING_SCRIPT = 'tell application id "com.apple.Music"\n' +
  '  if player state is stopped then return ""\n' +
  '  set t to current track\n' +
  '  return (name of t) & (character id 9) & (artist of t) & (character id 9) & (album of t)\n' +
  'end tell';
// macOS 14 renamed "loved" to "favorited"; try the new name, then the old one.
const FAVORITE_SCRIPT = 'tell application id "com.apple.Music"\n' +
  '  try\n    set favorited of current track to true\n  on error\n    set loved of current track to true\n  end try\n' +
  'end tell';

/** `{ name, artist, album }` from the Now Playing script's tab-separated answer, or null. */
function parseNowPlaying(text) {
  const [name, artist, album] = String(text || '').replace(/\r?\n+$/, '').split('\t');
  return name ? { name, artist: artist || '', album: album || '' } : null;
}

/** Lower case, without bracketed editions, punctuation or repeated spaces, for comparing names. */
const plain = text => String(text || '').toLowerCase().replace(/[([].*?[)\]]/g, ' ')
  .replace(/\s+-\s+(single|ep)$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The Apple Music page of `track`'s album from iTunes Search results (albums or songs), or
 * null. Only a result whose album name matches counts, ignoring case, punctuation and
 * "(Deluxe Edition)"-style suffixes; a wrong album is worse than no link.
 */
function pickAlbumURL(results, track) {
  const album = plain(track.album);
  const artist = plain(track.artist);
  if (!album) return null;
  const sameAlbum = item => {
    const name = plain(item.collectionName);
    return !!name && (name === album || name.startsWith(`${album} `) || album.startsWith(`${name} `));
  };
  const sameArtist = item => !artist || plain(item.artistName).includes(artist) || artist.includes(plain(item.artistName));
  const albums = (results || []).filter(item => item && item.collectionViewUrl && sameAlbum(item));
  const best = albums.find(sameArtist) || albums[0];
  return best ? best.collectionViewUrl : null;
}

function createMusicProviders({ hs = globalThis.hs, squeezeboxScript = null, notify = (message) => {
  if (hs?.notify && typeof hs.notify.show === 'function') hs.notify.show('Music', String(message));
  else console.warn(`[Music] ${String(message)}`);
} } = {}) {
  if (!hs) throw new Error('Hammerspoon 2 API is required');

  const openMacro = (url, label) => {
    if (!hs.urlevent || typeof hs.urlevent.openURL !== 'function') {
      throw new Error('hs.urlevent.openURL is unavailable');
    }
    console.log(`[Music] ${label}: dispatching kmtrigger URL`);
    const opened = hs.urlevent.openURL(url);
    console.log(`[Music] ${label}: kmtrigger result=${opened ? 'accepted' : 'rejected'}`);
    if (!opened) notify(`${label}: Keyboard Maestro did not accept the macro URL`);
    return !!opened;
  };
  const runSonos = (verb, label) => {
    if (!hs.task || typeof hs.task.shell !== 'function') {
      throw new Error('hs.task.shell is unavailable');
    }
    // These operands are fixed to the literal values in active v1 source.
    const command = `"${SONOS_SCRIPT}" -d "${SONOS_DEVICE}" -a "${verb}"`;
    return hs.task.shell(command, {}).then(result => {
      if (!result || result.exitCode !== 0) {
        const detail = String(result?.stderr || `exit ${result?.exitCode ?? 'unknown'}`);
        notify(`${label} failed: ${detail}`);
        return false;
      }
      return true;
    });
  };
  const pandoraKey = (mods, key, label) => {
    if (!hs.application || typeof hs.application.matchingBundleID !== 'function' ||
        !hs.eventtap || typeof hs.eventtap.keyStroke !== 'function') {
      throw new Error('Pandora application lookup or targeted keyStroke API is unavailable');
    }
    const app = hs.application.matchingBundleID(PANDORA_BUNDLE_ID);
    if (!app) {
      notify(`${label}: Pandora is not running`);
      return false;
    }
    hs.eventtap.keyStroke(mods, key, app);
    return true;
  };

  // Apple Music through its own AppleScript. Nothing here launches Music: the
  // traveling player below only picks it when it is already running.
  const musicScript = (script, label) => {
    if (!hs.osascript || typeof hs.osascript.applescript !== 'function') {
      throw new Error('hs.osascript.applescript is unavailable');
    }
    return hs.osascript.applescript(script).then(result => {
      if (!result || !result.success) {
        notify(`${label} failed${result && result.error ? `: ${String(result.error)}` : ''}`);
        return false;
      }
      return typeof result.result === 'string' ? result.result : true;
    });
  };
  const musicTell = (command, label) => musicScript(`tell application id "${MUSIC_BUNDLE_ID}" to ${command}`, label);

  // Searches albums by artist and album, then songs by artist and title; the first match wins.
  const search = (terms, entity, track) => {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(terms)}&entity=${entity}&limit=25`;
    return Promise.resolve(hs.http.get(url)).then(response => {
      if (!response || response.status !== 200) return null;
      try { return pickAlbumURL(JSON.parse(response.body).results, track); } catch (error) { return null; }
    }).catch(() => null);
  };
  const albumURL = track => {
    if (!track.album || !hs.http || typeof hs.http.get !== 'function') return Promise.resolve(null);
    return search(`${track.artist} ${track.album}`, 'album', track)
      .then(url => url || search(`${track.artist} ${track.name}`, 'song', track));
  };

  // Shows the track and copies it, with a link to its album when Apple's catalogue has one.
  const showTrack = track => albumURL(track).then(url => {
    const line = `${track.name} — ${track.artist}${track.album ? ` (${track.album})` : ''}`;
    const text = url ? `${line}\n${url}` : line;
    if (hs.pasteboard && typeof hs.pasteboard.writeString === 'function') hs.pasteboard.writeString(text);
    if (hs.notify && typeof hs.notify.show === 'function') {
      hs.notify.show('Now Playing', `${track.name} — ${track.artist}${track.album ? `\n${track.album}` : ''}`);
    } else notify(text);
    return true;
  });

  // Squeezebox at work, through squeezebox.py (config paths.squeezebox), which talks to
  // the Squeezebox server. Only reachable at work, where this player is chosen.
  const squeezebox = (flag, label) => {
    if (typeof squeezeboxScript !== 'string' || !squeezeboxScript) {
      notify(`${label}: set paths.squeezebox in config/user.js`);
      return Promise.resolve(false);
    }
    if (!hs.task || typeof hs.task.runAsync !== 'function') throw new Error('hs.task.runAsync is unavailable');
    return Promise.resolve(hs.task.runAsync(squeezeboxScript, [flag], {})).then(result => {
      if (result && result.exitCode === 0) return String(result.stdout || '').trim() || true;
      const detail = String((result && (result.stderr || result.stdout)) || '').trim().split('\n').pop();
      notify(`${label} failed${detail ? `: ${detail}` : ''}`);
      return false;
    });
  };
  const squeezeboxNowPlaying = () => Promise.all([
    squeezebox('--track', 'Squeezebox now playing'),
    squeezebox('--album', 'Squeezebox now playing'),
  ]).then(([titleArtist, album]) => {
    // --track prints "title:artist"; a title may itself contain a colon.
    const text = typeof titleArtist === 'string' ? titleArtist : '';
    const cut = text.lastIndexOf(':');
    const name = cut > 0 ? text.slice(0, cut) : text;
    if (!name || name === 'None') { notify('Nothing is playing on the Squeezebox'); return false; }
    return showTrack({ name, artist: cut > 0 ? text.slice(cut + 1) : '', album: typeof album === 'string' && album !== 'None' ? album : '' });
  });

  const appleMusic = {
    PlayOrPause: () => musicTell('playpause', 'Apple Music play/pause'),
    SkipForward: () => musicTell('next track', 'Apple Music skip forward'),
    SkipBackward: () => musicTell('previous track', 'Apple Music skip backward'),
    ThumbsUp: () => musicScript(FAVORITE_SCRIPT, 'Apple Music favourite')
      .then(ok => { if (ok) notify('Favourited in Apple Music'); return !!ok; }),
    ThumbsDown: () => musicTell('set disliked of current track to true', 'Apple Music dislike')
      .then(ok => { if (ok) notify('Disliked in Apple Music'); return !!ok; }),
    NowPlaying: () => musicScript(NOW_PLAYING_SCRIPT, 'Apple Music now playing').then(answer => {
      const track = parseNowPlaying(typeof answer === 'string' ? answer : '');
      if (!track) { notify('Nothing is playing in Apple Music'); return false; }
      return showTrack(track);
    }),
  };

  const pandora = {
    PlayOrPause: () => pandoraKey([], 'space', 'Pandora play/pause'),
    ThumbsUp: () => pandoraKey(['cmd', 'shift'], 'up', 'Pandora thumbs up'),
    ThumbsDown: () => pandoraKey(['cmd', 'shift'], 'down', 'Pandora thumbs down'),
    SkipForward: () => pandoraKey(['cmd'], 'right', 'Pandora skip forward'),
    // Active v1 Pandora module has no SkipBackward implementation.
    SkipBackward: () => { notify('Pandora cannot go back a track'); return false; },
    NowPlaying: () => { notify('Now Playing needs Apple Music; Pandora does not say what is playing'); return false; },
  };

  const running = bundleID => !!(hs.application && typeof hs.application.matchingBundleID === 'function' &&
    hs.application.matchingBundleID(bundleID));
  // Away from home and the office: Apple Music when it is running, otherwise Pandora.
  // When both are running, the one Apple Music says is playing wins, else Pandora.
  const travelPlayer = () => {
    const music = running(MUSIC_BUNDLE_ID);
    if (!music) return Promise.resolve(pandora);
    if (!running(PANDORA_BUNDLE_ID)) return Promise.resolve(appleMusic);
    return musicTell('return player state as text', 'Apple Music state')
      .then(state => (state === 'playing' ? appleMusic : pandora))
      .catch(() => pandora);
  };
  const travel = Object.fromEntries(Object.keys(appleMusic).map(method => [
    method, (...args) => travelPlayer().then(player => {
      console.log(`[Music] Away: using ${player === appleMusic ? 'Apple Music' : 'Pandora'} for ${method}`);
      return player[method](...args);
    }),
  ]));

  return {
    home: {
      PlayOrPause: () => runSonos('toggle', 'Sonos play/pause'),
      ThumbsUp: () => openMacro('kmtrigger://macro=Sonos%20Pandora%20Thumbs%20Up', 'Sonos thumbs up'),
      ThumbsDown: () => openMacro('kmtrigger://macro=Sonos%20Pandora%20Thumbs%20Down', 'Sonos thumbs down'),
      SkipForward: () => runSonos('next', 'Sonos skip forward'),
      SkipBackward: () => runSonos('prev', 'Sonos skip backward'),
      NowPlaying: () => { notify('Now Playing works with Apple Music only'); return false; },
    },
    work: {
      PlayOrPause: () => squeezebox('--playorpause', 'Squeezebox play/pause').then(ok => !!ok),
      ThumbsUp: () => squeezebox('--thumbs_up', 'Squeezebox thumbs up')
        .then(ok => { if (ok) notify('Thumbs up on the Squeezebox'); return !!ok; }),
      ThumbsDown: () => squeezebox('--thumbs_down', 'Squeezebox thumbs down')
        .then(ok => { if (ok) notify('Thumbs down on the Squeezebox'); return !!ok; }),
      SkipForward: () => squeezebox('--skip_forward', 'Squeezebox skip forward').then(ok => !!ok),
      // squeezebox.py has no previous-track option.
      SkipBackward: () => { notify('The Squeezebox cannot go back a track'); return false; },
      NowPlaying: () => squeezeboxNowPlaying(),
    },
    other: travel,
    appleMusic,
    pandora,
  };
}

module.exports = { createMusicProviders, parseNowPlaying, pickAlbumURL, MUSIC_BUNDLE_ID };
