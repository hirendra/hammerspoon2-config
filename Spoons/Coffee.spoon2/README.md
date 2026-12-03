# Coffee

Keeps the Mac awake from the menu bar, indefinitely or for a set time, with a
live countdown.

Ported from necrom4's Hammerspoon 1 Coffee Spoon. It replaces an earlier, much
thinner `Caffeine.spoon2`.

## Using it

The menu bar shows `○` when Coffee is off, `●` during an indefinite session, and
`● 1:23:45` with the time left during a timed one. Click it for the menu:

| Item | Effect |
|---|---|
| Awake for … | Time left (shown only during a session) |
| Indefinitely | Stay awake until turned off |
| 15 minutes … 5 hours | Timed sessions, from `durations` |
| Custom… | Enter a length: `90`, `45m`, `1h30m`, `2d4h` |
| Until… | Enter a local time: `18:30` |
| Keep display awake | Keep the screen on as well, not just the system |
| End on low battery | End the session on battery at or below `lowBatteryThreshold` % |
| Turn off | End the session |

In this config, **Hyper+A → Caffeinate** offers the same durations from a grid.
`1`–`5` are 15 min to 5 h, `i` is indefinite and `s` stops. Grid sessions also
turn on "Keep display awake".

## Details

- **Sessions survive a reload or relaunch.** The session end time and both
  toggles are saved in `hs.userdefaults` under `Coffee`, and restored on `start()`.
- **Shutdown ends the session.** A `systemWillPowerOff` watcher ends any session,
  so a restart doesn't come back awake.
- The assertion comes from `hs.power.preventSleep()`. You can check it with
  `pmset -g assertions`.

## Loading and starting

```js
const Coffee = hs.spoons.load("Coffee.spoon2");
Coffee.durations = [15, 30, 60, 120, 300];  // minutes; read at start()
Coffee.lowBatteryThreshold = 15;            // percent
Coffee.start();
```

Loading is inert: no menu bar item, no assertion and no watchers until `start()`.

## API

| Call | Effect |
|---|---|
| `start()` / `stop()` | Add or remove the menu bar item and watchers. `stop()` ends any session. |
| `startSession(minutes?)` | Start a session; no argument means indefinite |
| `endSession()` | End the session |
| `toggle()` | Indefinite session on, or off |
| `setState(bool)` | `true` = indefinite session, `false` = off |
| `setKeepDisplayAwake(bool)` | Persisted display setting |
| `bindHotkeys({ toggle: [mods, key] })` | Optional toggle hotkey; this config binds none |
| `getState()` | `{ session, keepDisplayAwake, endOnLowBattery, started, cleanupPending }`. `session` is `null` (off), `0` (indefinite) or the end time in epoch ms. |
| `createCaffeinateAdapter(target?, hs?, { keepDisplayAwake })` | Wraps the Spoon for the Actions grid |
| `createCaffeinateActions(...)` | The GridCraft rows for the Caffeinate sub-grid |
| `parseDuration(text)` / `parseTimeOfDay(text)` | The parsers behind Custom… and Until… |

## Not yet verified live

End on low battery (needs the Mac on battery) and the shutdown handler (needs a
real shutdown).
