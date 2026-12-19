# Untube

A zero-dependency MV3 browser extension that strips distractions from desktop YouTube and cuts wasted RAM, DOM bloat, hover video downloads, GPU blur, and background tab locks — without monkey-patching YouTube's JavaScript or internal JSON.

## Why Untube exists

Untube started as a fork of [Unhook NG](https://github.com/TheArchons/unhookng), a CSS distraction hider, and was rebuilt from scratch around both focus and browser speed.

Hiding YouTube with CSS alone leaves the expensive parts running. Hidden SPA pages stay mounted in memory, hovering a card streams full video previews, ambient mode keeps a blur canvas alive behind the player, and idle IndexedDB handles prevent background tabs from freezing. Untube addresses both the interface and the underlying overhead while leaving YouTube's playback scripts and JSON responses untouched so site updates do not break videos.

## Measured impact

Live measurements on desktop `www.youtube.com` in isolated Chrome (baseline vs Untube v1.0.0 defaults):

| Metric | Baseline | Untube | Change |
| --- | --- | --- | --- |
| Watch page JS heap | `103.0 MB` | `82.1 MB` | `-20%` |
| Watch page DOM nodes | `52,228` | `42,967` | `-18%` |
| Watch page event listeners | `14,103` | `8,311` | `-41%` |
| Back-to-Home SPA JS heap | `92.0 MB` | `67.5 MB` | `-27%` |
| Back-to-Home listeners | `10,767` | `4,180` | `-61%` |
| Leaked hidden SPA pages | `2` | `0` | `-100%` |
| Search card hover traffic | `1,810 KB` | `0 KB` | `-100%` |

## How it works

### Three one-click modes

- **Clean** (default): hides feeds, topic pills, Ask YouTube & AI, Shorts, mixes, merch, tickets, Create, voice mic, Explore, and More from YouTube while keeping fonts, 4K video, comments, and search channels/playlists intact.
- **Focus**: video-only layout that also hides the video sidebar, comments, title & description, notification bell, and subscriptions.
- **Fastest**: turns on the opt-in extra speed switches (keeping search channels and playlists).

### Context-aware popup

The popup opens straight to controls for the active YouTube page (`Home`, `Video`, `Search`, or `Basics`), alongside `Speed` and `All`, plus a master pause switch that restores YouTube immediately when turned off.

### Safe speed stack (ON by default)

- **Block tracking**: blocks logging and telemetry beacons (`log_event`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `attribution_link`) and strips `pp`, `si`, and `is` query parameters via dynamic DNR rules. Leaves `/api/stats/watchtime`, `/api/stats/playback`, `/api/stats/qoe`, and `generate_204` alone so watch history stays intact.
- **Hide loading placeholders**: removes skeleton placeholders and ghost grids.
- **Turn off video glow**: hides `#cinematics` and sets YouTube's native `PREF.f7` Ambient Mode flag off so the blur canvas is not created.
- **Stop hover previews**: blocks hover preview overlays, cancels card hover events in `page_hooks.js` so preview `videoplayback` streams never start, and blocks `i.ytimg.com/an_webp/`.
- **Free unused memory**: prunes hidden heavy sections (`#related` cards, comment threads, skeletons, `#cinematics canvas`, `ytd-video-preview`) and cleans inactive hidden SPA pages in `ytd-page-manager` without touching an active playing video or miniplayer.
- **Sleep background tabs**: closes idle IndexedDB handles 15 seconds after a tab goes hidden so Chrome and Brave can freeze it.

### Extra speed (OFF by default, opt-in)

- **Use system fonts**: drops custom webfont downloads while keeping YouTube's UI icons (`fonts.gstatic.com/s/i/*`).
- **Skip Cast & miniplayer**: blocks Cast, remote, offline, annotations, endscreen, miniplayer, and Lottie player scripts (disables Chromecast and miniplayer).
- **Smaller thumbnails**: rewrites high-res thumbnail URLs to 320p `mqdefault.jpg`.
- **Cap quality at 720p**: sets YouTube's startup player quality preference to 720p without overriding manual lower choices.
- **Lighter video codec**: forces VP9 instead of AV1 for lower CPU use on machines without AV1 hardware decode (keeps 4K).
- **Instant menus**: sets non-player UI transitions and animations to `0s`.
- **Hide channel photos**: hides avatar elements and blocks `yt3.ggpht.com` avatar images.
- **Videos only in search**: appends `&sp=EgIQAQ==` to `/results?search_query=...` when no custom `sp=` filter is set (hides channels and playlists from search).

## Architecture

No frameworks, no bundler, no runtime dependencies — six plain files:

- `rules.js`: single source of truth for options, defaults, presets, page context mapping, CSS rules, prune selectors, and dynamic `declarativeNetRequest` rules. Pure data and pure functions only.
- `untube.js`: `document_start` content script that injects `<style id="untube-styles">`, sets `PREF.f7` Ambient Mode off, applies optional 720p startup quality, runs a debounced `MutationObserver` for DOM pruning and inactive SPA page cleanup, syncs flags to `page_hooks.js`, and handles fast SPA redirects.
- `page_hooks.js`: small `MAIN`-world script with zero `fetch`, `XHR`, or JSON patches. Handles hover preview event blocking, 15s idle IndexedDB cleanup in background tabs, and the opt-in AV1-to-VP9 codec gate.
- `sync_rulesets.js`: MV3 background worker that seeds missing defaults on install and atomically syncs dynamic DNR rules when network-affecting options change.
- `popup.html` / `popup.js`: popup UI rendered directly from `rules.js`, with grouped cards, a recessed sub-tray for nested options, automatic dark/light themes, and a Reset button.

Untube deliberately avoids intercepting `window.fetch` or pruning `ytInitialData`, trading theoretical payload shaving for long-term durability when YouTube updates its frontend.

## Install locally

**Chrome, Brave, Edge:**
1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json`.

## Packaging

Run `sh release.sh` to build `untube.zip` from an explicit file allow-list (requires `zip`).

## Known limits

- Runs on desktop `https://www.youtube.com` only (not `m.youtube.com` or embedded iframes).
- While **Free unused memory** is on, turning a pruned section back on (such as comments or related videos) takes effect after refreshing the page.
- Settings live locally in `storage.local` (no accounts, no servers, no cross-device sync).
- The `Shorts` rule still includes two English attribute fallbacks (`title="Shorts"` and `tab-title="Shorts"`) alongside language-independent `/shorts/` `href` selectors.

## License & Origin

Licensed under GPL-3.0 (see [LICENSE](LICENSE)). Originally forked from [Unhook NG](https://github.com/TheArchons/unhookng).
