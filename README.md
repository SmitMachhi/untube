# Untube

Untube hides YouTube distractions and cuts wasted memory on desktop `www.youtube.com`.

![Untube before and after demo](screenshots/untube-demo.gif)

## Install in 30 seconds

Chrome, Brave, and Edge:

1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on Developer mode.
3. Click Load unpacked and pick this folder.

Firefox users open `about:debugging#/runtime/this-firefox` and load `manifest.json` as a temporary add-on.

## Beyond CSS hiding

I forked [Unhook NG](https://github.com/TheArchons/unhookng) because CSS rules leave YouTube's heavy work running behind the scenes. Hidden SPA pages stay inside memory while card hovers stream preview video. Ambient mode paints a blur canvas behind the player, and idle IndexedDB handles keep background tabs awake.

Untube hides the clutter and clears that dead weight. I left `window.fetch`, `XHR`, and YouTube's internal JSON untouched so site updates do not break playback.

## Real Chrome numbers

Stock YouTube compared against Untube v1.0.0 defaults on desktop `www.youtube.com`:

| Metric | Baseline | Untube | Change |
| --- | --- | --- | --- |
| Watch page JS heap | `103.0 MB` | `82.1 MB` | `-20%` |
| Watch page listeners | `14,103` | `8,311` | `-41%` |
| Back-to-Home JS heap | `92.0 MB` | `67.5 MB` | `-27%` |
| Leaked hidden SPA pages | `2` | `0` | `-100%` |
| Search hover preview traffic | `1,810 KB` | `0 KB` | `-100%` |

## Modes and popup

![Untube popup overview](screenshots/popup-overview.png)

Open the popup on YouTube and it lands on the active page (`Home`, `Video`, `Search`, or `Basics`). Two sibling tabs hold `Speed` and `All`. The top red switch pauses Untube in one click.

Three quick modes cover common setups:

- `Clean` ships as the default. It hides feeds and topic pills plus Ask YouTube & AI, Shorts, mixes, merch, tickets, and sidebar promo groups while keeping comments and 4K playback intact.
- `Focus` hides the video sidebar and comments along with title & description, the notification bell, and subscriptions.
- `Fastest` turns on extra speed switches and leaves search channels and playlists alone.

## Defaults that protect playback

Untube enables five speed controls right alongside `Hide loading placeholders` in the `Speed` tab:

- `Block tracking` drops logging beacons (`log_event`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `attribution_link`) and strips `pp`, `si`, and `is` params. Watch-history endpoints stay untouched.
- `Turn off video glow` hides `#cinematics` and flips YouTube's `PREF.f7` Ambient Mode flag off.
- `Stop hover previews` cancels card hover events in `page_hooks.js` and blocks `i.ytimg.com/an_webp/`.
- `Free unused memory` removes hidden related cards, comment threads, skeletons, and idle SPA pages from `ytd-page-manager` without touching an active video or miniplayer.
- `Sleep background tabs` closes idle IndexedDB handles 15 seconds after a tab hides so Chrome can freeze it.

`Hide loading placeholders` also stays on to clear ghost grids and loading skeletons.

## Opt-in extra speed

Eight switches stay off until you want each tradeoff. `Use system fonts` drops custom webfonts while keeping UI icons. `Skip Cast & miniplayer` blocks Cast, remote, offline, endscreen, and miniplayer scripts. `Smaller thumbnails` rewrites large thumbnails to 320p `mqdefault.jpg`. `Cap quality at 720p` sets startup quality without overriding lower manual picks.

`Lighter video codec` swaps AV1 for VP9 so older laptops use less CPU. `Instant menus` zeroes UI transitions, `Hide channel photos` hides avatars and blocks `yt3.ggpht.com`, and `Videos only in search` adds `&sp=EgIQAQ==` to search URLs without a custom filter.

## Six plain files

Zero frameworks and zero runtime dependencies keep this repo small:

- `rules.js` stores options, defaults, presets, CSS rules, and dynamic `declarativeNetRequest` rules.
- `untube.js` runs at `document_start` to inject `#untube-styles` and prune hidden DOM nodes, plus handle `PREF.f7` and SPA redirects.
- `page_hooks.js` runs in the `MAIN` world with zero `fetch`, `XHR`, or JSON monkey-patching. It cancels hover previews, closes idle IndexedDB handles, and swaps AV1 for VP9.
- `sync_rulesets.js` seeds defaults on install and syncs dynamic DNR rules on change.
- `popup.html` and `popup.js` draw the popup from `rules.js` with dark/light themes and Reset.

Run `sh release.sh` to build `untube.zip` from an explicit file list.

## Limits and license

Untube targets desktop `www.youtube.com`. Mobile `m.youtube.com` and embeds stay out of scope. Re-enabling a pruned section (like comments or up-next cards) needs a refresh while `Free unused memory` stays on. Settings live in `storage.local` inside your browser profile, with zero accounts or sync servers.

The `Shorts` rule keeps two English fallbacks (`title="Shorts"` and `tab-title="Shorts"`) alongside language-neutral `/shorts/` links. I release Untube under GPL-3.0 (see [LICENSE](LICENSE)), built on top of [Unhook NG](https://github.com/TheArchons/unhookng).

## Next action

Load this folder in `chrome://extensions` and flip between `Clean` and `Focus` on a watch page.
