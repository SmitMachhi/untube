# Untube

Untube hides YouTube distractions and cuts wasted memory on desktop, mobile (`m.youtube.com`), and YouTube embeds.

![Untube before and after demo](screenshots/untube-demo.gif)

## Install

Chrome, Brave, and Edge:

1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on Developer mode.
3. Click Load unpacked and pick this folder.

Firefox users open `about:debugging#/runtime/this-firefox` and load `manifest.json` as a temporary add-on.

## Why

I forked [Unhook NG](https://github.com/TheArchons/unhookng) because CSS rules leave YouTube's heavy work running. Hidden SPA pages stay inside memory while card hovers stream preview video. Ambient mode paints a blur canvas behind the player, and idle IndexedDB handles keep background tabs awake.

Untube hides the clutter and clears that dead weight. I left `window.fetch`, `XHR`, and YouTube's internal JSON untouched so site updates do not break playback.

## Numbers

Stock YouTube compared against Untube v1.0.0 defaults on desktop `www.youtube.com`:

| Metric | Baseline | Untube | Change |
| --- | --- | --- | --- |
| Watch page JS heap | `103.0 MB` | `82.1 MB` | `-20%` |
| Watch page listeners | `14,103` | `8,311` | `-41%` |
| Back-to-Home JS heap | `92.0 MB` | `67.5 MB` | `-27%` |
| Leaked hidden SPA pages | `2` | `0` | `-100%` |
| Search hover preview traffic | `1,810 KB` | `0 KB` | `-100%` |

## Modes

![Untube popup overview](screenshots/popup-overview.png)

The popup opens to six quick keys for Home feed, Shorts, video sidebar, comments, autoplay, and extra speed. Open `Page clutter` or `Speed & video`, or start typing anywhere to search all 45 switches. Tap the power icon (or press `Alt+Shift+U`) to pause Untube, optionally with a `10m`, `30m`, or `1h` auto-resume timer.

- `Clean` ships as the default. It hides feeds, topic pills, Ask YouTube & AI, Shorts, mixes, merch, tickets, autoplay, in-video info cards, and related search shelves while keeping comments and 4K playback intact. It also adds a camera icon (`Shift+S`) to the player for one-click PNG screenshots and bulk Watch Later tools on playlist pages (skips Liked Videos).
- `Focus` hides the video sidebar and comments along with title & description, the notification bell, and subscriptions.
- `Fastest` turns on extra speed switches and leaves search channels and playlists alone.

## Speed defaults

| Switch | Effect |
| --- | --- |
| `Block tracking` | Drops logging beacons (`log_event`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `attribution_link`) and strips `pp`, `si`, and `is` params. Watch-history endpoints stay untouched. |
| `Hide loading placeholders` | Clears ghost grids and loading skeletons. |
| `Turn off video glow` | Hides `#cinematics` and flips YouTube's `PREF.f7` Ambient Mode flag off. |
| `Stop hover previews` | Cancels card hover events in `page_hooks.js` and blocks `i.ytimg.com/an_webp/`. |
| `Free unused memory` | Removes hidden related cards, comment threads, skeletons, and idle SPA pages from `ytd-page-manager` without touching an active video or miniplayer. |
| `Sleep background tabs` | Closes idle IndexedDB handles 15 seconds after a tab hides so Chrome can freeze it. |

## Extra speed

Off by default.

| Switch | Effect |
| --- | --- |
| `Use system fonts` | Drops custom webfonts while keeping UI icons. |
| `Skip Cast & miniplayer` | Blocks Cast, remote, offline, endscreen, and miniplayer scripts. |
| `Smaller thumbnails` | Rewrites large thumbnails to 320p `mqdefault.jpg`. |
| `Cap quality at 720p` | Sets startup quality without overriding lower manual picks. |
| `Lighter video codec` | Swaps AV1 for VP9 so older laptops use less CPU. |
| `Instant menus` | Zeroes UI transitions. |
| `Hide channel photos` | Hides avatars and blocks `yt3.ggpht.com`. |
| `Videos only in search` | Adds `&sp=EgIQAQ==` to search URLs without a custom filter. |

## Files

No frameworks, no build step, no dependencies.

- `rules.js` stores options, defaults, presets, CSS rules, and dynamic `declarativeNetRequest` rules.
- `playlist_tools.js` adds a native playlist card pill to save public playlists to Watch Later or clear Watch Later (watched, short, long, keep newest, unavailable, keyword/channel, or all).
- `untube.js` runs at `document_start` to inject `#untube-styles`, handle `PREF.f7` and SPA redirects, add the player screenshot icon, and prune hidden DOM nodes.
- `page_hooks.js` runs in the `MAIN` world with zero `fetch`, `XHR`, or JSON monkey-patching. It cancels hover previews, closes idle IndexedDB handles, and swaps AV1 for VP9.
- `sync_rulesets.js` seeds defaults on install and syncs dynamic DNR rules on change.
- `popup.html` and `popup.js` draw the popup from `rules.js` with dark/light themes and Reset.

Run `sh release.sh` to build `untube.zip`.

## Limits

Runs on `www.youtube.com`, `m.youtube.com`, and embeds (including `youtube-nocookie.com`). Turning a pruned section back on (like comments or up-next cards) needs a refresh while `Free unused memory` stays on. Settings stay in your browser (`storage.local`). No account or sync.

## License

GPL-3.0 ([LICENSE](LICENSE)). Started from [Unhook NG](https://github.com/TheArchons/unhookng).
