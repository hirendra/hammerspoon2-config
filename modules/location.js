// Where this Mac is: "home", "work" or "other", from the Wi-Fi name, or the IPv4
// address when the Wi-Fi name can't be read. "unknown" when neither works. The
// networks come from config/user.js (`location`). Importing is inert.
//
// The answer is cached for five minutes, in memory and in hs.userdefaults so it
// survives a reload. Every Wi-Fi change calls refreshLocation() (via the firewall
// pass), so music and VPN choices follow you between networks.
const hs = globalThis.hs;
const settings = require('../config/index.js');
const notify = require('./notify.js').notifier(hs);

const config = {
  override: null,
  wifiSSIDs: settings.location.wifiSSIDs,
  ipRanges: settings.location.ipRanges,
  cacheSeconds: 300,
};
const LOCATION_CACHE_KEY = "hs2.location.detectedLocation";
let locationCache;
let locationAt = 0;

function getLocation() {
  if (config.override) return config.override;
  const now = Math.floor(Date.now() / 1000);
  if (locationCache && now - locationAt < config.cacheSeconds) return locationCache;
  try {
    const cached = hs && hs.userdefaults && typeof hs.userdefaults.get === "function"
      ? hs.userdefaults.get(LOCATION_CACHE_KEY) : null;
    if (cached && ["home", "work", "other"].includes(cached.location) &&
        Number.isFinite(cached.timestamp) && cached.timestamp > 0 &&
        now - cached.timestamp < config.cacheSeconds) {
      locationCache = cached.location;
      locationAt = cached.timestamp;
      return locationCache;
    }
  } catch (_) {
    console.warn("[Location] persistent cache read failed; detecting location afresh");
  }

  let ssid = null;
  try {
    if (hs && hs.wifi && typeof hs.wifi.currentNetwork === "function") {
      ssid = hs.wifi.currentNetwork();
    }
  } catch (error) {
    // Some configurations cannot read the SSID; retain v1's IP fallback path.
    console.warn("[Location] Wi-Fi lookup failed; trying IPv4 fallback");
  }

  let value = "unknown";
  if (ssid) {
    value = config.wifiSSIDs.home.includes(ssid) ? "home"
      : config.wifiSSIDs.work.includes(ssid) ? "work" : "other";
  } else {
    try {
      const interfaces = hs && hs.wifi && typeof hs.wifi.interfaces === "function"
        ? hs.wifi.interfaces() : [];
      const wifiInterface = Array.isArray(interfaces) ? interfaces[0] : null;
      if (wifiInterface && hs.network && typeof hs.network.addresses === "function") {
        const addresses = hs.network.addresses();
        const ip = Array.isArray(addresses) ? addresses.find(address =>
          address && address.interface === wifiInterface && address.family === "ipv4" &&
          typeof address.address === "string")?.address : null;
        if (ip) {
          // Match only in memory; never log or expose the local address.
          value = config.ipRanges.work.test(ip) ? "work"
            : config.ipRanges.home.test(ip) ? "home" : "other";
        }
      }
    } catch (error) {
      console.warn("[Location] IPv4 fallback failed; location remains unknown when SSID is unavailable");
    }
  }

  if (value === "unknown") {
    notify("Location unknown");
    return value;
  }
  locationCache = value;
  locationAt = now;
  try {
    if (hs && hs.userdefaults && typeof hs.userdefaults.set === "function") {
      hs.userdefaults.set(LOCATION_CACHE_KEY, { location: value, timestamp: now });
    }
  } catch (_) {
    console.warn("[Location] persistent cache write failed; using in-memory cache");
  }
  return value;
}
function clearLocationCache() {
  locationCache = null;
  locationAt = 0;
  try {
    if (hs && hs.userdefaults && typeof hs.userdefaults.clear === "function") {
      hs.userdefaults.clear(LOCATION_CACHE_KEY);
    }
  } catch (_) {
    console.warn("[Location] persistent cache clear failed");
  }
}

// Forgets the cached answer and works it out again from the current network.
function refreshLocation() {
  clearLocationCache();
  return getLocation();
}

module.exports = { config, getLocation, clearLocationCache, refreshLocation };
