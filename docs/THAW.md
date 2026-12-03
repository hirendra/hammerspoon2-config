# Thaw menu-bar grid (Hyper+’)

This document describes the Hammerspoon 2 Thaw launcher implemented in `grids/thaw.js`, how its callback/cache flow works, and how to diagnose or roll it back. It replaced the Ice grid, which was removed in 1.14.1.

## User behavior

- Press **Hyper+’** (the configured Hyper chord plus apostrophe) to open the five-column grid.
- With a cache, the grid renders immediately. It shows only the curated entries in `gridConfig.thaw.items`; extra items returned by Thaw are never exposed in this grid.
- The curated entries keep their former Ice keys and labels except for the requested override: **t** → Talon (replacing TextSniper at **t**). Key **d** matches only the actual `DEVONthink` item—not `DEVONthink MCP`. Refreshes cannot reorder or reassign these triggers.
- Press a configured key to send that matched entry's Thaw item ID to `thaw://activate-item`. Escape or Hyper+’ closes the grid.
- Selecting an entry asks Thaw to activate/reveal that menu-bar item. It does not change a Thaw preference or permanently enable an app's menu-bar item.

## Request and callback flow

### Inventory

A cold-cache Hyper+’ press sends a `thaw://list-items` request with:

- a callback URL on Hammerspoon 2's registered `hammerspoon2://` scheme;
- a unique `requestId` on both the request and callback.

The controller accepts a callback only when its request ID matches an outstanding list request and the JSON response identifies `operation: "list-items"`, `status: "success"`, and an `items` array. A first-use notification is shown while this request is pending; a successful response is normalized, cached, and displayed. Mismatched or malformed responses cannot replace the cache.

A cached inventory is considered stale after **10 minutes**. A stale cache is still used immediately; refresh runs separately at startup (only when a cache exists), when opening stale data, and on the 10-minute timer. Refresh failures keep the last good cache. Requests time out after **20 seconds**, clearing the in-flight marker so a later request can retry. A callback received while a grid is open updates the next opening only.

### Activation and focus

Activation is deliberately **fire-and-forget**:

```text
thaw://activate-item?item-id=<percent-encoded-Thaw-item-id>
```

Do not add a `callback` to this activation URL. Thaw can return a response by opening the callback URL in the requesting app; that can bring Hammerspoon 2 back to the foreground and dismiss the menu opened in the target app (for example, Talon's menu). The `activate-item` operation works without a response mechanism. Consequently, `hs.urlevent.openURL()` verifies only that macOS accepted the URL handoff—not that Thaw completed the click. The inventory-list callback remains necessary and is separate from activation.

## Cache and layout

The full Thaw inventory snapshot is stored in Hammerspoon 2 `hs.userdefaults` under `thaw-menu-items-cache-v1`. It contains only property-list-compatible data:

- schema version and fetch timestamp;
- item `id`, display `name`, Thaw `section`, and optional `bundleId`.
The grid filters that inventory through the configured `gridConfig.thaw.items` allowlist. Matching is case-, punctuation-, whitespace-, and diacritic-insensitive against each entry's `item` and `name` values plus explicit `aliases`; `thawIds` can pin an ambiguous entry to a stable provider ID. Matching is never a fuzzy substring search. The configured map determines display labels, slot order, and trigger keys. A missing or ambiguous match leaves that slot blank; other entries never slide into it. Key **d** matches the exact `DEVONthink` name and deliberately rejects `DEVONthink MCP`; the current cached inventory only contains the MCP item, so **d** remains blank until Thaw reports the actual DEVONthink menu item. Thaw item IDs—not names—are still used for activation. Icons use the configured application path first, then Thaw's `bundleId`, with a generic icon only as a final fallback. The existing Ice cache's obsolete `placements` field is ignored. Explicit aliases cover current Thaw labels such as `Fantastical Helper`, `iStat Menus Menubar`, and `HoudahSpotHelper`; key **t** matches the unique `Talon` item.

## Permissions and first-run setup

Thaw's launcher URIs use the same Settings URI feature toggle and approved-sender list as its settings URIs. Enable Settings URI access in Thaw's privacy settings and authorize **Hammerspoon 2** as the sender. Terminal is not a substitute for Hammerspoon 2: sender identity/signature is checked for callbacks. Thaw itself also needs macOS Accessibility permission to enumerate and activate menu-bar items. Without that permission, Thaw's list response reports a permission error; without URI authorization, the request may not return, in which case the controller preserves the cache or times out.

## Implementation and lifecycle

- `grids/thaw.js` owns the controller, callback validation, persistence, refresh timer, allowlist matching, fixed-key grid rendering, and activation URL construction.
- `modules/grids.js` exposes it as the lazy `thawItems` factory; merely importing the registry performs no Thaw request or hotkey binding.
- `init.js` starts it at Hyper+’ behind the existing Hammerspoon 1, duplicate-chord, and macOS-assignability guards.
- The controller can be stopped with `thawGrid.stop()` and its list refreshed with `thawGrid.refresh()` from the Hammerspoon 2 JavaScript context.

## Verification and known limits

Run the focused regression tests with:

```sh
node --test hs2-thaw-grid.test.cjs
```

Run the full personal-config migration test set with:

```sh
node --test hs2-*.test.cjs
```

Mocks cover cold loading, cached rendering, stale refresh, no mid-grid replacement, allowlist filtering, exact legacy keys/labels, punctuation-insensitive aliases, blank missing slots, bundle/configured app icons with Thaw bundle-ID fallback, malformed/mismatched callbacks, request timeout/retry, guarded startup, and activation URLs without callbacks. They do not exercise Thaw authorization, macOS URL delivery, Accessibility, or the physical Hyper+’ shortcut. The latest no-callback activation fix requires an Hammerspoon 2 config reload before it is active; a real Talon/menu-bar activation still needs a user-visible retest.

## Rollback

The Ice grid this replaced was removed in 1.14.1; to bring it back, restore `grids/ice.js` from the v1.14.0 tag and start it in `init.js` instead of Thaw. Never start both on Hyper+’.
