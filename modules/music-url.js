// Location-aware music: picks Sonos at home, Squeezebox at work and, elsewhere,
// Apple Music when it is running or Pandora otherwise (music-providers.js), and registers the `music` and provider URL handlers. Importing is
// inert; the bind*() functions register the handlers.
//
// - Location comes from the shared system helper: known SSIDs first, then an
//   IPv4-prefix fallback when the SSID can't be read.
// - Provider adapters are supplied by music-providers.js and configured by init.js;
//   constructors are inert and actual provider actions remain user-triggered.

const hs = globalThis.hs;
const system = require("./system");
const M = {};
const notify = require("./notify.js").notifier(hs);
const MUSIC_NAMES = { home: "Sonos", work: "Squeezebox", other: "Apple Music or Pandora" };
const METHODS = ["PlayOrPause", "ThumbsUp", "ThumbsDown", "SkipForward", "SkipBackward", "NowPlaying"];
let musicApps = { home: null, work: null, other: null };

M.configureMusic = (apps) => {
  musicApps = { ...musicApps, ...apps };
};
M.getLocation = () => system.getLocation();
M.getMusicApp = (location = M.getLocation()) => {
  const name = MUSIC_NAMES[location] || MUSIC_NAMES.other;
  const primary = musicApps[location] || musicApps.other;
  const fallback = musicApps.other;
  console.log(`[Music] Provider captured for location=${String(location)}: ${name}`);
  if (!primary && !fallback) {
    notify(`❌ ${name} module unavailable; no providers configured`);
    return null;
  }
  return Object.fromEntries(
    METHODS.map((method) => [
      method,
      (...args) => {
        const invoke = (provider) => {
          if (!provider || typeof provider[method] !== "function")
            throw new Error(`${method} unavailable`);
          return provider[method](...args);
        };
        // Match v1's pcall contract: any normal return value (including false) is
        // considered success; only thrown/rejected provider errors use Pandora.
        // Async rejection is the v2 equivalent of a provider exception.
        console.log(`[Music] Dispatching ${name}.${method}`);
        return Promise.resolve()
          .then(() => invoke(primary))
          .catch((error) => {
            console.warn(`${name} ${method} failed:`, error);
            if (
              !fallback ||
              fallback === primary ||
              typeof fallback[method] !== "function"
            ) {
              notify(`❌ ${method} unavailable`);
              return false;
            }
            console.log(
              `[Music] Falling back from ${name}.${method} to ${MUSIC_NAMES.other}`,
            );
            notify(`⚠️ ${name} failed, using ${MUSIC_NAMES.other}`);
            return Promise.resolve()
              .then(() => invoke(fallback))
              .catch((fallbackError) => {
                console.error("Pandora fallback failed:", fallbackError);
                notify("❌ Music control failed");
                return false;
              });
          });
      },
    ]),
  );
};

// Music controls for the grids (Hyper+9 and the Actions grid's Music card). Each
// press asks for the current location's provider, so moving from home to work
// switches from Sonos to Squeezebox without a reload. The location is cached for a
// few minutes and refreshed on every Wi-Fi change (modules/system.js).
M.liveMusicApp = () =>
  Object.fromEntries(
    METHODS.map((method) => [
      method,
      (...args) => {
        const app = M.getMusicApp();
        return app ? app[method](...args) : false;
      },
    ]),
  );

let providerURLsBound = false;
M.bindProviderURLs = () => {
  if (providerURLsBound) return true;
  if (!hs.urlevent || typeof hs.urlevent.bind !== "function") {
    throw new Error(
      "hs.urlevent.bind is required to register provider URL handlers",
    );
  }
  const activeLocation = M.getLocation();
  const primaryKey = Object.prototype.hasOwnProperty.call(
    MUSIC_NAMES,
    activeLocation,
  )
    ? activeLocation
    : "other";
  // The v1 provider modules bound these events directly to their own methods;
  // unlike the grid's music-app wrapper, direct URL actions do not use Pandora
  // fallback. Keep URL dispatch source-compatible and only report failures here.
  // v1 loads the selected provider and Pandora as fallback; register only those
  // source-backed event names, preserving the active configuration's behavior.
  const route = { home: "soco", work: "squeezebox", other: "pandora" };
  const providerKeys = new Set([primaryKey, "other"]);
  for (const key of providerKeys) {
    const provider = musicApps[key];
    const eventName = route[key];
    if (!provider || !eventName) continue;
    hs.urlevent.bind(eventName, (_name, params = {}) => {
      const action = params && params.action;
      if (
        typeof action !== "string" ||
        !Object.prototype.hasOwnProperty.call(provider, action) ||
        typeof provider[action] !== "function"
      ) {
        console.warn(`[Music] Invalid ${eventName} action: ${String(action)}`);
        return false;
      }
      try {
        return Promise.resolve(provider[action]()).catch((error) => {
          console.error(`[Music] ${eventName} action failed:`, error);
          notify(`❌ ${eventName} action failed`);
          return false;
        });
      } catch (error) {
        console.error(`[Music] ${eventName} action failed:`, error);
        notify(`❌ ${eventName} action failed`);
        return false;
      }
    });
  }
  providerURLsBound = true;
  return true;
};

let musicURLBound = false;
M.bindMusicURL = () => {
  if (musicURLBound) return true;
  if (!hs.urlevent || typeof hs.urlevent.bind !== "function") {
    throw new Error(
      "hs.urlevent.bind is required to register the music URL handler",
    );
  }
  hs.urlevent.bind("music", (_eventName, params = {}) => {
    notify("Music Action received");
    const action = params && params.action;
    const app = M.getMusicApp();
    if (
      !app ||
      typeof action !== "string" ||
      !Object.prototype.hasOwnProperty.call(app, action) ||
      typeof app[action] !== "function"
    ) {
      console.warn(`[Music] Invalid or unavailable action: ${String(action)}`);
      return;
    }
    try {
      return app[action]();
    } catch (error) {
      console.error("[Music] URL action failed:", error);
    }
  });
  musicURLBound = true;
  return true;
};

module.exports = M;
