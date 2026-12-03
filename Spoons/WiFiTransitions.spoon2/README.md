# WiFiTransitions

Runs a callback whenever the Wi-Fi network changes, including when Wi-Fi
disconnects.

Ported from Diego Zamboni's Hammerspoon 1 WiFiTransitions Spoon.

## In this config

`init.js` starts it at load with **firewall reconciliation** as the callback,
matching v1's `modules/firewall.lua`:

- **Away from home or work** (including no Wi-Fi): the application firewall is
  turned on. macOS asks for an admin password.
- **Back at home or work**: the firewall is turned off, but only if Hammerspoon
  turned it on.

The same check also runs once at load. Which network counts as home or work is
decided by `modules/system.js`, not by this Spoon.

## Loading and starting

```js
const WiFi = hs.spoons.load("WiFiTransitions.spoon2");
WiFi.start({
  refreshLocation: () => myLocation(),            // optional
  onTransition: (info, location) => { /* … */ },
});
WiFi.stop();
WiFi.getState();   // { active: boolean }
```

`start()` (and `createController()`) also accept a bare function, used as
`onTransition`.

| Option | Meaning |
|---|---|
| `onTransition(info, location)` | Called on every SSID change. Without it, the watcher only notifies. |
| `refreshLocation()` | Called first on each change; its return value is passed as `location` |
| `notify(message)` | Used for the default notification; otherwise a console warning |
| `hs` | Hammerspoon root, for tests |

## Details

- **A disconnect counts as a change** (v1's `actOnNilTransitions`), because "no
  network" is itself a location.
- **A throwing callback doesn't stop the watcher.** The error is logged and the
  next change is still seen.
- The Spoon has no idea what a location is. That logic is passed in, which keeps
  the bundle self-contained.
- Listens to `hs.wifi`'s `ssidChange` event.
