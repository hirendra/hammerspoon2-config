'use strict';

// Opens each clicked http/https link in the right browser: the first rule in
// config/user.js `browsers.rules` whose hosts match, else `browsers.fallback`.
// Works only while Hammerspoon 2 is the default browser, which is what sends links
// to hs.urlevent.httpCallback. Importing is inert; start() installs the callback.
//
// Links are always opened in a named browser (openURLWithBundle), never through
// openURL: with Hammerspoon 2 as the default browser, openURL would hand the link
// straight back here.
const { notifier } = require('./notify.js');

const HAMMERSPOON = 'net.tenshu.Hammerspoon-2';

// 'https://user@Docs.Google.com:443/x' -> 'docs.google.com'
function hostOf(url) {
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(String(url));
  return match ? match[1].toLowerCase().replace(/\.$/, '') : '';
}

// A host matches a rule's entry when it is that domain or a subdomain of it.
function matches(host, domain) {
  const d = String(domain).toLowerCase();
  return host === d || host.endsWith(`.${d}`);
}

// The bundle ID that should open `url`.
function chooseBrowser(url, browsers) {
  const host = hostOf(url);
  const rule = (browsers.rules || []).find(r => (r.hosts || []).some(domain => matches(host, domain)));
  return rule ? rule.bundle : browsers.fallback;
}

function createBrowserRouter({ hs = globalThis.hs, browsers = require('../config/index.js').browsers } = {}) {
  if (!hs || !hs.urlevent || typeof hs.urlevent.openURLWithBundle !== 'function' || !('httpCallback' in hs.urlevent)) {
    throw new Error('hs.urlevent.httpCallback and openURLWithBundle are required');
  }
  if (!browsers || typeof browsers.fallback !== 'string' || !browsers.fallback || !Array.isArray(browsers.rules)) {
    throw new TypeError('config/user.js browsers needs a fallback bundle ID and a rules list');
  }
  const notify = notifier(hs, 'Browser router');
  let active = false;

  const open = (scheme, host, params, fullURL) => {
    const bundle = chooseBrowser(fullURL, browsers);
    if (hs.urlevent.openURLWithBundle(fullURL, bundle)) return true;
    // The chosen browser couldn't open it (not installed?): try the fallback once.
    if (bundle !== browsers.fallback && hs.urlevent.openURLWithBundle(fullURL, browsers.fallback)) {
      notify(`${bundle} could not open the link; opened it in ${browsers.fallback}`);
      return true;
    }
    notify(`Could not open ${fullURL}`);
    return false;
  };

  return {
    start() {
      hs.urlevent.httpCallback = open;
      active = true;
      return this;
    },
    stop() {
      if (active) hs.urlevent.httpCallback = null;
      active = false;
      return this;
    },
    // `isDefault` says whether macOS sends links here at all.
    getState() {
      const handler = typeof hs.urlevent.getDefaultHandler === 'function' ? hs.urlevent.getDefaultHandler('https') : null;
      return { active, isDefault: handler === HAMMERSPOON, defaultHandler: handler };
    },
  };
}

module.exports = { HAMMERSPOON, hostOf, chooseBrowser, createBrowserRouter };
