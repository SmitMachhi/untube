# Untube

Untube hides YouTube distractions and cuts wasted memory on desktop, mobile (`m.youtube.com`), and YouTube embeds. It also adds one-click video screenshots and bulk Watch Later cleanup.

![Untube before and after demo](screenshots/untube-demo.gif)

## Install

On Chrome, Brave, or Edge:

1. Download `untube-v1.0.0.zip` from the [latest release](https://github.com/SmitMachhi/untube/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `brave://extensions`).
3. Turn on Developer mode.
4. Click `Load unpacked` and pick the unzipped folder.

On Firefox, open `about:debugging#/runtime/this-firefox` and load `manifest.json` as a temporary add-on.

## Popup

![Untube popup overview](screenshots/popup-overview.png)

![Untube popup presets, search, and timed pause](screenshots/popup-controls.png)

The popup opens to six quick switches for Home feed, Shorts, video sidebar, comments, autoplay, and extra speed. You can open `Page clutter` or `Speed & video`, or just start typing to search all 45 switches. Every switch shows a short tooltip when you hover over it.

You can pause Untube from the power icon or by pressing `Alt+Shift+U`. While Untube is paused, the toolbar icon dims and you can set a `10m`, `30m`, or `1h` timer to turn it back on automatically. If you unhide a pruned section while a YouTube tab is open, a `Reload tab` button appears inside the popup.

- `Clean` is the default mode. It hides feeds, topic pills, Ask YouTube & AI, Shorts, mixes, merch, tickets, autoplay, info cards, and extra search shelves. Comments and 4K playback stay on.
- `Focus` also hides the video sidebar, comments, title and description, the notification bell, and subscriptions.
- `Fastest` turns on the extra speed switches while keeping channels and playlists in search results.

## Screenshots

![Untube camera icon in YouTube player controls](screenshots/player-screenshot.png)

Untube adds a camera icon to the YouTube player bar on desktop and embeds. You can click the icon or press `Shift+S` to save a full-resolution PNG named with the video title and timestamp.

## Watch Later

![Untube Watch Later save and cleanup tools](screenshots/watch-later.png)

Watch Later tools stay on whenever Untube is active, and they never touch Liked Videos. Public playlists show a `Save all to Watch Later` button. Your Watch Later page shows a `Clear Watch Later` menu with 7 cleanup options (watched `≥80%`, short `<5m`, long `>30m`, keep newest N, unavailable, keyword or channel filter, or all videos).

## Numbers

These numbers compare stock YouTube against Untube v1.0.0 defaults on desktop `www.youtube.com`.

| Metric | Baseline | Untube | Change |
| --- | --- | --- | --- |
| Watch page JS heap | `103.0 MB` | `82.1 MB` | `-20%` |
| Watch page listeners | `14,103` | `8,311` | `-41%` |
| Back-to-Home JS heap | `92.0 MB` | `67.5 MB` | `-27%` |
| Leaked hidden SPA pages | `2` | `0` | `-100%` |
| Search hover preview traffic | `1,810 KB` | `0 KB` | `-100%` |

## Why

Untube started as a fork of [Unhook NG](https://github.com/TheArchons/unhookng) because hiding elements with CSS leaves YouTube's heavy work running. Hidden pages stay in memory, card hovers stream video previews, ambient mode draws a blur canvas behind the player, and idle IndexedDB handles keep background tabs awake.

Untube hides the clutter and removes that dead weight. It never patches `window.fetch`, `XHR`, or YouTube's internal JSON, so YouTube site updates do not break playback.

## Speed defaults

| Switch | Effect |
| --- | --- |
| `Block tracking` | Drops logging beacons (`log_event`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `attribution_link`) and strips `pp`, `si`, and `is` URL params. Watch history stays untouched. |
| `Hide loading placeholders` | Clears ghost grids and loading skeletons. |
| `Turn off video glow` | Hides `#cinematics` and turns off YouTube's `PREF.f7` Ambient Mode flag. |
| `Stop hover previews` | Cancels card hover events in `page_hooks.js` and blocks `i.ytimg.com/an_webp/`. |
| `Free unused memory` | Removes hidden related cards, comment threads, skeletons, and idle SPA pages from `ytd-page-manager`. It never touches an active video or miniplayer. |
| `Sleep background tabs` | Closes idle IndexedDB handles 15 seconds after a tab hides so Chrome can freeze it. |

## Extra speed

These switches are off by default.

| Switch | Effect |
| --- | --- |
| `Cap quality at 720p` | Sets the starting quality to 720p without overriding a lower pick. |
| `Videos only in search` | Adds `&sp=EgIQAQ==` to search URLs when no custom filter is set. |
| `Lighter video codec` | Swaps AV1 for VP9 so older laptops use less CPU. |
| `Smaller thumbnails` | Rewrites large thumbnails to 320p `mqdefault.jpg`. |
| `Instant menus` | Turns off UI animations and transitions. |
| `Hide channel photos` | Hides channel avatars and blocks `yt3.ggpht.com`. |
| `Use system fonts` | Drops custom web fonts while keeping UI icons. |
| `Skip Cast & miniplayer` | Blocks Cast, remote, offline, endscreen, and miniplayer scripts. |

## Files

Untube uses plain JavaScript and CSS with no frameworks, no build step, and no dependencies.

- `rules.js` stores options, defaults, presets, CSS rules, and dynamic `declarativeNetRequest` rules.
- `playlist_tools.js` adds the Watch Later buttons on playlist pages so you can save public playlists or clear Watch Later.
- `untube.js` runs at `document_start`. It injects `#untube-styles`, updates `PREF.f7`, handles SPA redirects, adds the player screenshot button, and removes hidden DOM nodes.
- `page_hooks.js` runs in the `MAIN` world without touching `fetch`, `XHR`, or JSON. It cancels hover previews, closes idle IndexedDB handles, and swaps AV1 for VP9.
- `sync_rulesets.js` sets defaults on install, syncs dynamic DNR rules, dims the toolbar icon while paused, runs auto-resume timers, and handles `Alt+Shift+U`.
- `popup.html` and `popup.js` render the popup with quick switches, drill-down menus, search, tooltips, dark and light themes, timed pause, and reset.

You can run `sh release.sh` to build `untube.zip`.

## Limits

Untube runs on `www.youtube.com`, `m.youtube.com`, and YouTube embeds (including `youtube-nocookie.com`). If you turn a pruned section like comments or up-next videos back on while `Free unused memory` is enabled, you need to reload the tab. Your settings stay local in your browser (`storage.local`). There is no account and no cloud sync.

## License

Untube is licensed under GPL-3.0 ([LICENSE](LICENSE)) and started from [Unhook NG](https://github.com/TheArchons/unhookng).
