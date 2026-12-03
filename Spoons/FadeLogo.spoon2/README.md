# FadeLogo

Shows the Hammerspoon 2 icon in the middle of the screen when the config loads. It
fades in, zooms up slightly, holds, and fades out. If the logo doesn't appear, the
config didn't finish loading.

Ported from the Hammerspoon 1 FadeLogo Spoon, which v1's `init.lua` started last.

## Using it

Nothing to do: `init.js` starts it at the end of every config load. To check
whether the last load showed it:

```bash
echo 'JSON.stringify(startupLogo)' | hs2 --no-prompt
# {"shown":true,"at":"2026-11-16T16:30:00.000Z","error":null}
```

## Loading and starting

```js
const FadeLogo = hs.spoons.load("FadeLogo.spoon2");
FadeLogo.configure({ runTime: 1.0 }).start();
```

## Options (`configure()`)

| Option | Default | Meaning |
|---|---|---|
| `runTime` | 1.0 | Seconds from appearing to starting the fade-out |
| `fadeInTime` | 0.3 | Fade-in seconds (the zoom runs over the same time) |
| `fadeOutTime` | 0.5 | Fade-out seconds |
| `size` | 200 | Final size in points, capped to the screen |
| `zoom` | `true` | Grow from 68% to full size while fading in |

Bad values throw a `TypeError` before anything is drawn.

## API

| Call | Effect |
|---|---|
| `configure(options)` | Merge options; chainable |
| `start()` | Show the logo; does nothing if it is already showing |
| `stop()` | Remove the logo and cancel its timers |
| `getState()` | `{ active, runTimerActive, fadeTimerActive, zoomTimerActive }` |

## Details

- The image is the installed app's own icon, looked up by bundle ID
  (`net.tenshu.Hammerspoon-2`). If that fails, it uses the `hammer` SF Symbol.
- It is drawn on the main screen.
- Every frame size is checked to be a finite number before it reaches the canvas.
  Hammerspoon 2 terminates, with no JavaScript error, when a canvas gets a
  non-finite frame. If a frame goes bad, the zoom stops and the fade still
  finishes.
