// One import for the system helpers, which live in their own modules:
//   location.js   where this Mac is (home, work, other)
//   vpn.js        Fortinet VPN status and toggle; the Tailscale DNS watcher
//   firewall.js   the application firewall, reconciled on every Wi-Fi change
// Importing is inert.
const location = require('./location.js');
const vpn = require('./vpn.js');
const firewall = require('./firewall.js');

module.exports = {
  config: { location: location.config, vpn: vpn.config },
  getLocation: location.getLocation,
  clearLocationCache: location.clearLocationCache,
  refreshLocation: location.refreshLocation,
  isVPNConnected: vpn.isVPNConnected,
  vpnToggle: vpn.vpnToggle,
  createTailscaleDNSWatcher: vpn.createTailscaleDNSWatcher,
  reconcileFirewall: firewall.reconcileFirewall,
};
