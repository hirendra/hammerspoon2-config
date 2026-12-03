# Clipboard.spoon2

Clipboard history as a GridCraft grid.

- Every text or image you copy is added to the top of the history. Copying text that
  is already there moves it to the top.
- The chord (Super+V in this config) opens a grid with one card per entry, keyed
  `a`, `b`, `c`… newest first. Picking a card copies that entry to the clipboard again
  and moves it to the top. With `pasteOnSelect: true` it is also pasted (Cmd+V) into
  the app you were in, `pasteDelay` seconds (0.2) after the grid closes. Escape
  closes the grid.
- The last row is **Clear all** (`0`). It empties the history; what is on the
  clipboard now stays there.
- Copies marked private or temporary, as password managers mark them
  ([nspasteboard.org](http://nspasteboard.org)), are never recorded.

- An optional second chord (`typeMods`, `typeKey`, `typeChord`; Alt+V here) **types**
  the clipboard's text as key events instead of pasting it, for fields that block
  pasting. It works on copies the history skips, such as passwords, and records nothing.

The history is kept in the directory you pass as `dir`: `history.json`, and one PNG
per image entry. Each entry remembers the app it was copied from (the app in front
when the clipboard changed): a text card shows that app's icon, and an image card
shows the image. `size` (default 20, at most
26) is how many entries are kept; the oldest goes first, and its image file with it.

```js
const clipboard = hs.spoons.load("Clipboard.spoon2").createController({
  hs, GridCraft, gridConfig, mods: ["ctrl", "cmd", "alt"], key: "v", chord: "Super+V",
  dir: `${home}/Library/Application Support/Hammerspoon 2/clipboard-history`,
  size: 20,
  checkChord: (mods, key, chord) => { /* throw if the chord is taken */ },
}).start();
```

`gridConfig` needs a `createGridConfig(GridCraft)` function. `stop()` releases the
chord and stops watching the clipboard; the history stays on disk.
